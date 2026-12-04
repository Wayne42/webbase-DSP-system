// -------------------------------------
// Diagramm: Anhebung des EQ je Band (Ergebnis des Hörtests)
// Aussehen: Farben in main.css (.boost-chart), Größen hier.
// -------------------------------------

import { FITTING, TEST_BANDS } from '../../config.js';
import { placeTooltip, svgEl } from '../dom.js';
import { formatCompact, formatFreq, formatFreqShort } from '../../logic/numbers.js';

const SIZE = { width: 640, height: 260 };
const PAD = { left: 48, right: 8, top: 30, bottom: 34 };
const STEP = 5; // dB zwischen den Linien
const BAR_WIDTH = 24;

// tooltipText(index): HTML-Text zum Band
export function createBoostChart({ container, tooltip, card, tooltipText }) {
    const plotH = SIZE.height - PAD.top - PAD.bottom;
    const bandW = (SIZE.width - PAD.left - PAD.right) / TEST_BANDS.length;
    const y = v => PAD.top + (1 - v / FITTING.maxBoostDb) * plotH;
    const center = i => PAD.left + (i + 0.5) * bandW;

    const svg = svgEl('svg', { viewBox: `0 0 ${SIZE.width} ${SIZE.height}`, role: 'group', 'aria-label': 'Anhebung je Frequenzbereich in dB' });
    for (let v = 0; v <= FITTING.maxBoostDb; v += STEP) {
        svgEl('line', { class: v === 0 ? 'axis' : 'grid', x1: PAD.left, x2: SIZE.width - PAD.right, y1: y(v), y2: y(v) }, svg);
        svgEl('text', { x: PAD.left - 8, y: y(v) + 4, 'text-anchor': 'end' }, svg).textContent = v === 0 ? '0' : `+${v}`;
    }
    const bars = TEST_BANDS.map(({ freq }, i) => {
        svgEl('text', { x: center(i), y: SIZE.height - 8, 'text-anchor': 'middle' }, svg).textContent = formatFreqShort(freq);
        const bar = svgEl('path', { class: 'boost-bar' }, svg);
        const label = svgEl('text', { class: 'boost-value', x: center(i), 'text-anchor': 'middle' }, svg);
        const hit = svgEl('rect', {
            class: 'boost-hit', x: PAD.left + i * bandW, y: 0, width: bandW, height: SIZE.height, tabindex: 0, role: 'img'
        }, svg);
        const show = event => {
            tooltip.innerHTML = tooltipText(i);
            tooltip.hidden = false;
            const rect = hit.getBoundingClientRect();
            placeTooltip(tooltip, card, event.type === 'focus' ? { clientX: rect.left, clientY: rect.top } : event);
        };
        const hide = () => { tooltip.hidden = true; };
        ['pointerenter', 'pointermove', 'focus'].forEach(type => hit.addEventListener(type, show));
        ['pointerleave', 'blur'].forEach(type => hit.addEventListener(type, hide));
        return { bar, label, hit, name: formatFreq(freq) };
    });
    container.appendChild(svg);

    return {
        // boosts: Anhebung je Band in dB
        update(boosts) {
            boosts.forEach((value, i) => {
                const top = y(value);
                const x = center(i) - BAR_WIDTH / 2;
                const right = x + BAR_WIDTH;
                const r = Math.min(4, y(0) - top);
                const text = value > 0 ? `+${formatCompact(value)}` : '0';
                bars[i].bar.setAttribute('d', value > 0
                    ? `M${x},${y(0)}V${top + r}Q${x},${top} ${x + r},${top}H${right - r}Q${right},${top} ${right},${top + r}V${y(0)}Z`
                    : '');
                bars[i].label.setAttribute('y', top - 8);
                bars[i].label.textContent = text;
                bars[i].hit.setAttribute('aria-label', `${bars[i].name}: ${text} dB`);
            });
        }
    };
}
