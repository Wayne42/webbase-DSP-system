// Bluetooth-Verbindung zum ESP32 (Web Bluetooth).
// Web Bluetooth gibt es nur in Chrome/Edge (Android, Windows, macOS), nur über https oder localhost,
// und die Geräteauswahl öffnet sich nur nach einem Klick.
//
// Tempo:
// - Alle GATT-Vorgänge laufen nacheinander durch eine Kette (gatt()). Web Bluetooth erlaubt nur einen
//   gleichzeitig, sonst Fehler "GATT operation already in progress".
// - Befehle: CommandQueue (bis zu 3 unterwegs, "neuester Wert gewinnt").
// - Characteristics werden parallel abgefragt (schnellerer Verbindungsaufbau).
// - Nach einer Trennung automatisch wieder verbinden (Gerät ist bekannt, kein Klick nötig).
// - Nach dem Neuladen der Seite: bekanntes Gerät ohne Auswahl-Dialog verbinden (restore()), wenn der
//   Browser navigator.bluetooth.getDevices() kennt.
// - Messwerte nur abonnieren, solange eine Anzeige sie braucht (useMeter zählt mit). Ohne Abo liest der
//   ESP32 den DSP gar nicht (die laufende Abfrage verursacht ein Störgeräusch).

import { BLE } from '../../config';
import { createStore } from '../store';
import { BleError, CommandQueue, type SendOptions } from './command-queue';
import {
  createAssembler,
  decodeMeter,
  decodeResponse,
  type BleResponse,
  type CommandArgs,
  type MeterFrame,
} from './protocol';

export type BleState =
  | 'unsupported' // Browser kann kein Web Bluetooth
  | 'idle' // nicht verbunden
  | 'connecting' // Verbindung wird aufgebaut
  | 'connected'
  | 'reconnecting'; // getrennt, neuer Versuch läuft bzw. ist geplant

export interface BleStatus {
  state: BleState;
  deviceName?: string;
  /** kurze Erklärung für die Anzeige, z. B. Fehlergrund */
  message?: string;
}

const supported = typeof navigator !== 'undefined' && !!navigator.bluetooth && window.isSecureContext;

function withTimeout<T>(promise: Promise<T>, ms: number, message: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new BleError(message)), ms);
    promise.then(
      (v) => { clearTimeout(timer); resolve(v); },
      (e) => { clearTimeout(timer); reject(e); },
    );
  });
}

export class BleTransport {
  /** Verbindungszustand (für die Anzeige: useStore(ble.status)) */
  readonly status = createStore<BleStatus>(
    supported
      ? { state: 'idle' }
      : { state: 'unsupported', message: 'Bluetooth gibt es nur in Chrome oder Edge (über https).' },
  );
  /** neueste Messwerte (für Anzeigen: useMeter()) */
  readonly meter = createStore<MeterFrame | null>(null);

  private device?: BluetoothDevice;
  private commandChar?: BluetoothRemoteGATTCharacteristic;
  private meterChar?: BluetoothRemoteGATTCharacteristic;
  private gattChain: Promise<unknown> = Promise.resolve();
  private listening = new WeakSet<BluetoothRemoteGATTCharacteristic>();
  private meterUsers = 0;
  private reconnectAttempt = 0;
  private reconnectTimer?: ReturnType<typeof setTimeout>;
  private userDisconnected = false;

  private readonly queue = new CommandQueue(
    (bytes) =>
      this.gatt(() => {
        const c = this.commandChar;
        if (!c) throw new BleError('Nicht verbunden');
        return c.writeValueWithResponse(bytes as BufferSource);
      }),
    BLE,
  );

  private readonly onResponseChunk = createAssembler((bytes) => {
    let response: BleResponse;
    try {
      response = decodeResponse(bytes);
    } catch (err) {
      console.error('[BLE] Ungültige Antwort vom ESP32:', err);
      return;
    }
    this.queue.handleResponse(response);
  });

  private readonly onMeterChunk = createAssembler((bytes) => {
    const frame = decodeMeter(bytes, performance.now());
    if (frame) this.meter.set(frame);
  });

