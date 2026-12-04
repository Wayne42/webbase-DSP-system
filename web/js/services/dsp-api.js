// -------------------------------------
// Fachliche Befehle an den ESP32 (eine Funktion pro Befehl in firmware/src/Api.cpp).
// Die Darstellung ruft nur diese Funktionen auf und kennt das Bluetooth-Protokoll nicht.
// Jede Funktion liefert ein Promise mit dem Antworttext des ESP32 (bzw. den Einstellungen).
// -------------------------------------

const numberList = (values, digits = 1) => values.map(value => value.toFixed(digits)).join(',');

export function createDspApi(transport) {
    const send = async (path, args) => (await transport.request(path, args)).text || '';

    return {
        // Alle gespeicherten Einstellungen + Diagnose-Bypass + Bandfrequenzen der Diagnose
        async getSettings() {
            return (await transport.request('/settings', {})).json;
        },

        // which = 'pre' | 'post'
        setGain: (which, db) => send(`/${which}Gain`, { [`${which}Gain`]: db }),

        // n = 1 ... FILTER_COUNT
        setFilter: (n, { freq, gain, q, type }) =>
            send(`/filter${n}`, { [`freq${n}`]: freq, [`gain${n}`]: gain, [`q${n}`]: q, [`type${n}`]: type }),
        setFilterBypass: (n, bypassed) => send(`/bypassFilter${n}`, { [`bypass${n}`]: bypassed ? 1 : 0 }),

        setMute: muted => send('/mute', { mute: muted ? 0 : 1 }), // Firmware: 0 = stumm, 1 = Ton an

        setLimiter: ({ enabled, threshold }) => send('/limiter', { enabled: enabled ? 1 : 0, threshold }),

        // bands = [{ expThreshold, threshold, ratio }] (4 Bänder)
        setCompressor({ compEnabled, expEnabled, bands }) {
            const args = { compEnabled: compEnabled ? 1 : 0, expEnabled: expEnabled ? 1 : 0 };
            bands.forEach((band, b) => {
                args[`exp${b + 1}`] = band.expThreshold;
                args[`thr${b + 1}`] = band.threshold;
                args[`ratio${b + 1}`] = band.ratio;
            });
            return send('/compressor', args);
        },

        applyAll: () => send('/applyAll', {}),

        // Klang auf neutral (alles 0 dB bzw. aus, Limiter bleibt an). Die Kalibrierung bleibt erhalten.
        reset: () => send('/reset', {}),

        // bypass = { pre, eq, comp, exp, limiter } (true/false), wird nicht gespeichert
        setDiagBypass: bypass => send('/diagBypass', {
            pre: bypass.pre ? 1 : 0, eq: bypass.eq ? 1 : 0, comp: bypass.comp ? 1 : 0, exp: bypass.exp ? 1 : 0, limiter: bypass.limiter ? 1 : 0
        }),

        // Testton aus dem DSP. type = 'sine' | 'noise' | 'band', level in dBFS (sine: Spitze, sonst ungefähr RMS),
        // channel = 'L' | 'R' | 'LR', freq bei 'sine' und 'band', hold: Musik danach stumm lassen (nächster Ton folgt).
        // Der ESP32 schaltet nach durationMs selbst ab.
        startTestSignal({ type, freq, level, channel = 'LR', durationMs, hold = false }) {
            const args = { type, level, channel, duration: durationMs, hold: hold ? 1 : 0 };
            if (type !== 'noise') args.freq = freq;
            return send('/testSignal', args);
        },
        // Musik stumm, kein Ton
        startSilence: durationMs => send('/testSignal', { type: 'silence', duration: durationMs }),
        // Debug: Testkanäle stumm, Testtöne aus, Testfilter neutral; der ESP32 liest die Werte zur Kontrolle zurück
        resetTestSignal: () => send('/testSignal', { type: 'reset' }),
        stopTestSignal: () => send('/testSignal', { type: 'off' }),

        // calibration: { offset, table } wie in logic/calibration.js; null löscht die Kalibrierung
        setCalibration(calibration) {
            if (!calibration) return send('/calibration', { valid: 0 });
            const { offset, table } = calibration;
            return send('/calibration', {
                valid: 1, offset: Number(offset.toFixed(1)),
                ...(table && {
                    level: table.level.toFixed(1), mic: table.mic.toFixed(1), micOffset: table.micOffset.toFixed(1),
                    bandLevels: numberList(table.bandLevels), bandMics: numberList(table.bandMics),
                    ...(table.bandRaws.length && { bandRaws: numberList(table.bandRaws, 8) })
                })
            });
        },

        // Pegel-Abgleich: { meterL, meterR, out: [L, R], rms: [L, R], held: [L, R] } eines Bands am Ausgang
        async readRawLevels(band) {
            return (await transport.request('/rtaRaw', { band })).json;
        },
        setRtaScale: ({ source, logarithmic, scale, offset }) =>
            send('/rtaScale', { source, log: logarithmic ? 1 : 0, scale: scale.toFixed(4), offset: offset.toFixed(3) }),

        // Hörschwelle je Band in dB SPL (für die Diagnose)
        setHearing: thresholds => send('/hearing', { thresholds: numberList(thresholds) })
    };
}
