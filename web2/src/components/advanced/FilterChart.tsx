// Graph des Equalizers: Verstärkung (dB) über Frequenz (logarithmisch, 20 Hz – 20 kHz).
//   dicke Linie   = Summe aller Filter (das, was der DSP macht; Formel in settings/eq.ts)
//   Punkte 1–8    = Filter an (Frequenz | dB); gestrichelt = umgangen
//   gewählter Filter: eigene Kurve (Fläche) + Klammer für die Breite (Q) auf halber Höhe
// Tippen auf einen Punkt wählt den Filter (öffnet ihn darunter). Fahren/Tippen sonst: Fadenkreuz mit Wert.
import { useState, type PointerEvent } from 'react';

import type { Filter } from '../../settings/dsp-store';
import { filterDb, logFrequencies, totalDb } from '../../settings/eq';
import { hz, num, signedDb } from './format';

interface Props {
  filters: Filter[];
  /** gewählter Filter oder null */
  selected: number | null;
  onSelect: (index: number) => void;
}

const W = 360;
const H = 220;
const PAD = { left: 34, right: 12, top: 22, bottom: 26 };
const F_MIN = 20;
const F_MAX = 20000;
const F_TICKS = [20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000];
const FREQS = logFrequencies(F_MIN, F_MAX, 240);

const sx = (f: number) => PAD.left + (Math.log(f / F_MIN) / Math.log(F_MAX / F_MIN)) * (W - PAD.left - PAD.right);
const fromX = (x: number) => F_MIN * (F_MAX / F_MIN) ** ((x - PAD.left) / (W - PAD.left - PAD.right));
const tickLabel = (f: number) => (f >= 1000 ? `${f / 1000}k` : String(f));

/** Grenzfrequenzen der Breite: Q = f0 / (f_oben − f_unten), f0 = geometrische Mitte */
function bandEdges(f0: number, q: number): [number, number] {
  const k = 1 / (2 * q);
  const r = Math.sqrt(1 + k * k);
  return [f0 * (r - k), f0 * (r + k)];
}

