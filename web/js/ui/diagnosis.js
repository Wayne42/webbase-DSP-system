// -------------------------------------
// Darstellung: Diagnose-Karte: ein Diagramm mit dem Pegel pro Band vorher (Eingang) und nachher (Ausgang),
// Kanal L/R, Anzeige anhalten, Bandfrequenzen
// -------------------------------------

import { RTA_BAND_COUNT, RTA_DEFAULT_FREQUENCIES } from '../config.js';
import { $, placeTooltip, setStatus } from './dom.js';
import { checkFrequencies, computeRows, createAutoRange } from '../logic/rta.js';
import { formatDbChange, formatDe, formatFreq } from '../logic/numbers.js';
import { PREF_KEYS, preferences } from '../state/preferences.js';
import { createRtaChart } from './charts/rta-chart.js';

const formatLevel = v => (v === null ? 'kein Signal' : `${formatDe(v)} dBFS`);

export function initDiagnosis({ store }) {
    const card = $('sectionRta');
    const tooltip = $('rtaTooltip');
    const statusId = 'rtaStatus';

    let channel = preferences.get(PREF_KEYS.rtaChannel, 'L') === 'R' ? 'R' : 'L';
    let frozen = false;
    let freqs = RTA_DEFAULT_FREQUENCIES;
    let rows = null;          // zuletzt gezeichnete Werte
    let hoverBand = null;
    let autoRange = createAutoRange();

    const chart = createRtaChart({ container: $('rtaChart'), onHover: showTooltip, onLeave: hideTooltip });

    // --- Tooltip ---
    function showTooltip(band, event) {
        hoverBand = band;
        chart.highlight(band);
        const row = rows[band];
        tooltip.innerHTML = `<strong>${formatFreq(freqs[band])} · Kanal ${channel}</strong>` +
            `<span class="rta-dot rta-dot-pre"></span>vorher: ${formatLevel(row.pre)}<br>` +
            `<span class="rta-dot rta-dot-post"></span>nachher: ${formatLevel(row.post)}<br>` +
            `Änderung: ${row.diff === null ? '–' : formatDbChange(row.diff)}`;
        tooltip.hidden = false;
        if (event) placeTooltip(tooltip, card, event);
    }
    function hideTooltip() {
        hoverBand = null;
        tooltip.hidden = true;
        chart.highlight(null);
    }

    function draw(newRows) {
        rows = newRows;
        chart.update(rows, autoRange(rows));
        if (hoverBand !== null) showTooltip(hoverBand, null); // Inhalt aktualisieren
    }
    function clear() {
        draw(Array.from({ length: RTA_BAND_COUNT }, () => ({ pre: null, post: null, diff: null })));
    }

    // --- Zeichnen aus dem Zustand (einmal je Messung, weil geglättet wird) ---
    function render() {
        const { liveMeter, meter, muted } = store.get();
        if (!liveMeter || !meter || !meter.Rta) {
            clear();
            setStatus(statusId, liveMeter ? 'Warte auf Daten vom ESP32 …' : 'Live-Messwerte sind aus – oben bei „Ausgangspegel“ einschalten.', 'info');
            return;
        }
        draw(computeRows(meter.Rta[`pre${channel}`] || [], meter.Rta[`post${channel}`] || [], rows, muted));
        if (muted) setStatus(statusId, 'Der Ausgang ist stumm geschaltet, deshalb fehlt „nachher“.', 'info');
        else if (rows.every(row => row.pre === null)) setStatus(statusId, 'Kein Eingangssignal. Die Linien erscheinen, sobald Musik läuft.', 'info');
        else setStatus(statusId, '', 'info');
    }
    store.subscribe(() => { if (!frozen) render(); }, ['meter', 'liveMeter', 'muted']);

    // Bandfrequenzen aus dem DSP (zeigt auch, ob das Lesen per SPI klappt)
    chart.setFrequencies(freqs);
    store.subscribe(({ rtaFreqs }) => {
        const check = checkFrequencies(rtaFreqs);
        if (check.readable) {
            freqs = check.freqs;
            chart.setFrequencies(freqs);
        }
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
        rows = null; // andere Werte: nicht mit dem alten Kanal glätten
        autoRange = createAutoRange();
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