  get supported(): boolean {
    return supported;
  }

  // ------------------------------------------------------------------------------------------
  // Befehle
  // ------------------------------------------------------------------------------------------

  /** Befehl an den ESP32 senden (Pfade siehe firmware/src/Api.cpp). */
  send(path: string, args: CommandArgs = {}, options?: SendOptions): Promise<BleResponse> {
    return this.queue.send(path, args, options);
  }

  /**
   * Antwortzeit messen (Hin und zurück, ms). Nutzt einen unbekannten Befehl: den beantwortet die Firmware
   * sofort mit einem kurzen 404, ohne den DSP anzufassen.
   */
  async ping(): Promise<number> {
    const start = performance.now();
    await this.queue.send('/ping', {}, { coalesce: false, accept: () => true });
    return performance.now() - start;
  }

  // ------------------------------------------------------------------------------------------
  // Verbinden / Trennen
  // ------------------------------------------------------------------------------------------

  /** Nach einem Klick: Gerät auswählen (beim ersten Mal) und verbinden. */
  async connect(): Promise<void> {
    if (!supported) return;
    const { state } = this.status.get();
    if (state === 'connected' || state === 'connecting') return;
    this.userDisconnected = false;
    this.cancelReconnect();

    if (!this.device) {
      try {
        // Gerät per Service-UUID oder Name finden (der Name steht im Scan-Response)
        const device = await navigator.bluetooth.requestDevice({
          filters: [{ services: [BLE.service] }, { name: BLE.deviceName }, { namePrefix: 'DSP' }],
          optionalServices: [BLE.service],
        });
        this.adopt(device);
      } catch (err) {
        // Abbrechen im Auswahl-Dialog ist kein Fehler
        const cancelled = (err as DOMException).name === 'NotFoundError';
        this.status.set({ state: 'idle', message: cancelled ? undefined : (err as Error).message });
        return;
      }
    }
    await this.open('connecting');
  }

  /** Beim Start der App (ohne Klick): ein früher erlaubtes Gerät still wieder verbinden. */
  async restore(): Promise<void> {
    if (!supported || this.device || !navigator.bluetooth.getDevices) return;
    try {
      const devices = await navigator.bluetooth.getDevices();
      const device = devices.find((d) => d.name === BLE.deviceName || d.name?.startsWith('DSP'));
      if (!device) return;
      this.adopt(device);
      await this.open('connecting', true);
    } catch (err) {
      console.info('[BLE] Kein stilles Wiederverbinden möglich:', err);
    }
  }

  /** Verbindung bewusst trennen (kein automatisches Wiederverbinden). */
  disconnect(): void {
    this.userDisconnected = true;
    this.cancelReconnect();
    if (this.device?.gatt?.connected) this.device.gatt.disconnect();
    else this.status.set({ state: 'idle', deviceName: this.device?.name });
  }

  // ------------------------------------------------------------------------------------------
  // Messwerte
  // ------------------------------------------------------------------------------------------

  /** Messwerte anfordern; Rückgabe = Funktion zum Abbestellen. Abonniert wird, solange mind. einer zuhört. */
  acquireMeter(): () => void {
    this.meterUsers++;
    if (this.meterUsers === 1) void this.applyMeterSubscription();
    let released = false;
    return () => {
      if (released) return;
      released = true;
      this.meterUsers--;
      if (this.meterUsers === 0) void this.applyMeterSubscription();
    };
  }

  // ------------------------------------------------------------------------------------------
  // intern
  // ------------------------------------------------------------------------------------------

  /** GATT-Vorgang einreihen: läuft erst, wenn der vorige fertig ist (Erfolg oder Fehler). */
  private gatt<T>(op: () => Promise<T>): Promise<T> {
    const result = this.gattChain.then(op, op);
    this.gattChain = result.catch(() => undefined);
    return result;
  }

  private adopt(device: BluetoothDevice): void {
    this.device = device;
    device.addEventListener('gattserverdisconnected', this.onDisconnected);
  }

