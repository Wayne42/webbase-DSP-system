// -------------------------------------
// Kalibrierung & Hörtest: alles, was dabei an den DSP gesendet wird. Kein DOM.
// Mehrere Befehle gehören zusammen und laufen nacheinander, nie ineinander (enqueue).
// Vor der ersten Änderung merkt sich der Browser die bisherigen Einstellungen, damit man sie zurückholen kann.
// -------------------------------------

import { FILTER_COUNT, FILTER_TYPE, FITTING, TEST_BANDS } from '../config.js';
import { designFilters } from '../logic/eq-design.js';
import { PREF_KEYS, preferences } from '../state/preferences.js';
import { sleep } from './wait.js';

const RAMP_STEP_DB = 2; // PreGain in Schritten hochfahren, damit die Musik nicht plötzlich laut wird
const RAMP_STEP_MS = 150;
const BYPASS_ALL = { pre: true, eq: true, comp: true, exp: true, limiter: false }; // der Limiter schützt immer
const BYPASS_NONE = { pre: false, eq: false, comp: false, exp: false, limiter: false };

export function createFittingSender({ api, store, actions }) {
    let sending = Promise.resolve();
    function enqueue(job) {
        sending = sending.catch(() => {}).then(job);
        return sending;
    }

    const getBackup = () => preferences.get(PREF_KEYS.fittingBackup, null);
    const clearBackup = () => preferences.set(PREF_KEYS.fittingBackup, null);
    function saveBackup() {
        const { settings } = store.get();
        if (!settings) throw new Error('Die Einstellungen sind noch nicht geladen. Bitte gleich noch einmal versuchen.');
        if (getBackup()) return;
        const { preGain, postGain, filters, compressor, limiter } = settings;
        preferences.set(PREF_KEYS.fittingBackup, { preGain, postGain, filters, compressor, limiter });
    }

    async function setBypass(bypass) {
        await api.setDiagBypass(bypass);
        store.set({ diagBypass: bypass });
    }

    let sentPreGain = null; // zuletzt gesendeter PreGain, null = steht in settings
    store.subscribe(() => { sentPreGain = null; }, ['settings']);
    const currentPreGain = () => sentPreGain ?? (Number(store.get().settings?.preGain) || 0);
    async function rampPreGain(target) {
        let gain = currentPreGain();
        while (target - gain > RAMP_STEP_DB) {
            gain += RAMP_STEP_DB;
            await api.setGain('pre', gain);
            await sleep(RAMP_STEP_MS);
        }
        await api.setGain('pre', target);
        sentPreGain = target;
    }

    return {
        hasBackup: () => !!getBackup(),
        clearBackup,

        // Anpassung vorübergehend umgehen (Vergleich "ohne" / "mit")
        setBypassed: bypassed => enqueue(() => setBypass(bypassed ? BYPASS_ALL : BYPASS_NONE)),

        resetTestSignal: () => enqueue(() => api.resetTestSignal()),

        // Ganz neu beginnen: alles zurücksetzen, damit der Verstärker ohne alte Einstellungen eingestellt wird.
        // Beim Wiederholen einzelner Schritte ist das nicht nötig, die Testtöne umgehen PreGain, EQ und Kompressor.
        start: () => enqueue(async () => {
            saveBackup();
            await actions.resetAll();
            await api.setGain('post', FITTING.postGainDb); // Platz nach oben für PreGain und EQ
        }),

        // Ergebnis einstellen; fitting wie in ui/fitting-result.js: { hearing, eq, dynamics, preGain }
        apply: ({ hearing, eq, dynamics, preGain }) => enqueue(async () => {
            saveBackup();
            const filters = designFilters(TEST_BANDS, eq.map(band => band.boost));
            for (const [i, { freq, gain, q }] of filters.entries()) {
                await api.setFilter(i + 1, { freq, gain, q, type: FILTER_TYPE });
            }
            for (let n = filters.length + 1; n <= FILTER_COUNT; n++) await api.setFilterBypass(n, true);
            await api.setCompressor(dynamics);
            await api.setGain('post', FITTING.postGainDb);
            await setBypass(BYPASS_NONE);
            await rampPreGain(preGain);
            await api.setHearing(hearing.map(band => band.thresholdSpl)); // nur für die Anzeige in der Diagnose
            await actions.loadSettings(); // Anzeige im Equalizer und Stand für die nächste Sicherung
        }),

        // So viel lauter (dB) wäre die Musik nach restore()
        louderAfterRestoreDb() {
            const { preGain, postGain } = getBackup();
            return Math.round(preGain + postGain - currentPreGain() - FITTING.postGainDb);
        },

        // Einstellungen von vor dem Hörtest zurückholen
        restore: () => enqueue(async () => {
            const backup = getBackup();
            for (const [i, { configured, freq, gain, q, bypass }] of backup.filters.slice(0, FILTER_COUNT).entries()) {
                if (configured) await api.setFilter(i + 1, { freq, gain, q, type: FILTER_TYPE });
                if (!configured || bypass === 1) await api.setFilterBypass(i + 1, true);
            }
            await api.setCompressor(backup.compressor);
            await api.setLimiter(backup.limiter);
            await api.setGain('pre', backup.preGain);
            await api.setGain('post', backup.postGain);
            await setBypass(BYPASS_NONE);
            await actions.loadSettings();
            clearBackup();
        })
    };
}
