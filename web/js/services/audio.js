// -------------------------------------
// Ton und Mikrofon im Browser (Web Audio). Kein DOM.
//   Player:     Sinuston / weißes Rauschen / rosa Rauschen abspielen, Lautstärke ändern, Rampen
//   Mikrofon:   laufend Pegel messen, mittlere Leistung über eine Zeitspanne
// Der AudioContext muss beim ersten Mal aus einem Klick heraus erzeugt werden (Browser-Regel).
// -------------------------------------

import { dbToLinear, meanPowerDb, powerToDb } from '../logic/levels.js';

let audioCtx = null;

export function getAudioContext() {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === 'suspended') audioCtx.resume();
    return audioCtx;
}

export const audioTime = () => getAudioContext().currentTime;

// -------------------------------------
// Wiedergabe: immer nur ein Klang gleichzeitig
// -------------------------------------
let current = null; // { source, gain }
let whiteNoiseBuffer = null;

function play(source, levelDb, fadeIn) {
    stop();
    const ctx = getAudioContext();
    const gain = ctx.createGain();
    if (fadeIn) {
        // kurzer Fade-In gegen Knackser
        gain.gain.setValueAtTime(0.0001, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(dbToLinear(levelDb), ctx.currentTime + 0.02);
    } else {
        gain.gain.setValueAtTime(dbToLinear(levelDb), ctx.currentTime);
    }
    source.connect(gain).connect(ctx.destination);
    source.start();
    current = { source, gain };
}

export function playTone(freq, levelDb) {
    const osc = getAudioContext().createOscillator();
    osc.type = 'sine';
    osc.frequency.value = freq;
    play(osc, levelDb, true);
}

export function playWhiteNoise(levelDb) {
    const ctx = getAudioContext();
    if (!whiteNoiseBuffer) {
        whiteNoiseBuffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
        const data = whiteNoiseBuffer.getChannelData(0);
        for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    }
    const source = ctx.createBufferSource();
    source.buffer = whiteNoiseBuffer;
    source.loop = true;
    play(source, levelDb, false);
}

// Rosa Rauschen (Paul-Kellet-Filter), auf -20 dBFS RMS normiert, levelDb relativ dazu
export function playPinkNoise(levelDb = 0) {
    const ctx = getAudioContext();
    const length = ctx.sampleRate * 5;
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
    const scale = dbToLinear(-20) / Math.sqrt(power / length);
    for (let i = 0; i < length; i++) data[i] *= scale;

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    play(source, levelDb, false);
}

// Lautstärke des laufenden Klangs weich ändern
export function setLevel(levelDb) {
    if (!current) return;
    const now = audioCtx.currentTime;
    current.gain.gain.cancelScheduledValues(now);
    current.gain.gain.setTargetAtTime(dbToLinear(levelDb), now, 0.01);
}

// Lautstärke des laufenden Klangs gleichmäßig (in dB) von fromDb auf toDb steigern
export function rampLevel(fromDb, toDb, durationSec) {
    if (!current) return;
    const now = audioCtx.currentTime;
    current.gain.gain.cancelScheduledValues(now);
    current.gain.gain.setValueAtTime(dbToLinear(fromDb), now);
    current.gain.gain.exponentialRampToValueAtTime(dbToLinear(toDb), now + durationSec);
}

export function stop() {
    if (!current) return;
    const { source, gain } = current;
    const now = audioCtx.currentTime;
    gain.gain.cancelScheduledValues(now);
    gain.gain.setTargetAtTime(0, now, 0.01); // kurzer Fade-Out gegen Knackser
    source.stop(now + 0.1);
    current = null;
}

export const isPlaying = () => current !== null;

// -------------------------------------
// Mikrofon
// -------------------------------------
export function createMicrophone() {
    let stream = null;
    let timer = null;
    let samples = null; // während einer Messung: Leistungen (je 100 ms)
    let peak = 0;
    const levelListeners = [];

    // Startet das Mikrofon ohne automatische Lautstärke, Rausch- und Echounterdrückung
    // (sie würden die Messung verfälschen). Wirft einen Fehler mit verständlichem Text.
    async function start() {
        if (stream) return;
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
            throw new Error('Dieser Browser erlaubt hier kein Mikrofon (nur über https, z. B. GitHub Pages).');
        }
        try {
            stream = await navigator.mediaDevices.getUserMedia({
                audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 }
            });
        } catch (err) {
            throw new Error('Kein Zugriff auf das Mikrofon: ' + err.message);
        }
        const ctx = getAudioContext();
        const source = ctx.createMediaStreamSource(stream);
        const highpass = ctx.createBiquadFilter(); // Trittschall/Wind unter 40 Hz ignorieren
        highpass.type = 'highpass';
        highpass.frequency.value = 40;
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 4096;
        source.connect(highpass).connect(analyser);

        const buffer = new Float32Array(analyser.fftSize);
        timer = setInterval(() => {
            analyser.getFloatTimeDomainData(buffer);
            let sum = 0;
            let max = 0;
            for (const x of buffer) {
                sum += x * x;
                max = Math.max(max, Math.abs(x));
            }
            const power = sum / buffer.length;
            if (samples) {
                samples.push(power);
                peak = Math.max(peak, max);
            }
            levelListeners.forEach(cb => cb(powerToDb(power)));
        }, 100);
    }

    // Mittlere Leistung über seconds Sekunden -> { db, peak }
    async function measure(seconds) {
        samples = [];
        peak = 0;
        await new Promise(r => setTimeout(r, seconds * 1000));
        const result = { db: meanPowerDb(samples), peak };
        samples = null;
        return result;
    }

    return {
        start,
        measure,
        isRunning: () => stream !== null,
        onLevel(cb) { levelListeners.push(cb); } // laufend: Pegel in dBFS, alle 100 ms
    };
}
