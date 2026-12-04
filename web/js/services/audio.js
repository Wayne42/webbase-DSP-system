// -------------------------------------
// Mikrofon im Browser (Web Audio). Kein DOM. Töne erzeugt der DSP selbst (api.startTestSignal).
// -------------------------------------

import { meanPowerDb } from '../logic/levels.js';

const READ_INTERVAL_MS = 100;

// bandFreqs: Bänder (ca. 1 Oktave breit), deren Pegel zusätzlich zum Gesamtpegel gemessen wird
export function createMicrophone(bandFreqs = []) {
    let active = null;    // { ctx, stream, timer, channels } solange das Mikrofon läuft
    let recording = null; // während einer Messung: { powers: [[...] je Kanal], peak }

    function createFilter(ctx, type, frequency, q) {
        const node = ctx.createBiquadFilter();
        node.type = type;
        node.frequency.value = frequency;
        if (q) node.Q.value = q;
        return node;
    }

    function createChannel(ctx, source, filterNode) {
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 4096;
        source.connect(filterNode).connect(analyser);
        return { analyser, buffer: new Float32Array(analyser.fftSize) };
    }

    function read(channels) {
        if (!recording) return;
        channels.forEach(({ analyser, buffer }, i) => {
            analyser.getFloatTimeDomainData(buffer);
            let sum = 0;
            for (const x of buffer) {
                sum += x * x;
                if (i === 0) recording.peak = Math.max(recording.peak, Math.abs(x));
            }
            recording.powers[i].push(sum / buffer.length); // Leistung = Mittelwert von x²; in dB: logic/levels.js
        });
    }

    return {
        // Startet das Mikrofon ohne automatische Lautstärke, Rausch- und Echounterdrückung
        // (sie würden die Messung verfälschen). Wirft einen Fehler mit verständlichem Text.
        // Muss aus einem Klick heraus aufgerufen werden (Browser-Regel für den AudioContext).
        async start() {
            if (active) return;
            if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
                throw new Error('Dieser Browser erlaubt hier kein Mikrofon (nur über https, z. B. GitHub Pages).');
            }
            const ctx = new (window.AudioContext || window.webkitAudioContext)();
            let stream;
            try {
                stream = await navigator.mediaDevices.getUserMedia({
                    audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 }
                });
            } catch (err) {
                ctx.close();
                throw new Error('Kein Zugriff auf das Mikrofon: ' + err.message);
            }
            await ctx.resume();
            const source = ctx.createMediaStreamSource(stream);
            const channels = [
                createChannel(ctx, source, createFilter(ctx, 'highpass', 40)), // gesamt, ohne Trittschall
                ...bandFreqs.map(freq => createChannel(ctx, source, createFilter(ctx, 'bandpass', freq, 1.4))) // Q 1,4 = 1 Oktave breit
            ];
            active = { ctx, stream, channels, timer: setInterval(() => read(channels), READ_INTERVAL_MS) };
        },

        stop() {
            if (!active) return;
            clearInterval(active.timer);
            active.stream.getTracks().forEach(track => track.stop());
            active.ctx.close();
            active = null;
        },

        // Mittlere Leistung über seconds Sekunden -> { db, bands: [dB je Band], peak }
        async measure(seconds) {
            recording = { powers: active.channels.map(() => []), peak: 0 };
            await new Promise(resolve => setTimeout(resolve, seconds * 1000));
            const { powers, peak } = recording;
            recording = null;
            const [db, ...bands] = powers.map(meanPowerDb);
            return { db, bands, peak };
        }
    };
}
