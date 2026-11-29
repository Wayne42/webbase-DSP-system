// -------------------------------------
// Kalibrierung (Ansicht "Kalibrierung" in index.html)
// Verknüpft den Ausgangspegel des DSP (dBFS) mit der realen Lautstärke am Hörplatz (dB SPL):
//   1. Mikrofon misst den Schallpegel:  SPL = Mikrofonpegel (dBFS) + Mikrofon-Korrektur
//   2. Gleichzeitig liefert der ESP32 den Ausgangspegel L+R (dBFS) per Bluetooth
//   3. Versatz = SPL − Ausgangspegel  -> auf dem ESP32 gespeichert (Befehl /calibration)
// Gemessen wird ungewichtet (keine A-Bewertung) mit breitbandigem Rauschen.
//
// Mikrofon-Korrektur: Startwert nach der Android-Kompatibilitätsrichtlinie (CDD): eine 90-dB-SPL-
// Quelle bei 1 kHz soll RMS 2500 (16 Bit) ergeben = −22,4 dBFS -> Korrektur 112,4 dB.
// Handys halten das nur ungefähr ein (ca. ±5 dB); ein Referenzwert eines Schallpegelmessers
// korrigiert das. Die Korrektur gehört zum Gerät und wird nur im Browser gespeichert.
// -------------------------------------

