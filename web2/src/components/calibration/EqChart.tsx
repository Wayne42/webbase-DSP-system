// EQ-Kurve als SVG: Frequenz (logarithmisch) nach rechts, Anhebung in dB nach oben.
// Farben aus dem Farbprofil (CSS-Variablen), passt sich hell/dunkel automatisch an.
import { useId } from 'react';

import { formatFreq } from '../../calibration/steps';

interface Point {
  freq: number;
  gainDb: number;
}

const W = 360;
const H = 200;
const PAD = { left: 34, right: 14, top: 14, bottom: 28 };
const F_MIN = 200;
const F_MAX = 10000;
const DB_MAX = 15;
const DB_TICKS = [0, 5, 10, 15];

const x = (f: number) =>
  PAD.left + ((Math.log10(f) - Math.log10(F_MIN)) / (Math.log10(F_MAX) - Math.log10(F_MIN))) * (W - PAD.left - PAD.right);
const y = (db: number) => PAD.top + (1 - Math.max(0, Math.min(DB_MAX, db)) / DB_MAX) * (H - PAD.top - PAD.bottom);

/**
 * Weiche Linie durch alle Punkte, die NIE über oder unter die Messpunkte hinausschwingt
 * (monotone kubische Interpolation nach Fritsch–Carlson). Eine normale weiche Kurve würde z. B.
 * zwischen zwei 0-dB-Punkten unter 0 tauchen und eine Absenkung vortäuschen, die es nicht gibt.
 */
function smoothPath(pts: [number, number][]): string {
  const n = pts.length;
  if (n < 2) return '';
  const dx = pts.slice(1).map((p, i) => p[0] - pts[i][0]);
  const slope = pts.slice(1).map((p, i) => (p[1] - pts[i][1]) / dx[i]);
  // Steigung je Punkt: 0 an Spitzen/Tälern, sonst gewichtetes Mittel der Nachbarn
  const m = pts.map((_, i) => {
    if (i === 0) return slope[0];
    if (i === n - 1) return slope[n - 2];
    const a = slope[i - 1];
    const b = slope[i];
    if (a * b <= 0) return 0;
    const w1 = 2 * dx[i] + dx[i - 1];
    const w2 = dx[i] + 2 * dx[i - 1];
    return (w1 + w2) / (w1 / a + w2 / b);
  });
  let d = `M ${pts[0][0]} ${pts[0][1]}`;
  for (let i = 0; i < n - 1; i++) {
    const h = dx[i] / 3;
    d += ` C ${pts[i][0] + h} ${pts[i][1] + m[i] * h}, ${pts[i + 1][0] - h} ${pts[i + 1][1] - m[i + 1] * h}, ${pts[i + 1][0]} ${pts[i + 1][1]}`;
  }
  return d;
}

/** Frequenzen mit Beschriftung unten (6 kHz weggelassen, sonst zu eng neben 8 kHz) */
const LABELED = new Set([250, 500, 1000, 2000, 4000, 8000]);

export default function EqChart({ points }: { points: Point[] }) {
  const gradientId = useId();
  const pts = points.map((p) => [x(p.freq), y(p.gainDb)] as [number, number]);
  const line = smoothPath(pts);
  const area = pts.length ? `${line} L ${pts[pts.length - 1][0]} ${y(0)} L ${pts[0][0]} ${y(0)} Z` : '';

  return (
    <svg className="eq-chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="EQ-Kurve">
      <defs>
        <linearGradient id={gradientId} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0%" stopColor="var(--ion-color-primary)" stopOpacity="0.35" />
          <stop offset="100%" stopColor="var(--ion-color-primary)" stopOpacity="0" />
        </linearGradient>
      </defs>

      {DB_TICKS.map((db) => (
        <g key={db}>
          <line className="eq-grid" x1={PAD.left} x2={W - PAD.right} y1={y(db)} y2={y(db)} />
          <text className="eq-axis" x={PAD.left - 6} y={y(db) + 3} textAnchor="end">
            {db === 0 ? '0 dB' : `+${db}`}
          </text>
        </g>
      ))}

      <path d={area} fill={`url(#${gradientId})`} />
      <path d={line} className="eq-line" />

      {points.map((p, i) => (
        <g key={p.freq}>
          <circle className="eq-point" cx={pts[i][0]} cy={pts[i][1]} r="4" />
          {LABELED.has(p.freq) && (
            <text className="eq-axis" x={pts[i][0]} y={H - 8} textAnchor="middle">
              {formatFreq(p.freq).replace(' ', '')}
            </text>
          )}
        </g>
      ))}
    </svg>
  );
}
