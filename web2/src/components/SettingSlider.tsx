// Einstell-Regler: Titel + aktueller Wert oben, darunter Regler mit −/+ zum Feinstellen.
// Wiederverwendbar (Einfach, Erweitert, ...). Kennt keine Bedeutung, nur Zahlen.
import type { ReactNode } from 'react';
import { IonButton, IonIcon, IonRange } from '@ionic/react';
import { add, remove } from 'ionicons/icons';

interface Props {
  title: string;
  /** kurze Erklärung unter dem Titel */
  description?: string;
  value: number;
  min: number;
  max: number;
  step: number;
  /** Anzeige des Werts, z. B. v => `+${v} dB` */
  format: (v: number) => string;
  onChange: (v: number) => void;
  /** Beschriftung links/rechts am Regler (Text oder Icon) */
  startLabel?: ReactNode;
  endLabel?: ReactNode;
  disabled?: boolean;
}

export default function SettingSlider({ title, description, value, min, max, step, format, onChange, startLabel, endLabel, disabled }: Props) {
  const set = (v: number) => onChange(Math.max(min, Math.min(max, Math.round(v / step) * step)));

  return (
    <div className={`setting-slider ${disabled ? 'is-disabled' : ''}`}>
      <div className="setting-slider-head">
        <div>
          <div className="setting-slider-title">{title}</div>
          {description && <div className="setting-slider-desc">{description}</div>}
        </div>
        <div className="setting-slider-value">{format(value)}</div>
      </div>
      <div className="setting-slider-control">
        <IonButton className="slider-minus" fill="clear" shape="round" size="small" disabled={disabled || value <= min} onClick={() => set(value - step)} aria-label={`${title} verringern`}>
          <IonIcon slot="icon-only" icon={remove} />
        </IonButton>
        <IonRange
          aria-label={title}
          min={min}
          max={max}
          step={step}
          value={value}
          disabled={disabled}
          onIonInput={(e) => set(e.detail.value as number)}
        >
          {startLabel && <span slot="start" className="setting-slider-end">{startLabel}</span>}
          {endLabel && <span slot="end" className="setting-slider-end">{endLabel}</span>}
        </IonRange>
        <IonButton className="slider-plus" fill="clear" shape="round" size="small" disabled={disabled || value >= max} onClick={() => set(value + step)} aria-label={`${title} erhöhen`}>
          <IonIcon slot="icon-only" icon={add} />
        </IonButton>
      </div>
    </div>
  );
}