  private async open(state: 'connecting' | 'reconnecting', silent = false): Promise<void> {
    const device = this.device;
    if (!device?.gatt) return;
    this.status.set({ state, deviceName: device.name });

    try {
      const server = await withTimeout(device.gatt.connect(), BLE.connectTimeoutMs, 'Gerät antwortet nicht');
      const service = await server.getPrimaryService(BLE.service);
      const [commandChar, responseChar, meterChar] = await Promise.all([
        service.getCharacteristic(BLE.command),
        service.getCharacteristic(BLE.response),
        service.getCharacteristic(BLE.meter),
      ]);
      this.listen(responseChar, this.onResponseChunk);
      this.listen(meterChar, this.onMeterChunk);
      await this.gatt(() => responseChar.startNotifications());

      this.commandChar = commandChar;
      this.meterChar = meterChar;
      if (this.meterUsers > 0) await this.gatt(() => meterChar.startNotifications());

      this.reconnectAttempt = 0;
      this.queue.setOnline(true);
      this.status.set({ state: 'connected', deviceName: device.name });
    } catch (err) {
      console.warn('[BLE] Verbinden fehlgeschlagen:', err);
      if (device.gatt.connected) device.gatt.disconnect(); // halbfertige Verbindung aufräumen
      if (state === 'reconnecting' && !this.userDisconnected) this.scheduleReconnect();
      else this.status.set({ state: 'idle', deviceName: device.name, message: silent ? undefined : (err as Error).message });
    }
  }

  private listen(characteristic: BluetoothRemoteGATTCharacteristic, handler: (chunk: Uint8Array) => void): void {
    // Chrome liefert nach dem Wiederverbinden oft dieselben Objekte → nur einmal anmelden
    if (this.listening.has(characteristic)) return;
    this.listening.add(characteristic);
    characteristic.addEventListener('characteristicvaluechanged', (event) => {
      const value = (event.target as BluetoothRemoteGATTCharacteristic).value;
      if (value) handler(new Uint8Array(value.buffer, value.byteOffset, value.byteLength));
    });
  }

  private readonly onDisconnected = (): void => {
    this.queue.setOnline(false);
    this.commandChar = undefined;
    this.meterChar = undefined;
    this.meter.set(null);
    if (this.userDisconnected) {
      this.status.set({ state: 'idle', deviceName: this.device?.name });
      return;
    }
    // Nur wenn die Verbindung schon stand: sonst kümmert sich open() um den nächsten Versuch
    if (this.status.get().state === 'connected') this.scheduleReconnect();
  };

  private scheduleReconnect(): void {
    if (this.reconnectAttempt >= BLE.reconnectMaxAttempts) {
      this.reconnectAttempt = 0;
      this.status.set({ state: 'idle', deviceName: this.device?.name, message: 'Gerät nicht erreichbar' });
      return;
    }
    const delays = BLE.reconnectDelaysMs;
    const delay = delays[Math.min(this.reconnectAttempt, delays.length - 1)];
    this.reconnectAttempt++;
    this.status.set({ state: 'reconnecting', deviceName: this.device?.name, message: 'Verbindung verloren, verbinde neu …' });
    this.cancelReconnect();
    this.reconnectTimer = setTimeout(() => void this.open('reconnecting'), delay);
  }

  private cancelReconnect(): void {
    clearTimeout(this.reconnectTimer);
    this.reconnectTimer = undefined;
  }

  private async applyMeterSubscription(): Promise<void> {
    const c = this.meterChar;
    if (!c) return; // wird beim nächsten Verbinden übernommen
    try {
      // Entscheidung erst bei der Ausführung: bei schnellem An/Aus/An zählt der letzte Stand
      await this.gatt(async () => {
        if (this.meterUsers > 0) await c.startNotifications();
        else {
          await c.stopNotifications();
          this.meter.set(null);
        }
      });
    } catch (err) {
      console.warn('[BLE] Messwerte konnten nicht umgeschaltet werden:', err);
    }
  }
}