export default function FilterChart({ filters, selected, onSelect }: Props) {
  const [hoverF, setHoverF] = useState<number | null>(null);

  const total = FREQS.map((f) => totalDb(filters, f));
  // y-Bereich passt sich an: mindestens ±12 dB, in 6-dB-Schritten
  const maxAbs = Math.max(...total.map(Math.abs), ...filters.map((f) => Math.abs(f.gain)));
  const range = Math.min(48, Math.max(12, Math.ceil((maxAbs + 2) / 6) * 6));
  const yStep = range > 24 ? 12 : 6;
  const yTicks: number[] = [];
  for (let v = -range; v <= range; v += yStep) yTicks.push(v);
  const sy = (db: number) => PAD.top + ((range - Math.max(-range, Math.min(range, db))) / (2 * range)) * (H - PAD.top - PAD.bottom);

  const line = (values: number[]) => values.map((v, i) => `${i ? 'L' : 'M'} ${sx(FREQS[i]).toFixed(1)} ${sy(v).toFixed(1)}`).join(' ');

  const sel = selected !== null ? filters[selected] : null;
  const selCurve = sel && !sel.bypass ? FREQS.map((f) => filterDb(sel, f)) : null;
  const selArea = selCurve ? `${line(selCurve)} L ${sx(F_MAX)} ${sy(0)} L ${sx(F_MIN)} ${sy(0)} Z` : null;
  const edges = sel ? bandEdges(sel.freq, sel.q) : null;

  function onMove(e: PointerEvent<SVGSVGElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * W;
    setHoverF(x < PAD.left || x > W - PAD.right ? null : fromX(x));
  }

  return (
    <div className="eq-chart-wrap">
      <ul className="chart-legend" aria-label="Legende">
        <li className="selected">
          <span className="legend-swatch" style={{ background: 'var(--ion-color-primary)' }} />
          Gesamt
        </li>
        <li>
          <span className="legend-dot" />
          Filter (antippen zum Bearbeiten)
        </li>
        {sel && (
          <li>
            <span className="legend-swatch area" />
            Filter {selected! + 1} allein
          </li>
        )}
      </ul>

      <svg
        className="eq-chart"
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label="Frequenzgang des Equalizers"
        onPointerMove={onMove}
        onPointerDown={onMove}
        onPointerLeave={() => setHoverF(null)}
      >
        {F_TICKS.map((f) => (
          <g key={`f${f}`}>
            <line className="chart-grid" x1={sx(f)} x2={sx(f)} y1={PAD.top} y2={H - PAD.bottom} />
            <text className="chart-axis" x={sx(f)} y={H - PAD.bottom + 14} textAnchor="middle">{tickLabel(f)}</text>
          </g>
        ))}
        {yTicks.map((v) => (
          <g key={`y${v}`}>
            <line className={v === 0 ? 'chart-zero' : 'chart-grid'} x1={PAD.left} x2={W - PAD.right} y1={sy(v)} y2={sy(v)} />
            <text className="chart-axis" x={PAD.left - 5} y={sy(v) + 3} textAnchor="end">
              {v > 0 ? `+${v}` : v}
            </text>
          </g>
        ))}
        <text className="chart-axis" x={W - PAD.right} y={H - 2} textAnchor="end">Hz</text>
        <text className="chart-axis" x={PAD.left - 5} y={10} textAnchor="end">dB</text>

        {selArea && <path className="eq-sel-area" d={selArea} />}
        <path className="eq-total" d={line(total)} />

        {/* Breite (Q) des gewählten Filters: Klammer auf halber Höhe zwischen den Grenzfrequenzen */}
        {sel && edges && !sel.bypass && sel.gain !== 0 && (
          <g className="eq-q">
            <line x1={sx(edges[0])} x2={sx(edges[1])} y1={sy(sel.gain / 2)} y2={sy(sel.gain / 2)} />
            <line x1={sx(edges[0])} x2={sx(edges[0])} y1={sy(sel.gain / 2) - 4} y2={sy(sel.gain / 2) + 4} />
            <line x1={sx(edges[1])} x2={sx(edges[1])} y1={sy(sel.gain / 2) - 4} y2={sy(sel.gain / 2) + 4} />
            <text x={sx(edges[1]) + 4} y={sy(sel.gain / 2) + 3}>Q {num(sel.q, 1)}</text>
          </g>
        )}

        {hoverF !== null && (
          <g className="chart-hover">
            <line x1={sx(hoverF)} x2={sx(hoverF)} y1={PAD.top} y2={H - PAD.bottom} />
            <circle cx={sx(hoverF)} cy={sy(totalDb(filters, hoverF))} r={4} />
          </g>
        )}

        {/* Punkte: gewählter zuletzt (oben) */}
        {filters
          .map((f, i) => ({ f, i }))
          .sort((a, b) => (a.i === selected ? 1 : b.i === selected ? -1 : 0))
          .map(({ f, i }) => (
            <g
              key={i}
              className={`eq-handle ${i === selected ? 'selected' : ''} ${f.bypass ? 'bypassed' : ''}`}
              transform={`translate(${sx(f.freq)} ${sy(f.bypass ? 0 : f.gain)})`}
              onClick={() => onSelect(i)}
              role="button"
              aria-label={`Filter ${i + 1}: ${hz(f.freq)}, ${signedDb(f.gain)}, Q ${num(f.q, 1)}${f.bypass ? ', umgangen' : ''}`}
            >
              <circle className="eq-hit" r={14} />
              <circle className="eq-dot" r={8} />
              <text y={3.5} textAnchor="middle">{i + 1}</text>
            </g>
          ))}
      </svg>

      {/* feste Zeile statt schwebendem Tooltip: verdeckt nichts */}
      <div className="eq-readout" role="status">
        {hoverF !== null ? (
          <>
            <strong>{hz(Math.round(hoverF))}</strong> · gesamt {signedDb(totalDb(filters, hoverF))}
          </>
        ) : (
          <span className="muted">Über den Graphen fahren oder tippen zeigt den Wert</span>
        )}
      </div>
    </div>
  );
}
