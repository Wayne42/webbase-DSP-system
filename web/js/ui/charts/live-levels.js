// -------------------------------------
// Live-Diagramm mit den Bandpegeln aus dem DSP: glättet die Messwerte und passt die Achse an.
// Zeichnet mit charts/rta-chart.js; benutzt in der Diagnose und in "Kalibrierung & Hörtest".
// -------------------------------------

import { RTA_BAND_COUNT, RTA_DEFAULT_FREQUENCIES } from '../../config.js';
import { placeTooltip } from '../dom.js';
import { computeRows, createAutoRange } from '../../logic/rta.js';
import { formatDbChange, formatDe, formatFreq } from '../../logic/numbers.js';
import { createRtaChart } from './rta-chart.js';

const formatLevel = v => (v === null ? 'kein Signal' : `${formatDe(v)} dBFS`);

// tooltip/card: Element für den Hover-Text und seine Karte; title(): Zusatz im Hover-Text, z. B. "Kanal L"
export function createLiveLevels({ container, tooltip, card, title = () => '' }) {
    let freqs = RTA_DEFAULT_FREQUENCIES;
    let rows = null; // zuletzt gezeichnete Werte
    let marks = null;
    let hoverBand = null;
    let autoRange = createAutoRange();
    const chart = createRtaChart({ container, onHover: showTooltip, onLeave: hideTooltip });

    function showTooltip(band, event) {
        hoverBand = band;
        chart.highlight(band);
        const row = rows[band];
        tooltip.innerHTML = `<strong>${[formatFreq(freqs[band]), title()].filter(Boolean).join(' · ')}</strong>` +
            `<span class="rta-dot rta-dot-pre"></span>vorher: ${formatLevel(row.pre)}<br>` +
            `<span class="rta-dot rta-dot-post"></span>nachher: ${formatLevel(row.post)}<br>` +
            `Änderung: ${row.diff === null ? '–' : formatDbChange(row.diff)}` +
            (marks && marks[band] !== null ? `<br>Grenze: ${formatLevel(marks[band])}` : '');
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
        chart.update(rows, autoRange(rows, marks), marks);
        if (hoverBand !== null) showTooltip(hoverBand, null); // Inhalt aktualisieren
    }
    const emptyRows = () => Array.from({ length: RTA_BAND_COUNT }, () => ({ pre: null, post: null, diff: null }));

    chart.setFrequencies(freqs);
    draw(emptyRows());

    return {
        setFrequencies(newFreqs) {
            freqs = newFreqs;
            chart.setFrequencies(freqs);
        },

        // Neue Messwerte je Band in dBFS (geglättet gezeichnet); muted: "nachher" ausblenden. Liefert die Zeilen.
        update(pre, post, muted = false) {
            draw(computeRows(pre, post, rows, muted));
            return rows;
        },

        // Waagerechte Grenzen je Band in dBFS, z. B. Expander-Schwellen (null = keine)
        setMarks(newMarks) {
            marks = newMarks;
            draw(rows);
        },

        clear() { draw(emptyRows()); },

        // Andere Quelle (z. B. anderer Kanal): nicht mit den alten Werten glätten
        restart() {
            rows = emptyRows();
            autoRange = createAutoRange();
        }
    };
}
