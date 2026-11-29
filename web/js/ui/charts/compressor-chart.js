// -------------------------------------
// Diagramm: Kennlinien des Kompressors (Ausgang über Eingang, eine Linie pro Band)
// Aussehen: Farben/Linien in main.css (.comp-line-N, .comp-ref, .comp-cross), Größe hier.
// -------------------------------------

import { COMP_BANDS } from '../../config.js';
import { svgEl, placeTooltip } from '../dom.js';
import { curvePoints, gainDb } from '../../logic/compressor.js';
import { formatCompact } from '../../logic/numbers.js';

const SIZE = { width: 640, height: 300 };
const PAD = { left: 44, right: 12, top: 10, bottom: 32 };
const RANGE = { min: -100, max: 0, step: 20 }; // Achsen in dBFS

// container: Element für das SVG; legend: Element für die Legende; tooltip/card: für den Hover-Text
export function createCompressorChart({ container, legend, tooltip, card }) {
    const plotW = SIZE.width - PAD.left - PAD.right;
    const plotH = SIZE.height - PAD.top - PAD.bottom;
    const xPos = v => PAD.left + (v - RANGE.min) / (RANGE.max - RANGE.min) * plotW;
    const yPos = v => PAD.top + (RANGE.max - Math.max(RANGE.min, Math.min(RANGE.max, v))) / (RANGE.max - RANGE.min) * plotH;

    const svg = svgEl('svg', {
        viewBox: `0 0 ${SIZE.width} ${SIZE.height}`, role: 'img',
        'aria-label': 'Kennlinien: Ausgangspegel über Eingangspegel je Band'
    });
    for (let v = RANGE.min; v <= RANGE.max; v += RANGE.step) {
        svgEl('line', { class: 'grid', x1: PAD.left, x2: SIZE.width - PAD.right, y1: yPos(v), y2: yPos(v) }, svg);
        svgEl('line', { class: 'grid', x1: xPos(v), x2: xPos(v), y1: PAD.top, y2: PAD.top + plotH }, svg);
        svgEl('text', { x: PAD.left - 6, y: yPos(v) + 4, 'text-anchor': 'end' }, svg).textContent = v;
        svgEl('text', { x: xPos(v), y: SIZE.height - 14, 'text-anchor': 'middle' }, svg).textContent = v;
    }
    svgEl('text', { x: PAD.left + plotW / 2, y: SIZE.height - 1, 'text-anchor': 'middle' }, svg).textContent = 'Eingang (dBFS)';
    svgEl('line', { class: 'comp-ref', x1: xPos(RANGE.min), y1: yPos(RANGE.min), x2: xPos(RANGE.max), y2: yPos(RANGE.max) }, svg);
    const lines = COMP_BANDS.map((_, b) => svgEl('polyline', { class: `comp-line comp-line-${b + 1}`, points: '' }, svg));
    const crosshair = svgEl('line', { class: 'comp-cross', x1: 0, x2: 0, y1: PAD.top, y2: PAD.top + plotH, visibility: 'hidden' }, svg);
    const hit = svgEl('rect', { class: 'hit', x: PAD.left, y: PAD.top, width: plotW, height: plotH }, svg);
    container.appendChild(svg);

    COMP_BANDS.forEach((band, b) => {
        const item = document.createElement('span');
        item.innerHTML = `<i class="comp-swatch comp-swatch-${b + 1}"></i>${band.name} (${band.range})`;
        legend.appendChild(item);
    });

    let current = null; // { bands, compOn, expOn }

    // bands = null zeichnet nichts (ungültige Eingaben)
    function draw(bands, compOn, expOn) {
        current = bands ? { bands, compOn, expOn } : null;
        lines.forEach((line, b) => {
            const points = bands ? curvePoints(bands[b], RANGE, compOn, expOn) : [];
            line.setAttribute('points', points.map(p => `${xPos(p.x).toFixed(1)},${yPos(p.y).toFixed(1)}`).join(' '));
        });
    }

    hit.addEventListener('pointermove', event => {
        if (!current) return;
        const rect = svg.getBoundingClientRect();
        const svgX = (event.clientX - rect.left) * (SIZE.width / rect.width);
        const x = Math.max(RANGE.min, Math.min(RANGE.max, Math.round(RANGE.min + (svgX - PAD.left) / plotW * (RANGE.max - RANGE.min))));
        crosshair.setAttribute('x1', xPos(x));
        crosshair.setAttribute('x2', xPos(x));
        crosshair.setAttribute('visibility', 'visible');

        const rows = current.bands.map((band, b) => {
            const gain = gainDb(band, x, current.compOn, current.expOn);
            return `<span class="comp-swatch comp-swatch-${b + 1}"></span>${COMP_BANDS[b].name}: ` +
                `${formatCompact(x + gain)} dBFS (${gain < 0 ? '−' + formatCompact(-gain) : '±0'} dB)`;
        });
        tooltip.innerHTML = `<strong>Eingang ${formatCompact(x)} dBFS</strong>${rows.join('<br>')}`;
        tooltip.hidden = false;
        placeTooltip(tooltip, card, event);
    });
    hit.addEventListener('pointerleave', () => {
        tooltip.hidden = true;
        crosshair.setAttribute('visibility', 'hidden');
    });

    return { draw };
}
