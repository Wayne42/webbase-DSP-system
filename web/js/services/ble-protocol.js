// -------------------------------------
// Bluetooth-Protokoll zum ESP32 (muss zu firmware/include/BleHandler.h passen), ohne Verbindungscode:
//   Befehl   (write):  JSON {"id": 7, "path": "/filter3", "args": {...}}, max. 512 Bytes
//   Antwort  (notify): JSON {"id": 7, "status": 200, "text": "..."} oder {"id": 7, "status": 200, "json": {...}}
//   Messwerte (notify): Binärformat, siehe decodeMeter()
// Notifications kommen in Stücken: Byte 0 = Bit 7 letztes Stück, Bit 6 erstes Stück,
// Bit 0...5 laufende Nummer (läuft nach 63 über); danach die Nutzdaten.
// -------------------------------------

const encoder = new TextEncoder();
const decoder = new TextDecoder();

export const encodeCommand = (id, path, args) => encoder.encode(JSON.stringify({ id, path, args }));

export function decodeResponse(bytes) {
    return JSON.parse(decoder.decode(bytes));
}

// Setzt empfangene Stücke zu ganzen Nachrichten zusammen; onMessage(bytes) je vollständiger Nachricht.
// Fehlt ein Stück, wird die Nachricht verworfen.
export function createAssembler(onMessage) {
    let parts = null; // null = keine Nachricht in Arbeit
    let expected = 0;
    return bytes => {
        if (bytes.length === 0) return;
        const sequence = bytes[0] & 0x3f;
        const first = (bytes[0] & 0x40) !== 0;
        const last = (bytes[0] & 0x80) !== 0;
        if (first) parts = [];
        else if (parts === null || sequence !== expected) { parts = null; return; }
        parts.push(bytes.subarray(1));
        expected = (sequence + 1) & 0x3f;
        if (!last) return;

        const message = new Uint8Array(parts.reduce((sum, p) => sum + p.length, 0));
        let offset = 0;
        for (const p of parts) { message.set(p, offset); offset += p.length; }
        parts = null;
        onMessage(message);
    };
}

// Messwerte, Binärformat aus meterRead() in firmware/src/Meter.cpp (little-endian):
// [0] Version = 2, GainPre, GainPost (int16, 0,1 dB), danach Rohwerte des DSP (int32, 8.24 Festkomma):
// Ausgangspegel L und R (Leistung), je Band preL, preR, postL, postR (Anzahl ergibt sich aus der Länge).
// Liefert { Gains: { pre, post }, raw: { Left, Right, Rta: { preL, preR, postL, postR } } } oder null (andere Firmware-Version).
const HEADER_BYTES = 13;
export function decodeMeter(bytes) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    if (view.byteLength < HEADER_BYTES || view.getUint8(0) !== 2) return null;
    let offset = 5;
    const read = () => {
        const value = view.getInt32(offset, true) / 2 ** 24;
        offset += 4;
        return value;
    };
    const Left = read(), Right = read();
    const bands = Math.floor((view.byteLength - HEADER_BYTES) / 16); // 4 Blöcke à 4 Bytes pro Band
    const block = () => Array.from({ length: bands }, read);
    return {
        Gains: { pre: view.getInt16(1, true) / 10, post: view.getInt16(3, true) / 10 },
        raw: { Left, Right, Rta: { preL: block(), preR: block(), postL: block(), postR: block() } }
    };
}
