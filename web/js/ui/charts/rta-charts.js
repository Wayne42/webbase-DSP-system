// -------------------------------------
// Diagramme der Diagnose:
//   oben:  Hantel pro Band (heller Punkt = vorher, dunkler Punkt = nachher), Pegel in dBFS
//   unten: Änderung pro Band als Balken (Anhebung / Absenkung)
// Aussehen: Farben in main.css (#sectionRta: --rta-pre, --rta-post, --rta-up, --rta-down), Größen hier.
// Die Werte werden weich animiert (requestAnimationFrame); kommen keine Animations-Frames an
// (Tab im Hintergrund, eingebettete Browser-Ansicht), wird direkt gezeichnet.
// -------------------------------------

import { RTA_BAND_COUNT, RTA_FLOOR_DB } from '../../config.js';
import { svgEl } from '../dom.js';
import { approach } from '../../logic/rta.js';
import { formatFreqShort } from '../../logic/numbers.js';

const WIDTH = 640;
const PAD = { left: 44, right: 8, top: 12, bottom: 24 };
const LEVEL = { height: 230, range: { min: -100, max: 0, step: 20 } }; // dBFS
const DIFF = { height: 150, range: { min: -30, max: 30, step: 15 } };  // dB
const SMOOTH_MS = 120; // Zeitkonstante der Glättung
const DOT_RADIUS = { pre: 6, post: 7 };

const clamp = (v, min, max) => Math.min(max, Math.max(min, v));

