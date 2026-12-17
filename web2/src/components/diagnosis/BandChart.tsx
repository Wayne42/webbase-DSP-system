// Pegel je Band: vorher (Eingang, grau) und nachher (Ausgang, Hauptfarbe), darunter die Änderung je Band.
// Einheit wählbar: Rohwert (wie der DSP ihn liefert), dBFS, dB am Hörplatz. Die Änderung ist immer in dB.
// y-Achse passt sich an: mindestens 20 dB hoch, wird sofort größer, aber erst nach 3 s wieder enger (ruhiges Bild).
// Tippen/Fahren über ein Band zeigt dessen Werte in der Zeile unter dem Diagramm.
import { useRef, useState, type PointerEvent } from 'react';

import { DIAGNOSIS } from '../../config';
import { dbfsToRaw } from '../../diagnosis/levels';
import type { Unit } from '../../diagnosis/store';
import { hz, num, signedDb } from '../advanced/format';

interface Props {
  /** dBFS je Band */
  pre: number[];
  post: number[];
  unit: Unit;
  /** nur für Einheit "spl" */
  splOffset: number | null;
}

const BANDS = DIAGNOSIS.bands;
const W = 360;
const H = 200;
const PAD = { left: 38, right: 12, top: 22, bottom: 22 };
const CH = 70; // Höhe des Änderungs-Diagramms
const PAD2 = { top: 14, bottom: 22 };

// Bänder logarithmisch nach Frequenz verteilen
const sx = (f: number) =>
  PAD.left + 14 + (Math.log(f / BANDS[0]) / Math.log(BANDS[BANDS.length - 1] / BANDS[0])) * (W - PAD.left - PAD.right - 28);
const tick = (f: number) => (f >= 1000 ? `${f / 1000}k` : String(f));

/** Wert in der gewählten Einheit */
function convert(db: number, unit: Unit, splOffset: number | null): number {
  if (unit === 'raw') return dbfsToRaw(db);
  if (unit === 'spl') return db + (splOffset ?? 0);
  return db;
}
const unitLabel = (unit: Unit) => (unit === 'raw' ? 'roh' : unit === 'spl' ? 'dB' : 'dBFS');
// 20 dB Mindesthöhe in der jeweiligen Einheit (Rohwert: 1 Schritt = 3,01 dB)
const minSpan = (unit: Unit) => (unit === 'raw' ? DIAGNOSIS.range.minSpanDb / 3.0103 : DIAGNOSIS.range.minSpanDb);
const gridStep = (unit: Unit) => (unit === 'raw' ? 2 : 10);

/** y-Bereich: sofort größer, enger erst nach shrinkAfterMs */
function useAdaptiveRange(values: number[], unit: Unit): [number, number] {
  const state = useRef<{ unit: Unit; lo: number; hi: number; since: number } | null>(null);
  const step = gridStep(unit);
  const valid = values.filter(Number.isFinite);
  let lo = Math.floor((Math.min(...valid) - step / 2) / step) * step;
  let hi = Math.ceil((Math.max(...valid) + step / 2) / step) * step;
  if (!valid.length) [lo, hi] = [0, minSpan(unit)];
  if (hi - lo < minSpan(unit)) {
    const mid = (hi + lo) / 2;
    lo = Math.floor((mid - minSpan(unit) / 2) / step) * step;
    hi = lo + Math.ceil(minSpan(unit) / step) * step;
  }
  const now = Date.now();
  const s = state.current;
  if (!s || s.unit !== unit) {
    state.current = { unit, lo, hi, since: now };
  } else if (lo < s.lo || hi > s.hi) {
    state.current = { unit, lo: Math.min(lo, s.lo), hi: Math.max(hi, s.hi), since: now };
  } else if (lo > s.lo || hi < s.hi) {
    if (now - s.since > DIAGNOSIS.range.shrinkAfterMs) state.current = { unit, lo, hi, since: now };
  } else {
    s.since = now;
  }
  const r = state.current!;
  return [r.lo, r.hi];
}

