// -------------------------------------
// Live-Diagramm mit den Bandpegeln aus dem DSP: Rohwerte unverändert, dB-Werte geglättet; die Achse passt sich an.
// Zeichnet mit charts/rta-chart.js; benutzt in der Diagnose und in "Kalibrierung & Hörtest".
// -------------------------------------

import { RTA_BAND_COUNT, RTA_DEFAULT_FREQUENCIES } from '../../config.js';
import { placeTooltip } from '../dom.js';
import { computeRows, createAutoRange, rawRows } from '../../logic/rta.js';
import { formatDbChange, formatDe, formatFreq, formatRaw } from '../../logic/numbers.js';
import { createRtaChart } from './rta-chart.js';

// tooltip/card: Element für den Hover-Text und seine Karte; title(): Zusatz im Hover-Text, z. B. "Kanal L"; raw: mit Rohwerten beginnen
export function createLiveLevels({ container, tooltip, card, title = () => '', raw = false }) {
    let freqs = RTA_DEFAULT_FREQUENCIES;
    let rows = null; // zuletzt gezeichnete Werte
    let marks = null;
    let scale = null; // Versatz je Band von dBFS in dB am Hörplatz, null = dBFS
    let hoverBand = null;
    let autoRange = createAutoRange(raw);
    const chart = createRtaChart({ container, onHover: showTooltip, onLeave: hideTooltip });

    const convert = (value, band) => (value === null || !scale ? value : value + scale[band]);
    const formatLevel = value => (value === null ? 'kein Signal' : raw ? formatRaw(value) : `${formatDe(value)} ${scale ? 'dB' : 'dBFS'}`);

    function showTooltip(band, event) {
        hoverBand = band;
        chart.highlight(band);
        const row = rows[band];
        tooltip.innerHTML = `<strong>${[formatFreq(freqs[band]), title()].filter(Boolean).join(' · ')}</strong>` +
            `<span class="rta-dot rta-dot-pre"></span>vorher: ${formatLevel(convert(row.pre, band))}<br>` +
            `<span class="rta-dot rta-dot-post"></span>nachher: ${formatLevel(convert(row.post, band))}<br>` +
            (raw ? '' : `Änderung: ${row.diff === null ? '–' : formatDbChange(row.diff)}<br>`) +
            (marks && marks[band] !== null ? `${scale ? 'Hörschwelle' : 'Grenze'}: ${formatLevel(marks[band])}` : '');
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
        const shown = rows.map(({ pre, post, diff }, band) => ({ pre: convert(pre, band), post: convert(post, band), diff }));
        chart.update(shown, autoRange(shown, marks), marks);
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

        // Neue Messwerte je Band, Rohwerte oder dBFS (dann geglättet gezeichnet); muted: "nachher" ausblenden. Liefert die Zeilen.
        update(pre, post, muted = false) {
            draw(raw ? rawRows(pre, post) : computeRows(pre, post, rows, muted));
            return rows;
        },

        // Waagerechte Grenzen je Band in der Einheit des Diagramms, z. B. Expander-Schwellen (null = keine)
        setMarks(newMarks) {
            marks = newMarks;
            draw(rows);
        },

        // Anzeige als Rohwert (newRaw), in dB am Hörplatz (Versatz je Band) oder in dBFS (null); newMarks: Grenzen in dieser Einheit
        setScale(newScale, newMarks = null, newRaw = false) {
            raw = newRaw;
            scale = newScale;
            marks = newMarks;
            this.restart();
            draw(rows);
        },

        clear() { draw(emptyRows()); },

        // Andere Quelle (z. B. anderer Kanal): nicht mit den alten Werten glätten
        restart() {
            rows = emptyRows();
            autoRange = createAutoRange(raw);
        }
    };
}
