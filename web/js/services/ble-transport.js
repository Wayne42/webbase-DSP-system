// -------------------------------------
// Bluetooth-Verbindung zum ESP32 (Web Bluetooth). Kein DOM.
// Web Bluetooth gibt es nur in Chrome und Edge (Android, Windows, macOS),
// nur über https (GitHub Pages) oder localhost, und connect() nur nach einem Klick.
//
// API:
//   connect()                    Verbindung aufbauen (Gerät auswählen, beim nächsten Mal automatisch)
//   request(path, args)          Befehl senden -> Promise<Antwort { id, status, text | json }>
//   setMeterEnabled(on)          Messwerte abonnieren / abbestellen
//   onStatus(cb), onReady(cb), onMeter(cb), offMeter(cb)
// -------------------------------------

import { BLE } from '../config.js';
import { createAssembler, decodeMeter, decodeResponse, encodeCommand } from './ble-protocol.js';

export function createBleTransport() {
    const bluetoothSupported = !!(navigator.bluetooth && window.isSecureContext);

    const listeners = { status: [], ready: [], meter: [] };
    const pending = new Map(); // Befehls-id -> { resolve, reject, timer }
    let status = bluetoothSupported
        ? { state: 'error', text: 'Bluetooth verbinden', clickable: true }
        : { state: 'error', text: 'Kein Bluetooth im Browser', clickable: false };
    let nextId = 1;
    let device = null;       // gewähltes Gerät (bleibt für das Wiederverbinden gemerkt)
    let commandChar = null;
    let meterChar = null;
    let connected = false;
    let connecting = false;
    let meterWanted = false;

    const emit = (type, value) => listeners[type].forEach(cb => cb(value));
    function setStatus(state, text, clickable = false) {
        status = { state, text, clickable };
        emit('status', status);
    }

    // --- Empfang ---
    const onResponseChunk = createAssembler(bytes => {
        let message;
        try {
            message = decodeResponse(bytes);
        } catch (err) {
            console.error('Ungültige Antwort vom ESP32:', err);
            return;
        }
        const request = pending.get(message.id);
        if (!request) return;
        pending.delete(message.id);
        clearTimeout(request.timer);
        if (message.status === 200) request.resolve(message);
        else request.reject(new Error(message.text || `Fehler ${message.status}`));
    });

    const onMeterChunk = createAssembler(bytes => {
        const data = decodeMeter(bytes);
        if (data) emit('meter', data);
    });

    const listening = new WeakSet(); // Chrome liefert nach dem Wiederverbinden oft dieselben Objekte
    function listen(characteristic, handler) {
        if (listening.has(characteristic)) return;
        listening.add(characteristic);
        characteristic.addEventListener('characteristicvaluechanged', event => {
            const value = event.target.value;
            handler(new Uint8Array(value.buffer.slice(value.byteOffset, value.byteOffset + value.byteLength)));
        });
    }

    // --- Verbinden / Trennen ---
    async function connect() {
        if (connected || connecting) return;
        if (!bluetoothSupported) {
            setStatus('error', 'Kein Bluetooth im Browser');
            return;
        }
        connecting = true;
        setStatus('pending', 'Bluetooth verbindet …');
        try {
            if (!device) {
                // Gerät per Service-UUID oder Name finden (der Name steht im Scan-Response)
                device = await navigator.bluetooth.requestDevice({
                    filters: [{ services: [BLE.service] }, { name: BLE.deviceName }, { namePrefix: 'DSP' }],
                    optionalServices: [BLE.service]
                });
                device.addEventListener('gattserverdisconnected', onDisconnected);
            }
            const server = await device.gatt.connect();
            const service = await server.getPrimaryService(BLE.service);
            commandChar = await service.getCharacteristic(BLE.command);
            const responseChar = await service.getCharacteristic(BLE.response);
            meterChar = await service.getCharacteristic(BLE.meter);
            listen(responseChar, onResponseChunk);
            listen(meterChar, onMeterChunk);
            await responseChar.startNotifications();
            if (meterWanted) await meterChar.startNotifications(); // nur abonnieren, wenn eingeschaltet

            connected = true;
            setStatus('ok', 'Bluetooth verbunden');
            emit('ready');
        } catch (err) {
            console.error('Bluetooth-Verbindung fehlgeschlagen:', err);
            setStatus('error', 'Bluetooth verbinden', true);
        } finally {
            connecting = false;
        }
    }

    function onDisconnected() {
        connected = false;
        pending.forEach(request => { clearTimeout(request.timer); request.reject(new Error('Bluetooth getrennt')); });
        pending.clear();
        setStatus('error', 'Bluetooth getrennt – tippen zum Verbinden', true);
        setTimeout(() => { if (!connected) connect(); }, BLE.reconnectMs); // Gerät ist bekannt
    }

    // --- Befehle ---
    async function write(bytes) {
        if (commandChar.writeValueWithResponse) await commandChar.writeValueWithResponse(bytes);
        else await commandChar.writeValue(bytes);
    }

    // Befehl senden und auf die Antwort mit derselben id warten. Beim ersten Befehl fragt das
    // Gerät ggf. nach der PIN (Kopplung); schlägt das Schreiben währenddessen fehl, einmal wiederholen.
    async function request(path, args = {}) {
        if (!connected) throw new Error('Nicht verbunden – oben auf „Per Bluetooth verbinden“ tippen');
        const id = nextId++;
        const bytes = encodeCommand(id, path, args);
        if (bytes.length > BLE.maxCommandBytes) throw new Error('Befehl zu lang für Bluetooth');

        const answer = new Promise((resolve, reject) => {
            const timer = setTimeout(() => {
                pending.delete(id);
                reject(new Error('Keine Antwort vom ESP32'));
            }, BLE.responseTimeoutMs);
            pending.set(id, { resolve, reject, timer });
        });
        try {
            await write(bytes);
        } catch (err) {
            await new Promise(r => setTimeout(r, 1500)); // z. B. während der Kopplung
            await write(bytes);
        }
        return answer;
    }

    // Messwerte abonnieren / abbestellen. Ohne Abo liest der ESP32 den DSP gar nicht
    // (die laufende Abfrage kann ein Störgeräusch verursachen).
    async function setMeterEnabled(enabled) {
        meterWanted = enabled;
        if (!connected || !meterChar) return; // wird beim nächsten Verbinden übernommen
        try {
            if (enabled) await meterChar.startNotifications();
            else await meterChar.stopNotifications();
        } catch (err) {
            console.error('Messwerte konnten nicht umgeschaltet werden:', err);
        }
    }

    return {
        bluetoothSupported,
        connect,
        request,
        setMeterEnabled,
        isReady: () => connected,
        getStatus: () => status,
        onStatus(cb) { listeners.status.push(cb); cb(status); },
        onReady(cb) { listeners.ready.push(cb); },
        onMeter(cb) { listeners.meter.push(cb); },
        offMeter(cb) {
            const index = listeners.meter.indexOf(cb);
            if (index >= 0) listeners.meter.splice(index, 1);
        }
    };
}
