// -------------------------------------
// Darstellung: Diagnose-Karte: ein Diagramm mit dem Pegel pro Band vorher (Eingang) und nachher (Ausgang),
// Kanal L/R, Anzeige anhalten, Bandfrequenzen
// -------------------------------------

import { $, setStatus } from './dom.js';
import { checkFrequencies } from '../logic/rta.js';
import { PREF_KEYS, preferences } from '../state/preferences.js';
import { createLiveLevels } from './charts/live-levels.js';

export function initDiagnosis({ store }) {
    const card = $('sectionRta');
    const statusId = 'rtaStatus';

    let channel = preferences.get(PREF_KEYS.rtaChannel, 'L') === 'R' ? 'R' : 'L';
    let frozen = false;
    const chart = createLiveLevels({ container: $('rtaChart'), tooltip: $('rtaTooltip'), card, title: () => `Kanal ${channel}` });

    // --- Zeichnen aus dem Zustand (einmal je Messung, weil geglättet wird) ---
    function render() {
        const { liveMeter, meter, muted } = store.get();
        if (!liveMeter || !meter || !meter.Rta) {
            chart.clear();
            setStatus(statusId, liveMeter ? 'Warte auf Daten vom ESP32 …' : 'Live-Messwerte sind aus – oben bei „Ausgangspegel“ einschalten.', 'info');
            return;
        }
        const rows = chart.update(meter.Rta[`pre${channel}`] || [], meter.Rta[`post${channel}`] || [], muted);
        if (muted) setStatus(statusId, 'Der Ausgang ist stumm geschaltet, deshalb fehlt „nachher“.', 'info');
        else if (rows.every(row => row.pre === null)) setStatus(statusId, 'Kein Eingangssignal. Die Linien erscheinen, sobald Musik läuft.', 'info');
        else setStatus(statusId, '', 'info');
    }
    store.subscribe(() => { if (!frozen) render(); }, ['meter', 'liveMeter', 'muted']);

    // Bandfrequenzen aus dem DSP (zeigt auch, ob das Lesen per SPI klappt)
    store.subscribe(({ rtaFreqs }) => {
        const check = checkFrequencies(rtaFreqs);
        if (check.readable) chart.setFrequencies(check.freqs);
        let problem = '';
        if (!check.readable) problem = 'Die Bandfrequenzen konnten nicht aus dem DSP gelesen werden. Passt die Firmware zum Programm im DSP?';
        else if (check.mismatch) problem = 'Achtung: Die 4 Diagnose-Blöcke im DSP haben unterschiedliche Frequenzen.';
        setStatus('rtaFreqInfo', problem, 'warn');
    }, ['rtaFreqs']);

    // --- Bedienelemente ---
    const channelButtons = [...card.querySelectorAll('[data-channel]')];
    function setChannel(value) {
        channel = value;
        preferences.set(PREF_KEYS.rtaChannel, value);
        channelButtons.forEach(btn => {
            const active = btn.dataset.channel === value;
            btn.classList.toggle('active', active);
            btn.setAttribute('aria-pressed', String(active));
        });
        chart.restart();
        render();
    }
    channelButtons.forEach(btn => btn.addEventListener('click', () => setChannel(btn.dataset.channel)));

    const freezeButton = $('rtaFreeze');
    freezeButton.addEventListener('click', () => {
        frozen = !frozen;
        freezeButton.setAttribute('aria-pressed', String(frozen));
        freezeButton.textContent = frozen ? 'Anzeige fortsetzen' : 'Anzeige anhalten';
        card.classList.toggle('is-frozen', frozen);
        if (!frozen) render();
    });

    setChannel(channel);
}
