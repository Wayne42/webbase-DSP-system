// -------------------------------------
// Übertragungsweg zum ESP32: WLAN (HTTP + WebSocket) oder Bluetooth Low Energy (BLE)
// Wird von app.js und hoertest.js genutzt. Beide Wege liefern dieselben Befehle und Daten:
//   DspTransport.post(path, data)  -> Promise<Antworttext>     (z. B. post('/filter3', { freq3: 1000, ... }))
//   DspTransport.getSettings()     -> Promise<Einstellungen>   (wie GET /settings)
//   DspTransport.onMeter(cb)       -> cb({ Left, Right, Gains, Rta }) alle 250 ms
//   DspTransport.onReady(cb)       -> cb() sobald Befehle möglich sind (BLE: nach jedem Verbinden)
//   DspTransport.bindStatus(button, text) -> Verbindungsanzeige oben rechts (BLE: Klick = verbinden)
//
// Auswahl: Seite vom ESP32 geladen -> WLAN. Sonst (App, localhost) -> Bluetooth.
// Erzwingen per URL: ?transport=wifi oder ?transport=ble
//
// BLE-Protokoll siehe firmware/include/BleHandler.h (UUIDs müssen übereinstimmen).
// -------------------------------------

const DspTransport = (() => {
    const BLE = {
        service: 'a8c1e000-7d4e-4b3a-9f2a-5c6e8d1b2f30',
        command: 'a8c1e001-7d4e-4b3a-9f2a-5c6e8d1b2f30',
        response: 'a8c1e002-7d4e-4b3a-9f2a-5c6e8d1b2f30',
        meter: 'a8c1e003-7d4e-4b3a-9f2a-5c6e8d1b2f30'
    };
    const RESPONSE_TIMEOUT_MS = 6000;
    const RECONNECT_MS = 2000;

    const meterListeners = [];
    const readyListeners = [];
    const statusListeners = [];
    let status = { state: 'pending', text: 'Verbinde …', clickable: false };

    function setStatus(state, text, clickable = false) {
        status = { state, text, clickable };
        statusListeners.forEach(cb => cb(status));
    }
    function emitMeter(data) { meterListeners.forEach(cb => cb(data)); }
    function emitReady() { readyListeners.forEach(cb => cb()); }

    // --- Auswahl des Übertragungswegs ---
    const isNativeApp = !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
    const servedByEsp = location.protocol === 'http:' && !!location.hostname &&
        location.hostname !== 'localhost' && location.hostname !== '127.0.0.1';
    const forced = new URLSearchParams(location.search).get('transport');
    const webBluetooth = !!(navigator.bluetooth && window.isSecureContext);
    // Nur die vom ESP32 geladene Seite nutzt WLAN. Überall sonst (GitHub Pages, App, localhost)
    // Bluetooth: eine HTTPS-Seite darf den ESP32 gar nicht per http erreichen, ein Rückfall
    // auf WLAN würde dort nie funktionieren.
    let mode;
    if (forced === 'wifi' || forced === 'ble') mode = forced;
    else mode = servedByEsp ? 'wifi' : 'ble';
    const bluetoothSupported = isNativeApp || webBluetooth;

    // =====================================
    // WLAN: HTTP-Formular-POST + WebSocket (Port 81)
    // =====================================
    const wifi = (() => {
        const host = servedByEsp ? location.hostname : 'esp32.local';
        const base = servedByEsp ? '' : `http://${host}`;

        async function post(path, data) {
            const response = await fetch(base + path, {
                method: 'POST',
                headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
                body: new URLSearchParams(data)
            });
            const text = await response.text();
            if (!response.ok) throw new Error(text || response.statusText);
            return text;
        }

        async function getSettings() {
            const response = await fetch(base + '/settings');
            if (!response.ok) throw new Error(response.statusText);
            return response.json();
        }

        function start() {
            emitReady(); // HTTP geht sofort
            const connect = () => {
                setStatus('pending', 'Verbinde …');
                const socket = new WebSocket(`ws://${host}:81/`);
                socket.onopen = () => setStatus('ok', 'Verbunden');
                socket.onclose = () => {
                    setStatus('error', 'Getrennt');
                    setTimeout(connect, RECONNECT_MS);
                };
                socket.onerror = () => socket.close(); // löst onclose -> neuer Versuch aus
                socket.onmessage = event => {
                    if (event.data === 'Connected') return;
                    try {
                        emitMeter(JSON.parse(event.data));
                    } catch (err) {
                        console.error('Ungültige Nachricht vom ESP:', event.data, err);
                    }
                };
            };
            connect();
        }

        return { post, getSettings, start, connect: () => {}, isReady: () => true };
    })();

    // =====================================
    // Bluetooth Low Energy
    // =====================================
    const ble = (() => {
        const encoder = new TextEncoder();
        const decoder = new TextDecoder();
        const pending = new Map(); // id -> { resolve, reject, timer }
        let nextId = 1;
        let backend = null;   // Web Bluetooth oder (später) Capacitor-Plugin, siehe unten
        let connected = false;
        let connecting = false;

        // Nachrichten kommen in Stücken: Byte 0 = Bit 7 letztes Stück, Bit 6 erstes Stück,
        // Bit 0...5 laufende Nummer (läuft nach 63 über). Fehlt ein Stück, wird die Nachricht verworfen.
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
                const total = parts.reduce((sum, p) => sum + p.length, 0);
                const message = new Uint8Array(total);
                let offset = 0;
                for (const p of parts) { message.set(p, offset); offset += p.length; }
                parts = null;
                onMessage(message);
            };
        }

        const onResponseChunk = createAssembler(bytes => {
            let message;
            try {
                message = JSON.parse(decoder.decode(bytes));
            } catch (err) {
                console.error('Ungültige BLE-Antwort:', err);
                return;
            }
            const request = pending.get(message.id);
            if (!request) return;
            pending.delete(message.id);
            clearTimeout(request.timer);
            if (message.status === 200) request.resolve(message);
            else request.reject(new Error(message.text || `Fehler ${message.status}`));
        });

        // Messwerte: Binärformat aus Meter::getBinary() (int16 little-endian in 0,1 dB, -32768 = kein Wert)
        const onMeterChunk = createAssembler(bytes => {
            const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
            if (view.byteLength < 9 || view.getUint8(0) !== 1) return;
            let offset = 1;
            const read = () => {
                const value = view.getInt16(offset, true);
                offset += 2;
                return value === -32768 ? null : value / 10;
            };
            const left = read(), right = read(), gainPre = read(), gainPost = read();
            const bands = Math.floor((view.byteLength - 9) / 8); // 4 Blöcke à 2 Bytes
            const block = () => Array.from({ length: bands }, read);
            emitMeter({
                Left: left === null ? -Infinity : left,
                Right: right === null ? -Infinity : right,
                Gains: { pre: gainPre || 0, post: gainPost || 0 },
                Rta: { preL: block(), preR: block(), postL: block(), postR: block() }
            });
        });

        // --- Web Bluetooth (Chrome/Edge am PC und auf Android, nur über https oder localhost) ---
        function webBluetoothBackend() {
            let device = null;
            let commandChar = null;
            const listening = new WeakSet(); // Chrome liefert nach dem Wiederverbinden oft dieselben Objekte

            const toBytes = value => new Uint8Array(value.buffer.slice(value.byteOffset, value.byteOffset + value.byteLength));
            function listen(characteristic, handler) {
                if (listening.has(characteristic)) return;
                listening.add(characteristic);
                characteristic.addEventListener('characteristicvaluechanged', e => handler(toBytes(e.target.value)));
            }

            async function open() {
                if (!device) {
                    device = await navigator.bluetooth.requestDevice({ filters: [{ services: [BLE.service] }] });
                    device.addEventListener('gattserverdisconnected', handleDisconnect);
                }
                const server = await device.gatt.connect();
                const service = await server.getPrimaryService(BLE.service);
                commandChar = await service.getCharacteristic(BLE.command);
                const responseChar = await service.getCharacteristic(BLE.response);
                const meterChar = await service.getCharacteristic(BLE.meter);
                listen(responseChar, onResponseChunk);
                listen(meterChar, onMeterChunk);
                await responseChar.startNotifications();
                await meterChar.startNotifications();
            }

            async function write(bytes) {
                if (commandChar.writeValueWithResponse) await commandChar.writeValueWithResponse(bytes);
                else await commandChar.writeValue(bytes);
            }

            return { open, write, canReconnect: () => !!device };
        }

        function handleDisconnect() {
            connected = false;
            pending.forEach(request => { clearTimeout(request.timer); request.reject(new Error('Bluetooth getrennt')); });
            pending.clear();
            setStatus('error', 'Bluetooth getrennt – tippen zum Verbinden', true);
            // automatisch wieder verbinden (ohne Geräteauswahl, Gerät ist bekannt)
            setTimeout(() => { if (!connected && backend && backend.canReconnect()) connect(); }, RECONNECT_MS);
        }

        async function connect() {
            if (connected || connecting) return;
            if (!backend) {
                if (navigator.bluetooth) backend = webBluetoothBackend();
                else {
                    setStatus('error', 'Bluetooth wird hier nicht unterstützt', false);
                    return;
                }
            }
            connecting = true;
            setStatus('pending', 'Bluetooth verbindet …');
            try {
                await backend.open();
                connected = true;
                setStatus('ok', 'Bluetooth verbunden');
                emitReady();
            } catch (err) {
                console.error('Bluetooth-Verbindung fehlgeschlagen:', err);
                setStatus('error', 'Bluetooth verbinden', true);
            } finally {
                connecting = false;
            }
        }

        // Befehl senden und auf die Antwort mit derselben id warten.
        // Beim ersten Befehl fragt das Handy ggf. nach der PIN (Kopplung); schlägt das Schreiben
        // währenddessen fehl, wird einmal wiederholt.
        async function request(path, args) {
            if (!connected) throw new Error('Nicht verbunden – oben rechts auf „Bluetooth verbinden“ tippen');
            const id = nextId++;
            const bytes = encoder.encode(JSON.stringify({ id, path, args }));
            if (bytes.length > 512) throw new Error('Befehl zu lang für Bluetooth');
            const answer = new Promise((resolve, reject) => {
                const timer = setTimeout(() => {
                    pending.delete(id);
                    reject(new Error('Keine Antwort vom ESP32 (Bluetooth)'));
                }, RESPONSE_TIMEOUT_MS);
                pending.set(id, { resolve, reject, timer });
            });
            try {
                await backend.write(bytes);
            } catch (err) {
                await new Promise(r => setTimeout(r, 1500)); // z. B. während der Kopplung
                await backend.write(bytes);
            }
            return answer;
        }

        async function post(path, data) {
            const message = await request(path, data || {});
            return message.text || '';
        }

        async function getSettings() {
            const message = await request('/settings', {});
            return message.json;
        }

        function start() {
            if (!bluetoothSupported) {
                setStatus('error', 'Kein Bluetooth im Browser', false);
                return;
            }
            setStatus('error', 'Bluetooth verbinden', true); // Browser verlangen einen Klick zum Verbinden
        }

        return { post, getSettings, start, connect, isReady: () => connected };
    })();

    const active = mode === 'ble' ? ble : wifi;

    return {
        mode,
        bluetoothSupported,
        // Statusänderungen: { state: 'ok' | 'error' | 'pending', text, clickable }
        onStatus(cb) { statusListeners.push(cb); cb(status); },
        post: (path, data) => active.post(path, data),
        getSettings: () => active.getSettings(),
        onMeter(cb) { meterListeners.push(cb); },
        onReady(cb) { readyListeners.push(cb); },
        connect: () => active.connect(),
        isReady: () => active.isReady(), // true = Befehle sind gerade möglich

        // Verbindungsanzeige: Punkt + Text; bei Bluetooth startet ein Klick die Verbindung
        bindStatus(element, textElement) {
            const show = s => {
                element.dataset.state = s.state;
                textElement.textContent = s.text;
                element.classList.toggle('is-clickable', s.clickable);
                element.title = mode === 'ble' ? 'Bluetooth-Verbindung' : 'WLAN-Verbindung (WebSocket)';
            };
            statusListeners.push(show);
            show(status);
            element.addEventListener('click', () => { if (status.clickable) active.connect(); });
        },

        // nach dem Einbinden von app.js / hoertest.js aufrufen
        start() { active.start(); }
    };
})();
