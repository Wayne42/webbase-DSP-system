// -------------------------------------
// Verbindung zum ESP32 per Bluetooth Low Energy (Web Bluetooth)
// Wird von app.js und hoertest.js genutzt:
//   DspTransport.connect()         -> Verbindung aufbauen (muss durch einen Klick ausgelöst werden)
//   DspTransport.post(path, data)  -> Promise<Antworttext>     z. B. post('/filter3', { freq3: 1000, ... })
//   DspTransport.getSettings()     -> Promise<Einstellungen>   alle gespeicherten Werte
//   DspTransport.onMeter(cb)       -> cb({ Left, Right, Gains, Rta }) alle 250 ms, solange eingeschaltet
//   DspTransport.setMeterEnabled(b) -> Messwerte ein/aus (aus = der ESP32 fragt den DSP gar nicht ab)
//   DspTransport.onReady(cb)       -> cb() nach jedem erfolgreichen Verbinden
//   DspTransport.onStatus(cb)      -> cb({ state: 'ok' | 'error' | 'pending', text, clickable })
//   DspTransport.bindStatus(button, text) -> kleine Verbindungsanzeige oben rechts
//
// Web Bluetooth gibt es nur in Chrome und Edge (Android, Windows, macOS) und nur über
// https (GitHub Pages) oder localhost.
//
// Protokoll (muss zu firmware/include/BleHandler.h passen):
//   Befehl   (write):  JSON {"id": 7, "path": "/filter3", "args": {...}}, max. 512 Bytes
//   Antwort  (notify): JSON {"id": 7, "status": 200, "text": "..."} oder {"id": 7, "status": 200, "json": {...}}
//   Messwerte (notify): Binärformat, siehe decodeMeter()
//   Notifications kommen in Stücken: Byte 0 = Bit 7 letztes Stück, Bit 6 erstes Stück,
//   Bit 0...5 laufende Nummer (läuft nach 63 über); danach die Nutzdaten.
// -------------------------------------

