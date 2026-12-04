// -------------------------------------
// Diagramm der Diagnose: Pegel pro Band vorher (helle Linie) und nachher (dunkle Linie) in dB oder als Rohwert,
// darunter je Band die Änderung in dB.
// Aussehen: Farben in main.css (#sectionRta: --rta-pre, --rta-post), Größen hier.
// -------------------------------------

import { RTA_BAND_COUNT } from '../../config.js';
import { svgEl } from '../dom.js';
import { formatDe, formatFreqShort } from '../../logic/numbers.js';

const SIZE = { width: 640, height: 360 };
const PAD = { left: 48, right: 12, top: 14, bottom: 62 };
const DOT_RADIUS = 5;

// onHover(bandIndex, event) beim Überfahren oder Antippen eines Bands, onLeave() beim Verlassen
export function createRtaChart({ container, onHover, onLeave }) {
    const plotH = SIZE.height - PAD.top - PAD.bottom;
    const bandW = (SIZE.width - PAD.left - PAD.right) / RTA_BAND_COUNT;
    const center = i => PAD.left + (i + 0.5) * bandW;
    const bands = Array.from({ length: RTA_BAND_COUNT }, (_, i) => i);
    let range = null;
    const y = v => PAD.top + (range.max - Math.max(range.min, Math.min(range.max, v))) / (range.max - range.min) * plotH;

    const svg = svgEl('svg', {
        viewBox: `0 0 ${SIZE.width} ${SIZE.height}`, role: 'img', 'aria-label': 'Pegel pro Band vorher und nachher'
    });
    const columns = bands.map(i => svgEl('rect', { class: 'rta-column', x: PAD.left + i * bandW + 2, y: PAD.top, width: bandW - 4, height: plotH, rx: 6 }, svg));
    const grid = svgEl('g', {}, svg);
    const labels = bands.map(i => svgEl('text', { class: 'rta-band-label', x: center(i), y: SIZE.height - 36, 'text-anchor': 'middle' }, svg));
    const changes = bands.map(i => svgEl('text', { class: 'rta-change', x: center(i), y: SIZE.height - 8, 'text-anchor': 'middle' }, svg));

    const createSeries = name => ({
        line: svgEl('path', { class: `rta-line rta-line-${name}` }, svg),
        dots: bands.map(i => svgEl('circle', { class: `rta-${name}`, cx: center(i), r: DOT_RADIUS, visibility: 'hidden' }, svg))
    });
    const series = { pre: createSeries('pre'), post: createSeries('post') };

    const markLines = bands.map(i => svgEl('line', { class: 'rta-mark', x1: PAD.left + i * bandW + 4, x2: PAD.left + (i + 1) * bandW - 4, visibility: 'hidden' }, svg));

    bands.forEach(i => {
        const hit = svgEl('rect', { class: 'hit', x: PAD.left + i * bandW, y: 0, width: bandW, height: SIZE.height }, svg);
        ['pointerenter', 'pointermove', 'pointerdown'].forEach(type => hit.addEventListener(type, event => onHover(i, event)));
        hit.addEventListener('pointerleave', onLeave);
    });
    container.appendChild(svg);

    function drawGrid() {
        grid.replaceChildren();
        const { min, max, step } = range;
        const digits = Math.max(0, -Math.floor(Math.log10(step) + 1e-9)); // glatte Schritte brauchen nicht mehr Stellen
        const label = v => (digits > 4 ? v.toExponential(1).replace('.', ',').replace(/-/g, '−') : formatDe(v, digits));
        const count = Math.round((max - min) / step);
        for (let i = 0; i <= count; i++) {
            const v = i === 0 ? min : min + i * step;
            svgEl('line', { class: i === 0 ? 'axis' : 'grid', x1: PAD.left, x2: SIZE.width - PAD.right, y1: y(v), y2: y(v) }, grid);
            svgEl('text', { x: PAD.left - 8, y: y(v) + 4, 'text-anchor': 'end' }, grid).textContent = label(Math.abs(v) < step / 1000 ? 0 : v);
        }
    }

    function drawSeries({ line, dots }, values) {
        let path = '';
        values.forEach((value, i) => {
            dots[i].setAttribute('visibility', value === null ? 'hidden' : 'visible');
            if (value === null) return; // Lücke in der Linie
            dots[i].setAttribute('cy', y(value).toFixed(1));
            path += `${i > 0 && values[i - 1] !== null ? 'L' : 'M'}${center(i).toFixed(1)},${y(value).toFixed(1)}`;
        });
        line.setAttribute('d', path);
    }

    function formatChange(diff) {
        if (diff === null) return '–';
        return `${diff >= 0.05 ? '+' : ''}${Math.abs(diff) < 0.05 ? '0' : formatDe(diff)}`;
    }

    return {
        // Achsenbeschriftung an die Bandfrequenzen anpassen
        setFrequencies(freqs) {
            freqs.forEach((f, i) => { labels[i].textContent = formatFreqShort(f); });
        },

        // rows: [{ pre, post, diff }] je Band; newRange: { min, max, step } der y-Achse; marks: Grenze je Band oder null
        update(rows, newRange, marks = null) {
            if (newRange !== range) {
                range = newRange;
                drawGrid();
            }
            drawSeries(series.pre, rows.map(row => row.pre));
            drawSeries(series.post, rows.map(row => row.post));
            markLines.forEach((line, i) => {
                const value = marks ? marks[i] : null;
                line.setAttribute('visibility', value === null ? 'hidden' : 'visible');
                if (value === null) return;
                line.setAttribute('y1', y(value));
                line.setAttribute('y2', y(value));
            });
            // Änderungen nur, wenn es vorher UND nachher gibt (beim Grundrauschen gibt es nur den Eingang)
            const compare = rows.some(row => row.diff !== null);
            changes.forEach(change => change.setAttribute('visibility', compare ? 'visible' : 'hidden'));
            rows.forEach((row, i) => { changes[i].textContent = formatChange(row.diff); });
        },

        // Spalte eines Bands hervorheben (null = keine)
        highlight(bandIndex) {
            columns.forEach((column, i) => column.classList.toggle('active', i === bandIndex));
        }
    };
}
