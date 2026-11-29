// -------------------------------------
// Darstellung: Mute-Schalter und Einstellungs-Karte oben ("Alle an DSP senden", Hinweise)
// -------------------------------------

import { $, runCommand, setStatus } from './dom.js';

const BYPASS_NAMES = { eq: 'EQ', comp: 'Kompressor', exp: 'Expander', limiter: 'Limiter' };

export function initMute({ api, store }) {
    const checkbox = $('muteCheckbox'); // angehakt = stumm
    checkbox.addEventListener('change', () => {
        store.set({ muted: checkbox.checked }); // die Diagnose berücksichtigt das
        runCommand('outputMute', () => api.setMute(checkbox.checked));
    });
    store.subscribe(({ muted }) => { checkbox.checked = muted; }, ['muted']);
}

export function initSystem({ api, store }) {
    $('applyAll').addEventListener('click', () => runCommand('outputSystem', () => api.applyAll()));

    // Hinweis oben: Ladefehler, Laden läuft oder vergessener Diagnose-Bypass
    function render({ loading, loadError, diagBypass }) {
        if (loading) {
            setStatus('outputSystem', 'Lade Einstellungen vom ESP32 …', 'info');
        } else if (loadError) {
            setStatus('outputSystem', 'Einstellungen konnten nicht vom ESP32 geladen werden: ' + loadError, 'error');
        } else {
            const names = Object.keys(BYPASS_NAMES).filter(key => diagBypass[key]).map(key => BYPASS_NAMES[key]);
            setStatus('outputSystem', names.length
                ? `Zur Diagnose umgangen: ${names.join(', ')} – nicht gespeichert, nach Neustart wieder aktiv.`
                : '', 'warn');
        }
    }
    store.subscribe(render, ['loading', 'loadError', 'diagBypass']);
}

export { BYPASS_NAMES };
