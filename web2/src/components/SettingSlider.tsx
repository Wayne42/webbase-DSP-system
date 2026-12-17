// Einstell-Regler: Titel + aktueller Wert oben, darunter Regler mit −/+ zum Feinstellen.
// Wiederverwendbar (Einfach, Erweitert, ...). Kennt keine Bedeutung, nur Zahlen.
//
// Optionen:
//   log       logarithmischer Regler (Frequenz, Q): gleiche Wege = gleiche Verhältnisse
//             (20 → 200 Hz ist so weit wie 2 → 20 kHz). −/+ multipliziert dann mit stepFactor.
//   editable  Tippen auf den Wert öffnet ein Eingabefeld für genaue Zahlen (Komma oder Punkt);
//             dort sind auch Werte außerhalb des Reglers erlaubt (inputMin … inputMax).
import { useRef, useState, type ReactNode } from 'react';
import { IonButton, IonIcon, IonRange } from '@ionic/react';
import { add, remove } from 'ionicons/icons';

interface Props {
  title: string;
  /** kurze Erklärung unter dem Titel */
  description?: string;
  value: number;
  min: number;
  max: number;
  /** Schrittweite (linear); bei log: Rundung siehe round */
  step?: number;
  log?: boolean;
  /** bei log: Faktor für −/+ (Standard 1/12 Oktave) */
  stepFactor?: number;
  /** Wert runden, z. B. auf ganze Hz */
  round?: (v: number) => number;
  /** Anzeige des Werts, z. B. v => `+${v} dB` */
  format: (v: number) => string;
  onChange: (v: number) => void;
  editable?: boolean;
  inputMin?: number;
  inputMax?: number;
  /** Einheit neben dem Eingabefeld */
  unit?: string;
  /** Beschriftung links/rechts am Regler (Text oder Icon) */
  startLabel?: ReactNode;
  endLabel?: ReactNode;
  disabled?: boolean;
}

const POSITIONS = 1000; // Auflösung des logarithmischen Reglers

export default function SettingSlider(props: Props) {
  const { title, description, value, min, max, step = 1, log, stepFactor = 2 ** (1 / 12), format, onChange } = props;
  const { editable, unit, startLabel, endLabel, disabled } = props;
  const inputMin = props.inputMin ?? min;
  const inputMax = props.inputMax ?? max;
  const round = props.round ?? ((v: number) => Math.round(v / step) * step);
  const [editing, setEditing] = useState<string | null>(null);

  // Immer den AKTUELLEN Wert und Empfänger verwenden. Grund: IonRange meldet auch dann "ionInput", wenn sich nur
  // der angezeigte Wert ändert (z. B. Bandwechsel). Diese Meldung kam sonst beim alten Empfänger an und hat
  // ein anderes Band überschrieben.
  const latest = useRef({ value, onChange });
  latest.current = { value, onChange };

  const commit = (v: number, lo = min, hi = max) => {
    const next = round(Math.max(lo, Math.min(hi, v)));
    if (next !== latest.current.value) latest.current.onChange(next); // nur echte Änderungen melden
  };

  // logarithmisch: Reglerstellung 0 … POSITIONS ↔ Wert min … max
  const toPos = (v: number) => (Math.log(v / min) / Math.log(max / min)) * POSITIONS;
  const fromPos = (p: number) => min * (max / min) ** (p / POSITIONS);
  /** Reglerstellung des aktuellen Werts */
  const posOf = (v: number) => (log ? toPos(Math.max(min, Math.min(max, v))) : v);

  const minus = () => commit(log ? value / stepFactor : value - step);
  const plus = () => commit(log ? value * stepFactor : value + step);

  function finishEdit() {
    if (editing === null) return;
    const v = Number(editing.replace(',', '.').trim());
    if (editing.trim() !== '' && Number.isFinite(v)) commit(v, inputMin, inputMax);
    setEditing(null);
  }

  return (
    <div className={`setting-slider ${disabled ? 'is-disabled' : ''}`}>
      <div className="setting-slider-head">
        <div>
          <div className="setting-slider-title">{title}</div>
          {description && <div className="setting-slider-desc">{description}</div>}
        </div>
        {editing !== null ? (
          <label className="setting-slider-input">
            <input
              autoFocus
              inputMode="decimal"
              value={editing}
              onChange={(e) => setEditing(e.target.value)}
              onBlur={finishEdit}
              onKeyDown={(e) => {
                if (e.key === 'Enter') finishEdit();
                if (e.key === 'Escape') setEditing(null);
              }}
              aria-label={`${title} genau eingeben`}
            />
            {unit && <span>{unit}</span>}
          </label>
        ) : editable && !disabled ? (
          <button
            type="button"
            className="setting-slider-value editable"
            onClick={() => setEditing(String(value).replace('.', ','))}
            title="Antippen für genaue Eingabe"
          >
            {format(value)}
          </button>
        ) : (
          <div className="setting-slider-value">{format(value)}</div>
        )}
      </div>
      <div className="setting-slider-control">
        <IonButton className="slider-minus" fill="clear" shape="round" size="small" disabled={disabled || value <= min} onClick={minus} aria-label={`${title} verringern`}>
          <IonIcon slot="icon-only" icon={remove} />
        </IonButton>
        <IonRange
          aria-label={title}
          min={log ? 0 : min}
          max={log ? POSITIONS : max}
          step={log ? 1 : step}
          value={posOf(value)}
          disabled={disabled}
          onIonInput={(e) => {
            const p = e.detail.value as number;
            // Regler steht schon beim aktuellen Wert → keine Bewegung des Nutzers, nichts melden
            if (Math.abs(p - posOf(latest.current.value)) < 1e-6) return;
            commit(log ? fromPos(p) : p);
          }}
        >
          {startLabel && <span slot="start" className="setting-slider-end">{startLabel}</span>}
          {endLabel && <span slot="end" className="setting-slider-end">{endLabel}</span>}
        </IonRange>
        <IonButton className="slider-plus" fill="clear" shape="round" size="small" disabled={disabled || value >= max} onClick={plus} aria-label={`${title} erhöhen`}>
          <IonIcon slot="icon-only" icon={add} />
        </IonButton>
      </div>
    </div>
  );
}
