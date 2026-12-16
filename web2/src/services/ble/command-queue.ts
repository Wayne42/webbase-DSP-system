// Befehls-Warteschlange: ordnet Antworten den Befehlen zu und sorgt für Tempo ohne Überlauf.
// Kein Bluetooth-Code: geschrieben wird über die Funktion write(), die der Transport hineingibt
// (so lässt sich alles mit einem nachgebauten ESP32 testen, command-queue.test.ts).
//
// Regeln:
// 1. Höchstens maxInFlight Befehle sind gleichzeitig unterwegs (gesendet, Antwort fehlt noch).
//    Der ESP32 puffert nur 4 Befehle und verwirft weitere stillschweigend.
// 2. "Neuester Wert gewinnt": Liegt ein Befehl mit demselben Schlüssel (Standard: Pfad) noch
//    UNGESENDET in der Warteschlange, wird er durch den neuen ersetzt statt einen zweiten anzuhängen.
//    Beispiel Regler: 40 Bewegungen pro Sekunde → es geht immer nur der jeweils neueste Wert raus,
//    kein Stau, der Endwert kommt sofort an. Alle Aufrufer bekommen die Antwort des gesendeten Befehls.
//    Abschalten mit { coalesce: false } (z. B. /reset), eigener Schlüssel mit { coalesce: 'name' }.
// 3. Ohne Verbindung wird sofort mit Fehler abgelehnt (nichts wird für später aufgehoben).

import { encodeCommand, type BleResponse, type CommandArgs } from './protocol';

export class BleError extends Error {
  /** Statuscode der Antwort, falls der ESP32 geantwortet hat */
  readonly status?: number;
  constructor(message: string, status?: number) {
    super(message);
    this.name = 'BleError';
    this.status = status;
  }
}

export interface SendOptions {
  /** true (Standard): gleicher Pfad wird zusammengefasst; false: nie; Text: eigener Schlüssel */
  coalesce?: boolean | string;
  /** Welche Statuscodes als Erfolg gelten (Standard: 200…299) */
  accept?: (status: number) => boolean;
}

export interface CommandQueueOptions {
  maxInFlight: number;
  maxCommandBytes: number;
  responseTimeoutMs: number;
  writeRetryMs: number;
}

interface Waiter {
  resolve: (r: BleResponse) => void;
  reject: (e: Error) => void;
}

interface Entry {
  path: string;
  args: CommandArgs;
  key: string | null;
  accept: (status: number) => boolean;
  waiters: Waiter[];
}

interface Flight {
  entry: Entry;
  timer?: ReturnType<typeof setTimeout>;
}

const isOk = (status: number) => status >= 200 && status < 300;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export class CommandQueue {
  private outbox: Entry[] = [];
  private flights = new Map<number, Flight>();
  private nextId = 1;
  private online = false;
  private readonly write: (bytes: Uint8Array) => Promise<void>;
  private readonly opts: CommandQueueOptions;

  constructor(write: (bytes: Uint8Array) => Promise<void>, opts: CommandQueueOptions) {
    this.write = write;
    this.opts = opts;
  }

  /** Befehl senden; Promise mit der Antwort des ESP32 (abgelehnt bei Fehlerstatus, Zeitüberschreitung, Trennung). */
  send(path: string, args: CommandArgs = {}, options: SendOptions = {}): Promise<BleResponse> {
    if (!this.online) return Promise.reject(new BleError('Nicht verbunden'));
    const key = options.coalesce === false ? null : typeof options.coalesce === 'string' ? options.coalesce : path;

    return new Promise<BleResponse>((resolve, reject) => {
      const waiting = key === null ? undefined : this.outbox.find((e) => e.key === key);
      if (waiting) {
        waiting.path = path;
        waiting.args = args;
        waiting.waiters.push({ resolve, reject });
        return;
      }
      this.outbox.push({ path, args, key, accept: options.accept ?? isOk, waiters: [{ resolve, reject }] });
      this.pump();
    });
  }

  /** Vom Transport: eine vollständige Antwort ist angekommen. */
  handleResponse(response: BleResponse): void {
    const flight = this.flights.get(response.id);
    if (!flight) return; // unbekannt (z. B. id −1 bei kaputtem JSON) oder schon abgelaufen
    const { entry } = flight;
    if (entry.accept(response.status)) this.finish(response.id, (w) => w.resolve(response));
    else {
      const error = new BleError(response.text || `Fehler ${response.status}`, response.status);
      this.finish(response.id, (w) => w.reject(error));
    }
  }

  /** Vom Transport: Verbindung steht (true) bzw. ist weg (false → alles Offene wird abgelehnt). */
  setOnline(online: boolean): void {
    this.online = online;
    if (online) {
      this.pump();
      return;
    }
    const error = new BleError('Bluetooth getrennt');
    for (const [id] of this.flights) this.finish(id, (w) => w.reject(error), false);
    for (const entry of this.outbox) entry.waiters.forEach((w) => w.reject(error));
    this.outbox = [];
  }

  /** Anzahl Befehle unterwegs / wartend (für Tests und Anzeige) */
  get pending(): { inFlight: number; queued: number } {
    return { inFlight: this.flights.size, queued: this.outbox.length };
  }

  private pump(): void {
    while (this.online && this.flights.size < this.opts.maxInFlight && this.outbox.length > 0) {
      void this.dispatch(this.outbox.shift()!);
    }
  }

  private async dispatch(entry: Entry): Promise<void> {
    const id = this.nextId++;
    const bytes = encodeCommand(id, entry.path, entry.args);
    if (bytes.length > this.opts.maxCommandBytes) {
      const error = new BleError(`Befehl zu lang für Bluetooth (${bytes.length} > ${this.opts.maxCommandBytes} Bytes)`);
      entry.waiters.forEach((w) => w.reject(error));
      return;
    }

    // vor dem Schreiben eintragen: die Antwort kann schneller da sein als die Schreibbestätigung
    this.flights.set(id, { entry });
    try {
      await this.write(bytes);
    } catch {
      // z. B. während der PIN-Abfrage beim ersten Befehl: einmal wiederholen
      await sleep(this.opts.writeRetryMs);
      if (!this.flights.has(id)) return; // inzwischen getrennt oder beantwortet
      try {
        await this.write(bytes);
      } catch (err) {
        const error = new BleError(`Senden fehlgeschlagen: ${(err as Error).message}`);
        this.finish(id, (w) => w.reject(error));
        return;
      }
    }

    // Zeit läuft erst ab erfolgreichem Schreiben (eine PIN-Eingabe zählt nicht mit)
    const flight = this.flights.get(id);
    if (flight) {
      flight.timer = setTimeout(() => {
        const error = new BleError('Keine Antwort vom ESP32');
        this.finish(id, (w) => w.reject(error));
      }, this.opts.responseTimeoutMs);
    }
  }

  private finish(id: number, settle: (w: Waiter) => void, pump = true): void {
    const flight = this.flights.get(id);
    if (!flight) return;
    this.flights.delete(id);
    clearTimeout(flight.timer);
    flight.entry.waiters.forEach(settle);
    if (pump) this.pump();
  }
}
