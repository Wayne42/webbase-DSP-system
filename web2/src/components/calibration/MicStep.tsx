// Mikrofon-Kalibrierung: je Frequenz 3 Töne (leise / mittel / laut), das Handy misst den Pegel am Hörplatz.
// Leise/mittel/laut kommen aus den Zwischenergebnissen des Ton-Tests (calibration/mic-plan.ts).
// Läuft automatisch durch; Abbrechen jederzeit; jede Frequenz einzeln wiederholbar.
// Der Ton kommt echt aus dem DSP (/testSignal). Messen und Pegelanzeige kommen vorerst aus calibration/demo.ts
// (PLATZHALTER: die Mikrofon-Aufnahme ist noch nicht eingebaut).
import { useEffect, useRef, useState } from 'react';
import { IonButton, IonIcon, IonProgressBar, IonSpinner } from '@ionic/react';
import { micOutline, phonePortraitOutline, refresh, stop } from 'ionicons/icons';

import { CALIBRATION } from '../../config';
import { demoMeasureMic, demoMicLevel } from '../../calibration/demo';
import { ble } from '../../services/ble';
import { sendTestSignal, stopTestSignal } from '../../services/dsp-api';
import { micPlan } from '../../calibration/mic-plan';
import { formatFreq } from '../../calibration/steps';
import { clearMic, setMic, type MicLevel, type MicPoint, type Range } from '../../calibration/store';

const LEVELS: { id: MicLevel; label: string }[] = [
  { id: 'min', label: 'Leise' },
  { id: 'mid', label: 'Mittel' },
  { id: 'max', label: 'Laut' },
];
const TOTAL = CALIBRATION.frequencies.length * LEVELS.length;

export const micComplete = (mic: Record<string, MicPoint>) =>
  CALIBRATION.frequencies.every((f) => LEVELS.every((l) => mic[f]?.[l.id] !== undefined));

interface Running {
  freq: number;
  level: MicLevel;
}

interface Props {
  mic: Record<string, MicPoint>;
  /** Zwischenergebnisse des Ton-Tests → bestimmen die Lautstärken der Messung */
  levels: Record<string, Range>;
}

export default function MicStep({ mic, levels }: Props) {
  const [running, setRunning] = useState<Running | null>(null);
  const [meter, setMeter] = useState(0);
  const abortRef = useRef<AbortController | null>(null);

  const measured = CALIBRATION.frequencies.reduce(
    (n, f) => n + LEVELS.filter((l) => mic[f]?.[l.id] !== undefined).length,
    0,
  );

  // Pegelanzeige (Demo) ~12× pro Sekunde
  useEffect(() => {
    const t = setInterval(() => setMeter(demoMicLevel(running !== null)), 80);
    return () => clearInterval(t);
  }, [running]);

  // Bildschirm verlassen → Messung abbrechen
  useEffect(() => () => abortRef.current?.abort(), []);

  /** misst alle noch fehlenden Werte (bzw. nur die Frequenzen in "only") */
  async function run(only?: number[]) {
    abortRef.current?.abort();
    const abort = new AbortController();
    abortRef.current = abort;
    only?.forEach(clearMic);
    try {
      for (const freq of only ?? CALIBRATION.frequencies) {
        const plan = micPlan(levels[freq], freq);
        for (const { id: level } of LEVELS) {
          if (!only && mic[freq]?.[level] !== undefined) continue;
          setRunning({ freq, level });
          // Ton aus dem DSP (Musik bleibt dazwischen stumm: hold)
          if (ble.status.get().state === 'connected') {
            await sendTestSignal({ type: 'sine', freq, level: plan[level], duration: 2000, hold: true }).catch(() => undefined);
          }
          const value = await demoMeasureMic(freq, level, plan[level], abort.signal);
          setMic(freq, level, value);
        }
      }
    } catch (err) {
      if ((err as Error).name !== 'AbortError') throw err;
    } finally {
      if (ble.status.get().state === 'connected') void stopTestSignal().catch(() => undefined);
      if (abortRef.current === abort) setRunning(null);
    }
  }

  function cancel() {
    abortRef.current?.abort();
    setRunning(null);
  }

  const done = measured === TOTAL;

  return (
    <div className="step">
      <p className="step-overline">Mikrofon</p>
      <h2 className="step-title">Lautstärke am Hörplatz messen</h2>
      <p className="step-lead">
        Jeder Ton wird dreimal abgespielt – in Ihrer leisen, mittleren und lauten Lautstärke aus den vorigen
        Schritten. Das Handy misst, wie laut er bei Ihnen ankommt.
      </p>

      <div className="mic-tips">
        <div>
          <IonIcon icon={phonePortraitOutline} />
          Handy an Ihren Hörplatz halten, Mikrofon zum Lautsprecher
        </div>
        <div>
          <IonIcon icon={micOutline} />
          Während der Messung möglichst leise sein
        </div>
      </div>

      <div className="mic-meter" aria-label="Mikrofonpegel">
        <div className="mic-meter-fill" style={{ transform: `scaleX(${meter})` }} />
        <span className="mic-meter-label">
          {running ? `Messe ${formatFreq(running.freq)} · ${LEVELS.find((l) => l.id === running.level)?.label}` : 'Mikrofon bereit'}
        </span>
      </div>

      <div className="mic-actions">
        {running ? (
          <IonButton color="medium" fill="outline" shape="round" onClick={cancel}>
            <IonIcon slot="start" icon={stop} />
            Abbrechen
          </IonButton>
        ) : (
          <IonButton shape="round" onClick={() => void run()} disabled={done}>
            <IonIcon slot="start" icon={micOutline} />
            {measured === 0 ? 'Messung starten' : done ? 'Alles gemessen' : 'Messung fortsetzen'}
          </IonButton>
        )}
        <span className="mic-count">
          {measured} von {TOTAL}
        </span>
      </div>
      <IonProgressBar value={measured / TOTAL} />

      <table className="mic-table">
        <thead>
          <tr>
            <th>Ton</th>
            {LEVELS.map((l) => (
              <th key={l.id}>{l.label}</th>
            ))}
            <th aria-label="Wiederholen" />
          </tr>
        </thead>
        <tbody>
          {CALIBRATION.frequencies.map((f) => {
            const plan = micPlan(levels[f], f);
            return (
              <tr key={f} className={running?.freq === f ? 'active' : ''}>
                <th scope="row">{formatFreq(f)}</th>
                {LEVELS.map((l) => {
                  const v = mic[f]?.[l.id];
                  const isRunning = running?.freq === f && running.level === l.id;
                  return (
                    <td key={l.id}>
                      <span className="mic-value">
                        {isRunning ? <IonSpinner name="dots" /> : v === undefined ? <span className="muted">–</span> : v.toFixed(0)}
                      </span>
                      <span className="mic-play" title="abgespielt mit">▶ {plan[l.id]}</span>
                    </td>
                  );
                })}
                <td>
                  <IonButton
                    fill="clear"
                    size="small"
                    disabled={running !== null}
                    onClick={() => void run([f])}
                    aria-label={`${formatFreq(f)} wiederholen`}
                  >
                    <IonIcon slot="icon-only" icon={refresh} />
                  </IonButton>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="muted small">
        Gemessen am Mikrofon in dBFS. Darunter (▶): abgespielte Lautstärke in dBFS – leise und laut aus Ihrem Ton-Test,
        mittel genau dazwischen.
      </p>
    </div>
  );
}
