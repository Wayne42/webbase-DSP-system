// -------------------------------------
// Darstellung: Mute-Schalter und Einstellungs-Karte oben ("Alle an DSP senden", "Zurücksetzen", Hinweise)
// -------------------------------------

import { $, runCommand, setStatus } from './dom.js';

const BYPASS_NAMES = { pre: 'PreGain', eq: 'EQ', comp: 'Kompressor', exp: 'Expander', limiter: 'Limiter' };

export function initMute({ api, store }) {
    const checkbox = $('muteCheckbox'); // angehakt = stumm
    checkbox.addEventListener('change', () => {
        store.set({ muted: checkbox.checked }); // die Diagnose berücksichtigt das
        runCommand('outputMute', () => api.setMute(checkbox.checked));
    });
    store.subscribe(({ muted }) => { checkbox.checked = muted; }, ['muted']);
}

export function initSystem({ api, store, actions }) {
    $('applyAll').addEventListener('click', () => runCommand('outputSystem', () => api.applyAll()));

    $('resetAll').addEventListener('click', () => {
        const { settings } = store.get();
        // Waren PreGain und PostGain zusammen negativ, wird es durch das Zurücksetzen lauter
        const louder = settings ? Math.round(-(settings.preGain + settings.postGain)) : 0;
        const warning = louder > 0 ? `\n\nAchtung: Es wird dadurch etwa ${louder} dB lauter. Bitte vorher den Verstärker leiser stellen.` : '';
        if (!confirm('Alle Klang-Einstellungen zurücksetzen? Gains gehen auf 0 dB, alle Filter, Kompressor und Expander werden ' +
            `ausgeschaltet. Der Limiter bleibt zum Schutz an.${warning}`)) return;
        runCommand('outputSystem', () => actions.resetAll());
    });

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