// onHover(bandIndex, event) beim Überfahren eines Bands, onLeave() beim Verlassen
export function createRtaCharts({ levelContainer, diffContainer, onHover, onLeave }) {
    const plotW = WIDTH - PAD.left - PAD.right;
    const bandW = plotW / RTA_BAND_COUNT;
    const center = i => PAD.left + i * bandW + bandW / 2;
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    // Gerüst: Raster, y-Achse, Bandbeschriftung, Hover-Spalten
    function createFrame(container, { height, range }, baseline, label) {
        const plotH = height - PAD.top - PAD.bottom;
        const y = v => PAD.top + (range.max - clamp(v, range.min, range.max)) / (range.max - range.min) * plotH;
        const svg = svgEl('svg', { viewBox: `0 0 ${WIDTH} ${height}`, role: 'img', 'aria-label': label });

        const columns = [];
        for (let i = 0; i < RTA_BAND_COUNT; i++) {
            columns.push(svgEl('rect', { class: 'rta-column', x: PAD.left + i * bandW + 2, y: PAD.top, width: bandW - 4, height: plotH, rx: 6 }, svg));
        }
        for (let v = range.min; v <= range.max; v += range.step) {
            svgEl('line', { class: v === baseline ? 'axis' : 'grid', x1: PAD.left, x2: WIDTH - PAD.right, y1: y(v), y2: y(v) }, svg);
            svgEl('text', { x: PAD.left - 8, y: y(v) + 4, 'text-anchor': 'end' }, svg).textContent = v > 0 ? `+${v}` : `${v}`;
        }
        const labels = [];
        for (let i = 0; i < RTA_BAND_COUNT; i++) {
            labels.push(svgEl('text', { class: 'rta-band-label', x: center(i), y: height - 6, 'text-anchor': 'middle' }, svg));
        }
        const marks = svgEl('g', {}, svg);
        for (let i = 0; i < RTA_BAND_COUNT; i++) {
            const hit = svgEl('rect', { class: 'hit', x: PAD.left + i * bandW, y: 0, width: bandW, height }, svg);
            hit.addEventListener('pointerenter', e => onHover(i, e));
            hit.addEventListener('pointermove', e => onHover(i, e));
            hit.addEventListener('pointerleave', onLeave);
        }
        container.appendChild(svg);
        return { y, marks, columns, labels };
    }

    const level = createFrame(levelContainer, LEVEL, LEVEL.range.min, 'Pegel pro Band vorher und nachher in dBFS');
    const diff = createFrame(diffContainer, DIFF, 0, 'Änderung pro Band in dB');

    const dumbbells = [];
    const diffBars = [];
    const diffBarW = Math.min(22, bandW * 0.4);
    for (let i = 0; i < RTA_BAND_COUNT; i++) {
        dumbbells.push({
            connector: svgEl('line', { class: 'rta-connector', x1: center(i), x2: center(i), y1: 0, y2: 0, visibility: 'hidden' }, level.marks),
            pre: svgEl('circle', { class: 'rta-pre', cx: center(i), cy: 0, r: DOT_RADIUS.pre, visibility: 'hidden' }, level.marks),
            post: svgEl('circle', { class: 'rta-post', cx: center(i), cy: 0, r: DOT_RADIUS.post, visibility: 'hidden' }, level.marks)
        });
        diffBars.push(svgEl('path', { class: 'rta-bar rta-up', d: '' }, diff.marks));
    }

    // Balken zwischen Grundlinie y0 und Datenende y1, abgerundet nur am Datenende
    function barPath(x, y0, y1, w) {
        const h = Math.abs(y1 - y0);
        if (h < 0.5) return '';
        const r = Math.min(4, w / 2, h);
        const yr = y1 + (y1 < y0 ? 1 : -1) * r;
        return `M${x},${y0}V${yr}Q${x},${y1} ${x + r},${y1}H${x + w - r}Q${x + w},${y1} ${x + w},${yr}V${y0}Z`;
    }

    function drawBand(i, s) {
        const d = dumbbells[i];
        const preVisible = s.pre !== null && s.pre > RTA_FLOOR_DB;
        const postVisible = s.post !== null && s.post > RTA_FLOOR_DB;
        const yPre = level.y(preVisible ? s.pre : LEVEL.range.min);
        const yPost = level.y(postVisible ? s.post : LEVEL.range.min);
        d.pre.setAttribute('cy', yPre);
        d.pre.setAttribute('visibility', preVisible ? 'visible' : 'hidden');
        d.post.setAttribute('cy', yPost);
        d.post.setAttribute('visibility', postVisible ? 'visible' : 'hidden');
        d.connector.setAttribute('y1', yPre);
        d.connector.setAttribute('y2', yPost);
        d.connector.setAttribute('visibility', preVisible && postVisible ? 'visible' : 'hidden');

        const value = s.diff === null ? 0 : s.diff;
        diffBars[i].setAttribute('d', barPath(center(i) - diffBarW / 2, diff.y(0), diff.y(value), diffBarW));
        diffBars[i].setAttribute('class', `rta-bar ${value >= 0 ? 'rta-up' : 'rta-down'}`);
    }

    // --- Animation: angezeigte Werte (shown) nähern sich den Zielwerten (targets) ---
    const empty = () => ({ pre: null, post: null, diff: null });
    let targets = Array.from({ length: RTA_BAND_COUNT }, empty);
    let shown = Array.from({ length: RTA_BAND_COUNT }, empty);
    let animating = false;
    let lastFrame = null;
    let lastFrameRan = 0;

    function frame(now) {
        lastFrameRan = performance.now();
        const dt = lastFrame === null ? 16 : Math.min(200, now - lastFrame);
        lastFrame = now;
        const factor = reduceMotion ? 1 : 1 - Math.exp(-dt / SMOOTH_MS);
        let moving = false;
        for (let i = 0; i < RTA_BAND_COUNT; i++) {
            for (const key of ['pre', 'post', 'diff']) {
                shown[i][key] = approach(shown[i][key], targets[i][key], factor);
                if (shown[i][key] !== targets[i][key]) moving = true;
            }
            drawBand(i, shown[i]);
        }
        if (moving) {
            requestAnimationFrame(frame);
        } else {
            animating = false;
            lastFrame = null;
        }
    }

    function snapAll() {
        shown = targets.map(t => ({ ...t }));
        shown.forEach((s, i) => drawBand(i, s));
    }

    return {
        // Achsenbeschriftung an die Bandfrequenzen anpassen
        setFrequencies(freqs) {
            freqs.forEach((f, i) => {
                level.labels[i].textContent = formatFreqShort(f);
                diff.labels[i].textContent = formatFreqShort(f);
            });
        },

        // neue Zielwerte [{ pre, post, diff }] je Band
        update(rows) {
            targets = rows.map(r => ({ ...r }));
            if (reduceMotion || document.hidden) {
                snapAll();
                return;
            }
            if (animating) {
                if (performance.now() - lastFrameRan > 300) snapAll(); // Frames hängen -> direkt zeichnen
                return;
            }
            animating = true;
            lastFrameRan = performance.now();
            requestAnimationFrame(frame);
        },

        // Spalte eines Bands hervorheben (null = keine)
        highlight(bandIndex) {
            [level, diff].forEach(chart => chart.columns.forEach((col, i) => col.classList.toggle('active', i === bandIndex)));
        }
    };
}
