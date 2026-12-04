// -------------------------------------
// Mikrofon im Browser (Web Audio). Kein DOM. Töne erzeugt der DSP selbst (api.startTestSignal).
//
// WIE UNBEARBEITET IST DAS SIGNAL? Alles, was der Browser selbst verändern würde, ist unten abgeschaltet (RAW_AUDIO).
// Nicht abschalten lässt sich, was das Handy davor macht: Chrome auf Android nimmt absichtlich nicht die Quelle
// "unprocessed", weil sie manchen Geräten zu leise ist (Chromium: media/audio/android/aaudio_stream_wrapper.cc).
// Der Hersteller kann deshalb weiter Rauschen unterdrücken oder Höhen absenken. Eine Webseite kann das nur erkennen:
//   info().problems     was der Browser über das Mikrofon meldet (Abtastrate, aktive Bearbeitung)
//   measure().drops     wird ein gleichmäßiges Rauschen während der Messung leiser, regelt das Handy es weg
// -------------------------------------

import { meanPowerDb } from '../logic/levels.js';

const READ_INTERVAL_MS = 100;
const RAW_AUDIO = {
    echoCancellation: false, noiseSuppression: false, autoGainControl: false, voiceIsolation: false,
    channelCount: 1, sampleRate: 48000
};
const PROCESSING_NAMES = {
    echoCancellation: 'Echounterdrückung', noiseSuppression: 'Rauschunterdrückung',
    autoGainControl: 'automatische Lautstärke', voiceIsolation: 'Stimmenfilter'
};

// Was das Signal verfälscht, als Liste von Texten. settings: MediaStreamTrack.getSettings(), maxFreq: höchstes gemessenes Band
function findProblems(settings, maxFreq) {
    const problems = Object.keys(PROCESSING_NAMES).filter(key => settings[key] === true || typeof settings[key] === 'string')
        .map(key => `${PROCESSING_NAMES[key]} lässt sich nicht ausschalten`);
    // Ein Mikrofon liefert nur Frequenzen bis zur halben Abtastrate; das obere Band reicht noch eine halbe Oktave höher
    if (settings.sampleRate && settings.sampleRate / 2 < maxFreq * Math.SQRT2) {
        problems.push(`das Mikrofon liefert nur Töne bis ${Math.round(settings.sampleRate / 2000)} kHz (Bluetooth-Headset verbunden?)`);
    }
    return problems;
}

// bandFreqs: Bänder (ca. 1 Oktave breit), deren Pegel zusätzlich zum Gesamtpegel gemessen wird
export function createMicrophone(bandFreqs = []) {
    let active = null;    // { ctx, stream, timer, channels, info } solange das Mikrofon läuft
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
                stream = await navigator.mediaDevices.getUserMedia({ audio: RAW_AUDIO });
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
            const [track] = stream.getAudioTracks();
            const settings = track.getSettings();
            console.info('Mikrofon:', track.label, settings);
            active = {
                ctx, stream, channels, timer: setInterval(() => read(channels), READ_INTERVAL_MS),
                info: { label: track.label, sampleRate: settings.sampleRate || ctx.sampleRate, problems: findProblems(settings, Math.max(0, ...bandFreqs)) }
            };
        },

        stop() {
            if (!active) return;
            clearInterval(active.timer);
            active.stream.getTracks().forEach(track => track.stop());
            active.ctx.close();
            active = null;
        },

        // { label, sampleRate, problems: [Texte] } des laufenden Mikrofons
        info: () => active.info,

        // Mittlere Leistung über seconds Sekunden -> { db, bands: [dB je Band], drops: [dB je Band], peak }
        // drops: um so viel war die zweite Hälfte leiser als die erste. Ein gleichmäßiges Rauschen sollte etwa 0 ergeben.
        async measure(seconds) {
            recording = { powers: active.channels.map(() => []), peak: 0 };
            await new Promise(resolve => setTimeout(resolve, seconds * 1000));
            const { powers, peak } = recording;
            recording = null;
            const [db, ...bands] = powers.map(meanPowerDb);
            const drops = powers.slice(1).map(values => {
                const half = Math.floor(values.length / 2);
                return meanPowerDb(values.slice(0, half)) - meanPowerDb(values.slice(half));
            });
            return { db, bands, drops, peak };
        }
    };
}
