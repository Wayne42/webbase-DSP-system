// Bluetooth-Protokoll zum ESP32, ohne Verbindungscode (reine Funktionen, getestet in protocol.test.ts).
// Muss zu firmware/src/BleHandler.cpp und firmware/src/Meter.cpp passen.
//
//   Befehl    (write):  JSON {"id": 7, "path": "/filter3", "args": {...}}, max. 512 Bytes
//   Antwort   (notify): JSON {"id": 7, "status": 200, "text": "..."} oder {"id": 7, "status": 200, "json": {...}}
//   Messwerte (notify): Binärformat, siehe decodeMeter()
//
// Notifications kommen in Stücken (eine Notification fasst nur MTU − 3 Bytes):
//   Byte 0 = Bit 7 letztes Stück, Bit 6 erstes Stück, Bit 0…5 laufende Nummer (läuft nach 63 über),
//   danach die Nutzdaten.

const encoder = new TextEncoder();
const decoder = new TextDecoder();

export type CommandArgs = Record<string, unknown>;

export interface BleResponse {
  id: number;
  status: number;
  text?: string;
  json?: unknown;
}

export function encodeCommand(id: number, path: string, args: CommandArgs): Uint8Array {
  return encoder.encode(JSON.stringify({ id, path, args }));
}

export function decodeResponse(bytes: Uint8Array): BleResponse {
  return JSON.parse(decoder.decode(bytes)) as BleResponse;
}

const FLAG_LAST = 0x80;
const FLAG_FIRST = 0x40;
const SEQUENCE_MASK = 0x3f;

/**
 * Setzt Stücke zu ganzen Nachrichten zusammen. Liefert eine Funktion, die jedes empfangene Stück bekommt;
 * onMessage(bytes) wird je vollständiger Nachricht aufgerufen. Fehlt ein Stück, wird die Nachricht verworfen.
 * Häufigster Fall (Nachricht passt in ein Stück): kein Kopieren.
 */
export function createAssembler(onMessage: (bytes: Uint8Array) => void): (chunk: Uint8Array) => void {
  let parts: Uint8Array[] | null = null; // null = keine Nachricht in Arbeit
  let size = 0;
  let expected = 0;

  return (chunk) => {
    if (chunk.length === 0) return;
    const head = chunk[0];
    const sequence = head & SEQUENCE_MASK;
    const first = (head & FLAG_FIRST) !== 0;
    const last = (head & FLAG_LAST) !== 0;
    const payload = chunk.subarray(1);

    if (first && last) {
      parts = null;
      onMessage(payload);
      return;
    }
    if (first) {
      parts = [];
      size = 0;
    } else if (parts === null || sequence !== expected) {
      parts = null; // Stück fehlt → Nachricht verwerfen, auf nächstes "erstes Stück" warten
      return;
    }
    parts.push(payload);
    size += payload.length;
    expected = (sequence + 1) & SEQUENCE_MASK;
    if (!last) return;

    const message = new Uint8Array(size);
    let offset = 0;
    for (const p of parts) {
      message.set(p, offset);
      offset += p.length;
    }
    parts = null;
    onMessage(message);
  };
}

// ---------------------------------------------------------------------------------------------
// Messwerte, Binärformat aus meterRead() in firmware/src/Meter.cpp (little-endian):
//   [0]      Version = 2
//   [1..2]   PreGain  (int16, 0,1 dB)
//   [3..4]   PostGain (int16, 0,1 dB)
//   [5..12]  Ausgangspegel L, R (int32, 8.24 Festkomma, Leistung)
//   danach   Bandpegel als 4 Blöcke preL, preR, postL, postR, je Band ein int32 (8.24, Rohwert des DSP)
//            Bandzahl ergibt sich aus der Länge (Firmware: NUM_RTA_BANDS).
// Alle Werte bleiben Rohwerte (Vorgabe: überall Rohwerte, umgerechnet wird erst in der Anzeige).
// ---------------------------------------------------------------------------------------------

export const METER_VERSION = 2;
const METER_HEADER_BYTES = 13;
const FIXED_824 = 2 ** 24;

export interface MeterFrame {
  gainPreDb: number;
  gainPostDb: number;
  /** Ausgangspegel (Rohwert, Leistung) */
  outLeft: number;
  outRight: number;
  /** Bandpegel (Rohwerte), je Block eine Zahl pro Band */
  preL: Float64Array;
  preR: Float64Array;
  postL: Float64Array;
  postR: Float64Array;
  /** Empfangszeit (performance.now()) */
  time: number;
}

/** Liefert null bei anderer Firmware-Version oder zu kurzem Paket. */
export function decodeMeter(bytes: Uint8Array, time = 0): MeterFrame | null {
  if (bytes.length < METER_HEADER_BYTES || bytes[0] !== METER_VERSION) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const bands = Math.floor((bytes.length - METER_HEADER_BYTES) / 16); // 4 Blöcke × 4 Bytes je Band

  let offset = 5;
  const read = () => {
    const v = view.getInt32(offset, true) / FIXED_824;
    offset += 4;
    return v;
  };
  const block = () => {
    const a = new Float64Array(bands);
    for (let i = 0; i < bands; i++) a[i] = read();
    return a;
  };

  const outLeft = read();
  const outRight = read();
  return {
    gainPreDb: view.getInt16(1, true) / 10,
    gainPostDb: view.getInt16(3, true) / 10,
    outLeft,
    outRight,
    preL: block(),
    preR: block(),
    postL: block(),
    postR: block(),
    time,
  };
}
