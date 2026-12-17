// Schritt "Stille": Grundrauschen des Lautsprechers mit dem Expander ausblenden.
// Der Nutzer schiebt den Regler, bis das Störgeräusch weg ist. Alle folgenden Tests bauen darauf auf.
// Jede Reglerbewegung geht über die gewählte Übersetzungs-Variante sofort in den DSP (translation/, expanderStep),
// damit man das Ausblenden direkt hört.
import { useEffect } from 'react';
import { IonButton, IonCheckbox, IonIcon, IonRange } from '@ionic/react';
import { add, pauseCircleOutline, remove, volumeMuteOutline, earOutline, arrowForwardCircleOutline } from 'ionicons/icons';

import { CALIBRATION } from '../../config';
import { setExpander, type ExpanderSetting } from '../../calibration/store';
import { applyExpanderStep } from '../../translation';

const HOW_TO = [
  { icon: pauseCircleOutline, text: 'Podcast oder Musik pausieren, sodass nichts mehr läuft.' },
  { icon: earOutline, text: 'Genau hinhören: Rauscht oder brummt der Lautsprecher leise?' },
  { icon: arrowForwardCircleOutline, text: 'Regler langsam nach rechts schieben, bis das Geräusch weg ist – nicht weiter.' },
];

interface Props {
  expander: ExpanderSetting;
  /** true, wenn spätere Schritte schon gemacht wurden (Hinweis: diese ggf. wiederholen) */
  laterStepsDone: boolean;
}

export default function ExpanderStep({ expander, laterStepsDone }: Props) {
  const { expanderMinDb: lo, expanderMaxDb: hi, expanderStepDb: step } = CALIBRATION;
  const stored = expander.threshold;
  const value = stored ?? lo;
  const off = value <= lo;
  const disabled = !!expander.noHiss;
  const set = (v: number) => setExpander({ threshold: Math.max(lo, Math.min(hi, v)), noHiss: false });

  // in den DSP (nur wenn etwas eingestellt ist; "kein Störgeräusch" = Expander aus)
  const active = expander.noHiss ? undefined : expander.threshold;
  const touched = expander.noHiss !== undefined || expander.threshold !== undefined;
  useEffect(() => {
    if (touched) applyExpanderStep(active);
  }, [active, touched]);

  return (
    <div className="step">
      <p className="step-overline">Stille</p>
      <h2 className="step-title">Störgeräusch ausblenden</h2>
      <p className="step-lead">
        Viele Lautsprecher rauschen oder brummen leise, auch wenn gar nichts läuft. Das blenden wir zuerst aus – alle
        weiteren Tests bauen darauf auf.
      </p>

      <ol className="howto">
        {HOW_TO.map((h, i) => (
          <li key={i}>
            <IonIcon icon={h.icon} />
            <span>{h.text}</span>
          </li>
        ))}
      </ol>

      <div className={`level-display ${disabled ? 'is-disabled' : ''}`}>
        <div className="level-value">
          {stored === undefined || off ? (
            <span className="level-number level-off">Aus</span>
          ) : (
            <>
              <span className="level-number">{value}</span>
              <span className="level-unit">dBFS</span>
            </>
          )}
        </div>
        <span className="level-state">
          {off ? 'Expander aus – nichts wird ausgeblendet' : `Leiser als ${value} dBFS wird ausgeblendet`}
        </span>
      </div>

      <div className={`level-control ${disabled ? 'is-disabled' : ''}`}>
        <IonButton className="level-minus" fill="clear" shape="round" disabled={disabled} onClick={() => set(value - step)} aria-label="weniger ausblenden">
          <IonIcon slot="icon-only" icon={remove} />
        </IonButton>
        <IonRange
          className="level-range"
          aria-label="Expander-Schwelle"
          min={lo}
          max={hi}
          step={step}
          value={value}
          disabled={disabled}
          onIonInput={(e) => set(e.detail.value as number)}
        >
          <span slot="start" className="range-end-label">aus</span>
          <IonIcon slot="end" icon={volumeMuteOutline} />
        </IonRange>
        <IonButton className="level-plus" fill="clear" shape="round" disabled={disabled} onClick={() => set(value + step)} aria-label="mehr ausblenden">
          <IonIcon slot="icon-only" icon={add} />
        </IonButton>
      </div>

      <p className="muted small">Nur so weit wie nötig: Zu weit rechts verschluckt auch leise, gewollte Töne.</p>

      <IonCheckbox
        className="inaudible"
        labelPlacement="end"
        justify="start"
        checked={disabled}
        onIonChange={(e) => setExpander({ noHiss: e.detail.checked })}
      >
        Ich höre kein Störgeräusch
      </IonCheckbox>

      {laterStepsDone && (
        <div className="notice notice-spaced">
          Sie haben die folgenden Schritte schon gemacht. Wenn Sie hier etwas ändern, wiederholen Sie diese am besten,
          denn sie bauen auf dieser Einstellung auf.
        </div>
      )}
    </div>
  );
}
