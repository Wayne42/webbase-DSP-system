// -------------------------------------
// Darstellung: Diagnose-Bypass (EQ, Kompressor, Expander, Limiter vorübergehend umgehen).
// Die Firmware schreibt dafür neutrale Werte in den DSP; nichts davon wird gespeichert.
// -------------------------------------

import { $, runCommand, setStatus } from './dom.js';
import { BYPASS_NAMES } from './mute-and-system.js';

// filterChips(): Sprung-Chips der Filter (aus initFilters)
export function initDiagBypass({ api, store, filterChips }) {
    const buttons = [...document.querySelectorAll('[data-bypass]')];
    const statusId = 'rtaBypassStatus';

    // Sprung-Chips der umgangenen Teile durchstreichen (eigene Klasse, damit der echte Bypass unberührt bleibt)
    function chipsFor(key) {
        if (key === 'eq') return filterChips();
        if (key === 'comp' || key === 'exp') return [$('chipComp')];
        if (key === 'limiter') return [$('chipLimiter')];
        return [];
    }

    function render({ diagBypass }) {
        buttons.forEach(btn => {
            const active = diagBypass[btn.dataset.bypass];
            btn.classList.toggle('active', active);
            btn.setAttribute('aria-pressed', String(active));
        });
        Object.keys(BYPASS_NAMES).forEach(key => chipsFor(key).forEach(chip => chip.classList.remove('is-diag-bypassed')));
        Object.keys(BYPASS_NAMES).forEach(key => {
            // Kompressor-Chip nur durchstreichen, wenn Kompressor UND Expander umgangen sind
            const on = key === 'comp' || key === 'exp' ? diagBypass.comp && diagBypass.exp : diagBypass[key];
            if (on) chipsFor(key).forEach(chip => chip.classList.add('is-diag-bypassed'));
        });
    }

    function send(bypass) {
        store.set({ diagBypass: bypass });
        runCommand(statusId, () => api.setDiagBypass(bypass)); // Antwort "Umgangen: …" erscheint unter den Knöpfen
    }

    buttons.forEach(btn => btn.addEventListener('click', () => {
        const current = store.get().diagBypass;
        send({ ...current, [btn.dataset.bypass]: !current[btn.dataset.bypass] });
    }));
    // Der PreGain hat hier keinen Knopf, ihn umgeht nur der Vergleich im Hörtest
    const all = value => ({ ...Object.fromEntries(Object.keys(BYPASS_NAMES).map(key => [key, value])), pre: false });
    $('bypassAll').addEventListener('click', () => send(all(true)));
    $('bypassNone').addEventListener('click', () => send(all(false)));

    store.subscribe(render, ['diagBypass']);

    // Nach dem Laden der Einstellungen: aktiven Bypass auch unter den Knöpfen nennen
    store.subscribe(({ diagBypass }) => {
        const names = Object.keys(BYPASS_NAMES).filter(key => diagBypass[key]).map(key => BYPASS_NAMES[key]);
        if (names.length) setStatus(statusId, `Umgangen: ${names.join(', ')}`, 'warn');
    }, ['settings']);
}
