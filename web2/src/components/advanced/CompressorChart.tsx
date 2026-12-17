// Kennlinien der Kompressor-Bänder: Ausgang über Eingang (dBFS).
// Gestrichelt = keine Veränderung (Ausgang = Eingang). Linien unter der gestrichelten = leiser.
// 7 Bänder: das gewählte Band in der Hauptfarbe, die anderen dezent grau (7 Farben wären unlesbar).
// Fahren/Tippen über das Diagramm: Fadenkreuz + Werte aller Bänder bei diesem Eingangspegel.
import { useState, type PointerEvent } from 'react';

import { ADVANCED } from '../../config';
import { curvePoints, gainDb } from '../../settings/compressor';
import type { CompBand } from '../../settings/dsp-store';
import { hz, num } from './format';

interface Props {
  bands: CompBand[];
  compOn: boolean;
  expOn: boolean;
  /** hervorgehobenes Band */
  selected: number;
}

const W = 360;
const H = 260;
const PAD = { left: 40, right: 44, top: 12, bottom: 30 };
const X_MIN = -100;
const X_MAX = 0;
const Y_MIN = -140;
const Y_MAX = 0;
const X_TICKS = [-100, -80, -60, -40, -20, 0];
const Y_TICKS = [-140, -120, -100, -80, -60, -40, -20, 0];

const sx = (x: number) => PAD.left + ((x - X_MIN) / (X_MAX - X_MIN)) * (W - PAD.left - PAD.right);
const sy = (y: number) => PAD.top + (1 - (Math.max(Y_MIN, y) - Y_MIN) / (Y_MAX - Y_MIN)) * (H - PAD.top - PAD.bottom);

const path = (b: CompBand, compOn: boolean, expOn: boolean) =>
  curvePoints(b, X_MIN, X_MAX, compOn, expOn)
    .map((p, i) => `${i ? 'L' : 'M'} ${sx(p.x).toFixed(1)} ${sy(p.y).toFixed(1)}`)
    .join(' ');

export default function CompressorChart({ bands, compOn, expOn, selected }: Props) {
  const [hoverX, setHoverX] = useState<number | null>(null);
  const sel = bands[selected];
  const endY = sy(X_MAX + gainDb(sel, X_MAX, compOn, expOn));

  function onMove(e: PointerEvent<SVGSVGElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - rect.left) / rect.width) * W;
    const x = X_MIN + ((px - PAD.left) / (W - PAD.left - PAD.right)) * (X_MAX - X_MIN);
    setHoverX(x < X_MIN || x > X_MAX ? null : Math.round(x));
  }

  return (
    <div className="comp-chart-wrap">
      <ul className="chart-legend" aria-label="Legende">
        <li className="selected">
          <span className="legend-swatch" style={{ background: 'var(--ion-color-primary)' }} />
          gewähltes Band ({hz(ADVANCED.compBands[selected])})
        </li>
        <li>
          <span className="legend-swatch other" />
          andere Bänder
        </li>
        <li>
          <span className="legend-swatch identity" />
          unverändert
        </li>
      </ul>

      <svg
        className="comp-chart"
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label="Kennlinien der Kompressor-Bänder: Ausgang über Eingang in dBFS"
        onPointerMove={onMove}
        onPointerDown={onMove}
        onPointerLeave={() => setHoverX(null)}
      >
        {X_TICKS.map((t) => (
          <g key={`x${t}`}>
            <line className="chart-grid" x1={sx(t)} x2={sx(t)} y1={PAD.top} y2={H - PAD.bottom} />
            <text className="chart-axis" x={sx(t)} y={H - PAD.bottom + 14} textAnchor="middle">{t}</text>
          </g>
        ))}
        {Y_TICKS.map((t) => (
          <g key={`y${t}`}>
            <line className="chart-grid" x1={PAD.left} x2={W - PAD.right} y1={sy(t)} y2={sy(t)} />
            <text className="chart-axis" x={PAD.left - 6} y={sy(t) + 3} textAnchor="end">{t}</text>
          </g>
        ))}
        <text className="chart-axis" x={(PAD.left + W - PAD.right) / 2} y={H - 4} textAnchor="middle">Eingang (dBFS)</text>
        <text className="chart-axis" x={10} y={(PAD.top + H - PAD.bottom) / 2} textAnchor="middle" transform={`rotate(-90 10 ${(PAD.top + H - PAD.bottom) / 2})`}>
          Ausgang (dBFS)
        </text>

        <line className="chart-identity" x1={sx(X_MIN)} y1={sy(X_MIN)} x2={sx(X_MAX)} y2={sy(X_MAX)} />

        {bands.map((b, i) => (i === selected ? null : <path key={i} d={path(b, compOn, expOn)} className="chart-line other" />))}
        <path d={path(sel, compOn, expOn)} className="chart-line selected" />
        <text className="chart-end-label" x={W - PAD.right + 4} y={endY + 3}>
          {hz(ADVANCED.compBands[selected])}
        </text>

        {hoverX !== null && (
          <g className="chart-hover">
            <line x1={sx(hoverX)} x2={sx(hoverX)} y1={PAD.top} y2={H - PAD.bottom} />
            <circle cx={sx(hoverX)} cy={sy(hoverX + gainDb(sel, hoverX, compOn, expOn))} r={4} />
          </g>
        )}
      </svg>

      {hoverX !== null && (
        <div className="chart-tooltip" role="status">
          <strong>Eingang {num(hoverX)} dBFS</strong>
          {bands.map((b, i) => {
            const g = gainDb(b, hoverX, compOn, expOn);
            return (
              <div key={i} className={`chart-tooltip-row ${i === selected ? 'selected' : ''}`}>
                <span>{hz(ADVANCED.compBands[i])}</span>
                <span>{num(hoverX + g)} dBFS</span>
                <span className="muted">{g === 0 ? '±0' : `${num(g, 1)} dB`}</span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