const calibrationUI = (() => {
    const MIC_OFFSET_DEFAULT = 112.4;  // dB, siehe oben
    const MEASURE_SECONDS = 5;
    const NOISE_SECONDS = 3;
    const MIN_DSP_LEVEL_DB = -70;      // darunter liegt am DSP-Ausgang kein brauchbares Signal an
    const MIN_DISTANCE_DB = 10;        // Messsignal soll mind. 10 dB über dem Umgebungsgeräusch liegen
    const MIN_MIC_LEVEL_DB = -100;     // darunter liefert das Mikrofon praktisch nichts (stumm/blockiert)
    const OFFSET_RANGE = { min: 20, max: 200 }; // plausibler Versatz in dB (wie in der Firmware geprüft)
    const outputId = 'outputCal';

    const fmt = v => v.toFixed(1).replace('.', ',').replace('-', '−');
    const toDb = power => (power > 0 ? 10 * Math.log10(power) : -Infinity);

    let micOffset = Number(store.get('calMicOffset', MIC_OFFSET_DEFAULT)) || MIC_OFFSET_DEFAULT;
    let audioCtx = null;
    let analyser = null;
    let micStream = null;
    let micTimer = null;
    let micSamples = null;    // während einer Messung: Liste der Leistungen (je 100 ms)
    let micPeak = 0;          // höchster Abtastwert während einer Messung (Übersteuerung?)
    let noiseDb = null;       // gemessenes Umgebungsgeräusch (dBFS am Mikrofon)
    let noiseSource = null;   // abgespieltes Rauschen
    let lastResult = null;    // { micDb, dspDb }

    // --- Mikrofon ---
    function getAudioContext() {
        if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
        if (audioCtx.state === 'suspended') audioCtx.resume();
        return audioCtx;
    }

    async function startMic() {
        if (micStream) return true;
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
            setStatus(outputId, 'Dieser Browser erlaubt hier kein Mikrofon (nur über https, z. B. GitHub Pages).', 'error');
            return false;
        }
        try {
            // Automatische Lautstärke, Rausch- und Echounterdrückung aus: sie würden die Messung verfälschen
            micStream = await navigator.mediaDevices.getUserMedia({
                audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 }
            });
        } catch (err) {
            setStatus(outputId, 'Kein Zugriff auf das Mikrofon: ' + err.message, 'error');
            return false;
        }
        const ctx = getAudioContext();
        const source = ctx.createMediaStreamSource(micStream);
        const highpass = ctx.createBiquadFilter(); // Trittschall/Wind unter 40 Hz ignorieren
        highpass.type = 'highpass';
        highpass.frequency.value = 40;
        analyser = ctx.createAnalyser();
        analyser.fftSize = 4096;
        source.connect(highpass).connect(analyser);

        const buffer = new Float32Array(analyser.fftSize);
        micTimer = setInterval(() => {
            analyser.getFloatTimeDomainData(buffer);
            let sum = 0;
            let peak = 0;
            for (const x of buffer) {
                sum += x * x;
                peak = Math.max(peak, Math.abs(x));
            }
            const power = sum / buffer.length;
            if (micSamples) {
                micSamples.push(power);
                micPeak = Math.max(micPeak, peak);
            }
            const db = toDb(power);
            $('calMicLevel').textContent = Number.isFinite(db)
                ? `${fmt(db)} dBFS ≈ ${Math.round(db + micOffset)} dB SPL`
                : '–';
        }, 100);

        $('calMicStart').textContent = 'Mikrofon läuft';
        $('calMicStart').disabled = true;
        return true;
    }

    // Mittlere Leistung des Mikrofons über eine Zeitspanne (in dBFS)
    async function measureMic(seconds) {
        micSamples = [];
        micPeak = 0;
        await new Promise(r => setTimeout(r, seconds * 1000));
        const samples = micSamples;
        micSamples = null;
        return toDb(samples.reduce((a, b) => a + b, 0) / Math.max(1, samples.length));
    }

    // --- Rauschen abspielen (rosa Rauschen, Paul-Kellet-Filter), ca. −20 dBFS RMS ---
    function createPinkNoise(ctx, seconds = 5) {
        const length = ctx.sampleRate * seconds;
        const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
        const data = buffer.getChannelData(0);
        let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0, power = 0;
        for (let i = 0; i < length; i++) {
            const white = Math.random() * 2 - 1;
            b0 = 0.99886 * b0 + white * 0.0555179;
            b1 = 0.99332 * b1 + white * 0.0750759;
            b2 = 0.96900 * b2 + white * 0.1538520;
            b3 = 0.86650 * b3 + white * 0.3104856;
            b4 = 0.55000 * b4 + white * 0.5329522;
            b5 = -0.7616 * b5 - white * 0.0168980;
            data[i] = b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362;
            b6 = white * 0.115926;
            power += data[i] * data[i];
        }
        const scale = Math.pow(10, -20 / 20) / Math.sqrt(power / length); // auf −20 dBFS RMS
        for (let i = 0; i < length; i++) data[i] *= scale;
        return buffer;
    }

    function toggleNoise() {
        const button = $('calPlay');
        if (noiseSource) {
            noiseSource.stop();
            noiseSource = null;
            button.textContent = 'Rauschen abspielen';
            return;
        }
        const ctx = getAudioContext();
        noiseSource = ctx.createBufferSource();
        noiseSource.buffer = createPinkNoise(ctx);
        noiseSource.loop = true;
        noiseSource.connect(ctx.destination);
        noiseSource.start();
        button.textContent = 'Rauschen stoppen';
    }

    // --- Ausgangspegel des DSP (per Bluetooth) während der Messung sammeln ---
    async function measureDsp(seconds) {
        const powers = [];
        const handler = data => {
            const db = sumLevelsDb(data.Left, data.Right);
            powers.push(Number.isFinite(db) ? Math.pow(10, db / 10) : 0);
        };
        DspTransport.onMeter(handler);
        await DspTransport.setMeterEnabled(true); // Messwerte vorübergehend einschalten
        await new Promise(r => setTimeout(r, seconds * 1000));
        await DspTransport.setMeterEnabled(liveMeterUI.isOn()); // zurück auf die Einstellung des Schalters
        DspTransport.offMeter(handler);
        if (powers.length === 0) return null;
        return toDb(powers.reduce((a, b) => a + b, 0) / powers.length);
    }

    // --- Ablauf ---
    async function measureNoise() {
        if (!(await startMic())) return;
        setStatus(outputId, `Ruhe messen … ${NOISE_SECONDS} s still sein`, 'info');
        noiseDb = await measureMic(NOISE_SECONDS);
        $('calNoiseResult').textContent = `Umgebung: ${fmt(noiseDb)} dBFS ≈ ${Math.round(noiseDb + micOffset)} dB SPL`;
        setStatus(outputId, '', 'info');
    }

    async function measure() {
        if (!DspTransport.isReady()) {
            setStatus(outputId, 'Erst per Bluetooth mit dem ESP32 verbinden.', 'error');
            return;
        }
        if (!(await startMic())) return;
        const button = $('calMeasure');
        button.disabled = true;
        $('calResult').hidden = true;
        setStatus(outputId, `Messe ${MEASURE_SECONDS} s … Rauschen muss laufen`, 'info');
        try {
            const [micDb, dspDb] = await Promise.all([measureMic(MEASURE_SECONDS + 0.5), measureDsp(MEASURE_SECONDS + 0.5)]);
            if (dspDb === null) throw new Error('Keine Messwerte vom ESP32 erhalten.');
            if (!Number.isFinite(micDb) || micDb < MIN_MIC_LEVEL_DB) {
                throw new Error('Das Mikrofon liefert kein Signal. Mikrofon-Erlaubnis prüfen, ggf. Seite neu laden.');
            }
            if (dspDb < MIN_DSP_LEVEL_DB) {
                throw new Error(`Am DSP-Ausgang liegt kein Signal an (${fmt(dspDb)} dBFS). Läuft das Rauschen? Mute aus?`);
            }
            const warnings = [];
            if (micPeak > 0.98) warnings.push('Mikrofon übersteuert – leiser stellen oder weiter weg.');
            if (noiseDb !== null && micDb - noiseDb < MIN_DISTANCE_DB) {
                warnings.push(`Nur ${fmt(micDb - noiseDb)} dB über dem Umgebungsgeräusch – lauter abspielen oder ruhiger messen.`);
            }
            lastResult = { micDb, dspDb };
            showResult();
            setStatus(outputId, warnings.join(' '), warnings.length ? 'warn' : 'info');
        } catch (err) {
            setStatus(outputId, 'Fehler: ' + err.message, 'error');
        } finally {
            button.disabled = false;
        }
    }

    // Versatz aus Messung (und optionalem Referenzwert)
    function currentOffset() {
        const raw = $('calReference').value;
        if (isValidNumber(raw)) {
            const reference = parseFloat(normalizeNumber(raw));
            return { offset: reference - lastResult.dspDb, spl: reference, withReference: true };
        }
        const spl = lastResult.micDb + micOffset;
        return { offset: spl - lastResult.dspDb, spl, withReference: false };
    }

    function showResult() {
        const { offset, spl, withReference } = currentOffset();
        $('calResultText').innerHTML =
            `Ausgang (L+R): <strong>${fmt(lastResult.dspDb)} dBFS</strong> · ` +
            `am Hörplatz: <strong>${fmt(spl)} dB SPL</strong> ${withReference ? '(Referenz)' : '(Mikrofon)'}<br>` +
            `→ Versatz <strong>${fmt(offset)} dB</strong>: z. B. −20 dBFS ≙ ${Math.round(offset - 20)} dB SPL`;
        $('calResult').hidden = false;
    }

    async function save() {
        if (!lastResult) return;
        const { offset, withReference, spl } = currentOffset();
        if (!Number.isFinite(offset) || offset < OFFSET_RANGE.min || offset > OFFSET_RANGE.max) {
            setStatus(outputId, `Versatz ${fmt(offset)} dB ist unplausibel – bitte neu messen (Referenzwert prüfen).`, 'error');
            return;
        }
        if (withReference) {
            // Mikrofon dieses Geräts gleich mitkorrigieren
            setMicOffset(spl - lastResult.micDb);
        }
        try {
            const text = await DspTransport.post('/calibration', { valid: 1, offset: offset.toFixed(1) });
            setCalibrationState({ valid: true, offset });
            show({ valid: true, offset });
            setStatus(outputId, '✓ ' + text, 'ok');
        } catch (err) {
            setStatus(outputId, 'Fehler: ' + err.message, 'error');
        }
    }

    async function remove() {
        if (!confirm('Kalibrierung löschen? Danach werden keine dB-SPL-Werte mehr angezeigt.')) return;
        try {
            const text = await DspTransport.post('/calibration', { valid: 0 });
            setCalibrationState({ valid: false });
            show({ valid: false });
            setStatus(outputId, '✓ ' + text, 'ok');
        } catch (err) {
            setStatus(outputId, 'Fehler: ' + err.message, 'error');
        }
    }

    function setMicOffset(value) {
        micOffset = value;
        store.set('calMicOffset', value);
        $('calMicOffset').value = fmt(value);
    }

    // Anzeige der gespeicherten Kalibrierung (vom ESP32)
    function show(calibration) {
        const valid = !!(calibration && calibration.valid);
        $('calCurrent').textContent = valid
            ? `Kalibriert: 0 dBFS ≙ ${fmt(Number(calibration.offset))} dB SPL (−20 dBFS ≙ ${Math.round(Number(calibration.offset) - 20)} dB SPL).`
            : 'Noch nicht kalibriert.';
        $('calCurrent').classList.toggle('is-valid', valid);
        $('calDelete').hidden = !valid;
    }

    // --- Bedienelemente ---
    $('calMicStart').addEventListener('click', startMic);
    $('calNoise').addEventListener('click', measureNoise);
    $('calPlay').addEventListener('click', toggleNoise);
    $('calMeasure').addEventListener('click', measure);
    $('calSave').addEventListener('click', save);
    $('calDelete').addEventListener('click', remove);
    $('calReference').addEventListener('input', () => { if (lastResult) showResult(); });
    $('calMicOffset').value = fmt(micOffset);
    $('calMicOffset').addEventListener('change', () => {
        const raw = $('calMicOffset').value;
        if (isValidNumber(raw)) setMicOffset(parseFloat(normalizeNumber(raw)));
        if (lastResult) showResult();
    });
    $('calMicOffsetReset').addEventListener('click', () => {
        setMicOffset(MIC_OFFSET_DEFAULT);
        if (lastResult) showResult();
    });
    show({ valid: false });

    return { show };
})();