export default function BandChart({ pre, post, unit, splOffset }: Props) {
  const [hover, setHover] = useState<number | null>(null);
  const silent = (db: number) => db < DIAGNOSIS.silenceDb;
  const preV = pre.map((db) => (silent(db) ? NaN : convert(db, unit, splOffset)));
  const postV = post.map((db) => (silent(db) ? NaN : convert(db, unit, splOffset)));
  const [lo, hi] = useAdaptiveRange([...preV, ...postV], unit);
  const sy = (v: number) => PAD.top + (1 - (v - lo) / (hi - lo)) * (H - PAD.top - PAD.bottom);
  const step = gridStep(unit);
  const ticks: number[] = [];
  for (let v = lo; v <= hi + 1e-9; v += step) ticks.push(v);

  const change = pre.map((p, i) => (silent(p) || silent(post[i]) ? NaN : post[i] - p));
  const maxChange = Math.max(6, ...change.filter(Number.isFinite).map(Math.abs));
  const changeRange = Math.ceil(maxChange / 6) * 6;
  const cy = (d: number) => PAD2.top + (1 - (d + changeRange) / (2 * changeRange)) * (CH - PAD2.top - PAD2.bottom);

  const line = (vals: number[]) => {
    let d = '';
    vals.forEach((v, i) => {
      if (!Number.isFinite(v)) return;
      const prevOk = i > 0 && Number.isFinite(vals[i - 1]);
      d += `${prevOk ? 'L' : 'M'} ${sx(BANDS[i]).toFixed(1)} ${sy(v).toFixed(1)} `;
    });
    return d;
  };

  function onMove(e: PointerEvent<SVGSVGElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * W;
    let best = 0;
    BANDS.forEach((f, i) => {
      if (Math.abs(sx(f) - x) < Math.abs(sx(BANDS[best]) - x)) best = i;
    });
    setHover(best);
  }

  const fmt = (v: number) => (Number.isFinite(v) ? (unit === 'raw' ? num(v, 2) : num(v, 1)) : 'Stille');

  return (
    <div className="band-chart-wrap">
      <ul className="chart-legend" aria-label="Legende">
        <li>
          <span className="legend-swatch pre" />
          vorher (Eingang)
        </li>
        <li className="selected">
          <span className="legend-swatch" style={{ background: 'var(--ion-color-primary)' }} />
          nachher (Ausgang)
        </li>
      </ul>
      <svg
        className="band-chart"
        viewBox={`0 0 ${W} ${H + CH}`}
        role="img"
        aria-label="Pegel je Band vorher und nachher, darunter die Änderung"
        onPointerMove={onMove}
        onPointerDown={onMove}
        onPointerLeave={() => setHover(null)}
      >
        {/* oberes Diagramm: Pegel */}
        {ticks.map((t) => (
          <g key={t}>
            <line className="chart-grid" x1={PAD.left} x2={W - PAD.right} y1={sy(t)} y2={sy(t)} />
            <text className="chart-axis" x={PAD.left - 5} y={sy(t) + 3} textAnchor="end">
              {unit === 'raw' ? num(t) : t}
            </text>
          </g>
        ))}
        <text className="chart-axis" x={PAD.left - 5} y={8} textAnchor="end">{unitLabel(unit)}</text>
        {BANDS.map((f) => (
          <text key={f} className="chart-axis" x={sx(f)} y={H - 6} textAnchor="middle">{tick(f)}</text>
        ))}
        {hover !== null && <rect className="band-hover" x={sx(BANDS[hover]) - 16} y={PAD.top} width={32} height={H - PAD.top - PAD.bottom + CH} rx={8} />}

        <path className="band-line pre" d={line(preV)} />
        <path className="band-line post" d={line(postV)} />
        {preV.map((v, i) => Number.isFinite(v) && <circle key={`a${i}`} className="band-dot pre" cx={sx(BANDS[i])} cy={sy(v)} r={3.5} />)}
        {postV.map((v, i) => Number.isFinite(v) && <circle key={`b${i}`} className="band-dot post" cx={sx(BANDS[i])} cy={sy(v)} r={4} />)}

        {/* unteres Diagramm: Änderung (dB) */}
        <g transform={`translate(0 ${H})`}>
          <text className="chart-axis" x={PAD.left - 5} y={PAD2.top - 4} textAnchor="end">±dB</text>
          <line className="chart-zero" x1={PAD.left} x2={W - PAD.right} y1={cy(0)} y2={cy(0)} />
          {change.map((d, i) => {
            if (!Number.isFinite(d)) return null;
            const x = sx(BANDS[i]);
            const y0 = cy(0);
            const y1 = cy(d);
            return (
              <g key={i}>
                <rect className="change-bar" x={x - 7} y={Math.min(y0, y1)} width={14} height={Math.max(1, Math.abs(y1 - y0))} rx={3} />
                <text className="change-label" x={x} y={d >= 0 ? y1 - 3 : y1 + 10} textAnchor="middle">
                  {d >= 0 ? '+' : ''}
                  {num(d)}
                </text>
              </g>
            );
          })}
        </g>
      </svg>
      <div className="eq-readout" role="status">
        {hover !== null ? (
          <>
            <strong>{hz(BANDS[hover])}</strong> · vorher {fmt(preV[hover])} · nachher {fmt(postV[hover])}
            {Number.isFinite(change[hover]) && <> · {signedDb(change[hover])}</>}
          </>
        ) : (
          <span className="muted">Band antippen zeigt die Werte</span>
        )}
      </div>
    </div>
  );
}
