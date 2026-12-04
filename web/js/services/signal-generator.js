// -------------------------------------
// Testsignale mit Web Audio auf DIESEM Gerät abspielen, beliebig viele gleichzeitig. Kein DOM, kein Bluetooth.
// Gedacht für das Gerät, dessen Ton in den Eingang des ADAU geht (die Töne des Hörtests macht dagegen der DSP selbst).
// -------------------------------------

import { GENERATOR } from '../config.js';
import { dbToLinear } from '../logic/levels.js';
import { bandNoiseRms, SIGNAL_TYPES } from '../logic/signals.js';

export function createSignalGenerator() {
    let ctx = null;
    let outputs = null;       // { left, right }: Lautstärke je Kanal
    let channel = 'LR';
    const noiseBuffers = {};  // 'white' / 'pink' -> AudioBuffer mit RMS 1
    const playing = new Map(); // id -> { type, source, filters, gain }

    // Erst beim ersten Klick, sonst blockiert der Browser die Wiedergabe
    function open() {
        if (!ctx) {
            ctx = new (window.AudioContext || window.webkitAudioContext)();
            const merger = ctx.createChannelMerger(2);
            outputs = { left: ctx.createGain(), right: ctx.createGain() };
            outputs.left.connect(merger, 0, 0);
            outputs.right.connect(merger, 0, 1);
            merger.connect(ctx.destination);
            applyChannel(true);
        }
        ctx.resume();
    }

    function ramp(param, value, immediately = false) {
        if (immediately) param.value = value;
        else param.setTargetAtTime(value, ctx.currentTime, GENERATOR.fadeSeconds / 3); // weich, sonst knackt es
    }
    function applyChannel(immediately = false) {
        if (!ctx) return;
        ramp(outputs.left.gain, channel === 'R' ? 0 : 1, immediately);
        ramp(outputs.right.gain, channel === 'L' ? 0 : 1, immediately);
    }

    function getNoise(kind) {
        if (noiseBuffers[kind]) return noiseBuffers[kind];
        const length = ctx.sampleRate * GENERATOR.noiseSeconds;
        const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
        const data = buffer.getChannelData(0);
        // Rosa: Filter nach Paul Kellet (3 dB weniger pro Oktave), wie "Pinking" im DSP
        let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0, power = 0;
        for (let i = 0; i < length; i++) {
            const white = Math.random() * 2 - 1;
            let value = white;
            if (kind === 'pink') {
                b0 = 0.99886 * b0 + white * 0.0555179;
                b1 = 0.99332 * b1 + white * 0.0750759;
                b2 = 0.96900 * b2 + white * 0.1538520;
                b3 = 0.86650 * b3 + white * 0.3104856;
                b4 = 0.55000 * b4 + white * 0.5329522;
                b5 = -0.7616 * b5 - white * 0.0168980;
                value = b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362;
                b6 = white * 0.115926;
            }
            data[i] = value;
            power += value * value;
        }
        const scale = 1 / Math.sqrt(power / length);
        for (let i = 0; i < length; i++) data[i] *= scale;
        noiseBuffers[kind] = buffer;
        return buffer;
    }

    // Verstärkung, mit der das Signal den gewünschten RMS-Pegel hat
    function gainFor({ type, freq, level }) {
        const linear = dbToLinear(level);
        if (type === 'sine') return linear * Math.SQRT2;
        if (type === 'band') return linear / bandNoiseRms(freq, GENERATOR.bandQ, ctx.sampleRate);
        return linear;
    }

    function start(id, signal) {
        const gain = ctx.createGain();
        gain.gain.value = 0;
        let source;
        let filters = [];
        if (signal.type === 'sine') {
            source = ctx.createOscillator();
            source.frequency.value = signal.freq;
            source.start();
        } else {
            source = ctx.createBufferSource();
            source.buffer = getNoise(signal.type === 'pink' ? 'pink' : 'white');
            source.loop = true;
            source.start(0, Math.random() * GENERATOR.noiseSeconds); // mehrere Rauschsignale nicht im Gleichlauf
        }
        if (signal.type === 'band') {
            filters = [0, 1].map(() => {
                const filter = ctx.createBiquadFilter();
                filter.type = 'bandpass';
                filter.frequency.value = signal.freq;
                filter.Q.value = GENERATOR.bandQ;
                return filter;
            });
        }
        [source, ...filters, gain].reduce((from, to) => from.connect(to));
        gain.connect(outputs.left);
        gain.connect(outputs.right);
        ramp(gain.gain, gainFor(signal));
        playing.set(id, { type: signal.type, source, filters, gain });
    }

    function stop(id) {
        const node = playing.get(id);
        if (!node) return;
        playing.delete(id);
        ramp(node.gain.gain, 0);
        node.source.stop(ctx.currentTime + GENERATOR.fadeSeconds * 3);
        node.source.onended = () => node.gain.disconnect();
    }

    return {
        // Signal { type, freq, level } starten oder, wenn es schon läuft, weich umstellen
        play(id, signal) {
            open();
            const node = playing.get(id);
            if (node && node.type === signal.type) {
                if (SIGNAL_TYPES[signal.type].hasFreq) {
                    [...node.filters, ...(signal.type === 'sine' ? [node.source] : [])].forEach(target => ramp(target.frequency, signal.freq));
                }
                ramp(node.gain.gain, gainFor(signal));
                return;
            }
            stop(id);
            start(id, signal);
        },
        stop,
        stopAll() { [...playing.keys()].forEach(stop); },

        // 'L' | 'R' | 'LR'
        setChannel(value) {
            channel = value;
            applyChannel();
        }
    };
}