const DspTransport = (() => {
    const BLE = {
        deviceName: 'DSP-Hoergeraet', // = BLE_DEVICE_NAME in firmware/include/BleHandler.h
        service: 'a8c1e000-7d4e-4b3a-9f2a-5c6e8d1b2f30',
        command: 'a8c1e001-7d4e-4b3a-9f2a-5c6e8d1b2f30',
        response: 'a8c1e002-7d4e-4b3a-9f2a-5c6e8d1b2f30',
        meter: 'a8c1e003-7d4e-4b3a-9f2a-5c6e8d1b2f30'
    };
    const RESPONSE_TIMEOUT_MS = 6000; // so lange auf die Antwort eines Befehls warten
    const RECONNECT_MS = 2000;        // nach einer Trennung automatisch wieder verbinden

    const bluetoothSupported = !!(navigator.bluetooth && window.isSecureContext);
    const encoder = new TextEncoder();
    const decoder = new TextDecoder();

    const meterListeners = [];
    const readyListeners = [];
    const statusListeners = [];
    const pending = new Map(); // Befehls-id -> { resolve, reject, timer }

    let status = bluetoothSupported
        ? { state: 'error', text: 'Bluetooth verbinden', clickable: true }
        : { state: 'error', text: 'Kein Bluetooth im Browser', clickable: false };
    let nextId = 1;
    let device = null;        // gewähltes Bluetooth-Gerät (bleibt für das Wiederverbinden gemerkt)
    let commandChar = null;   // Characteristic für Befehle
    let connected = false;
    let connecting = false;
    let meterChar = null;     // Characteristic für Messwerte
    let meterWanted = false;  // Messwerte gewünscht? (Abfrage kann ein Störgeräusch verursachen)

    function setStatus(state, text, clickable = false) {
        status = { state, text, clickable };
        statusListeners.forEach(cb => cb(status));
    }

    // -------------------------------------
    // Empfangene Stücke zu ganzen Nachrichten zusammensetzen
    // -------------------------------------
    function createAssembler(onMessage) {
        let parts = null; // null = keine Nachricht in Arbeit
        let expected = 0;
        return bytes => {
            if (bytes.length === 0) return;
            const sequence = bytes[0] & 0x3f;
            const first = (bytes[0] & 0x40) !== 0;
            const last = (bytes[0] & 0x80) !== 0;
            if (first) parts = [];
            else if (parts === null || sequence !== expected) { parts = null; return; } // Stück verloren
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

    // Antwort auf einen Befehl: passende wartende Anfrage (gleiche id) erfüllen
    const onResponseChunk = createAssembler(bytes => {
        let message;
        try {
            message = JSON.parse(decoder.decode(bytes));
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

    // Messwerte, Binärformat aus Meter::getBinary() in der Firmware:
    // [0] Version = 1, danach int16 little-endian in 0,1 dB: Left, Right, GainPre, GainPost,
    // preL[8], preR[8], postL[8], postR[8]; -32768 = kein Wert
    function decodeMeter(bytes) {
        const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
        if (view.byteLength < 9 || view.getUint8(0) !== 1) return null;
        let offset = 1;
        const read = () => {
            const value = view.getInt16(offset, true);
            offset += 2;
            return value === -32768 ? null : value / 10;
        };
        const left = read(), right = read(), gainPre = read(), gainPost = read();
        const bands = Math.floor((view.byteLength - 9) / 8); // 4 Blöcke à 2 Bytes pro Band
        const block = () => Array.from({ length: bands }, read);
        return {
            Left: left === null ? -Infinity : left,
            Right: right === null ? -Infinity : right,
            Gains: { pre: gainPre || 0, post: gainPost || 0 },
            Rta: { preL: block(), preR: block(), postL: block(), postR: block() }
        };
    }
    const onMeterChunk = createAssembler(bytes => {
        const data = decodeMeter(bytes);
        if (data) meterListeners.forEach(cb => cb(data));
    });

    // -------------------------------------
    // Verbinden / Trennen
    // -------------------------------------
    const listening = new WeakSet(); // Chrome liefert nach dem Wiederverbinden oft dieselben Objekte
    function listen(characteristic, handler) {
        if (listening.has(characteristic)) return;
        listening.add(characteristic);
        characteristic.addEventListener('characteristicvaluechanged', event => {
            const value = event.target.value;
            handler(new Uint8Array(value.buffer.slice(value.byteOffset, value.byteOffset + value.byteLength)));
        });
    }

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
            readyListeners.forEach(cb => cb());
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
        // Gerät ist bekannt -> ohne erneute Auswahl wieder verbinden
        setTimeout(() => { if (!connected) connect(); }, RECONNECT_MS);
    }

    // -------------------------------------
    // Befehle
    // -------------------------------------
    async function writeCommand(bytes) {
        if (commandChar.writeValueWithResponse) await commandChar.writeValueWithResponse(bytes);
        else await commandChar.writeValue(bytes);
    }

    // Befehl senden und auf die Antwort mit derselben id warten. Beim ersten Befehl fragt
    // das Gerät ggf. nach der PIN (Kopplung); schlägt das Schreiben währenddessen fehl,
    // wird einmal wiederholt.
    async function request(path, args) {
        if (!connected) throw new Error('Nicht verbunden – oben auf „Per Bluetooth verbinden“ tippen');
        const id = nextId++;
        const bytes = encoder.encode(JSON.stringify({ id, path, args }));
        if (bytes.length > 512) throw new Error('Befehl zu lang für Bluetooth');

        const answer = new Promise((resolve, reject) => {
            const timer = setTimeout(() => {
                pending.delete(id);
                reject(new Error('Keine Antwort vom ESP32'));
            }, RESPONSE_TIMEOUT_MS);
            pending.set(id, { resolve, reject, timer });
        });
        try {
            await writeCommand(bytes);
        } catch (err) {
            await new Promise(r => setTimeout(r, 1500)); // z. B. während der Kopplung
            await writeCommand(bytes);
        }
        return answer;
    }

    return {
        bluetoothSupported,
        connect,
        isReady: () => connected,
        // Messwerte ein-/ausschalten: Abo an/ab -> der ESP32 liest den DSP nur bei bestehendem Abo
        async setMeterEnabled(enabled) {
            meterWanted = enabled;
            if (!connected || !meterChar) return; // wird beim nächsten Verbinden übernommen
            try {
                if (enabled) await meterChar.startNotifications();
                else await meterChar.stopNotifications();
            } catch (err) {
                console.error('Messwerte konnten nicht umgeschaltet werden:', err);
            }
        },
        isMeterEnabled: () => meterWanted,
        post: async (path, data) => (await request(path, data || {})).text || '',
        getSettings: async () => (await request('/settings', {})).json,
        onMeter(cb) { meterListeners.push(cb); },
        offMeter(cb) {
            const index = meterListeners.indexOf(cb);
            if (index >= 0) meterListeners.splice(index, 1);
        },
        onReady(cb) { readyListeners.push(cb); },
        onStatus(cb) { statusListeners.push(cb); cb(status); },

        // kleine Verbindungsanzeige: Punkt + Text, Klick verbindet
        bindStatus(element, textElement) {
            this.onStatus(s => {
                element.dataset.state = s.state;
                textElement.textContent = s.text;
                element.classList.toggle('is-clickable', s.clickable);
            });
            element.title = 'Bluetooth-Verbindung zum ESP32';
            element.addEventListener('click', () => { if (status.clickable) connect(); });
        }
    };
})();
