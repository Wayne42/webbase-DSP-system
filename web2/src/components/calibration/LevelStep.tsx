// Regler-Schritt: leiseste bzw. lauteste angenehme Lautstärke einstellen – für das Rauschen und jede Frequenz.
// Der Ton kommt aus dem DSP (services/test-tone.ts) und läuft, solange der Bildschirm offen ist; Pause ist möglich.
// Rauschen = rosa Rauschen, Töne = Sinus. Ohne Verbindung läuft kein Ton.
import { useState } from 'react';
import { IonButton, IonCheckbox, IonIcon, IonRange } from '@ionic/react';
import { add, informationCircleOutline, pause, play, remove, volumeHighOutline, volumeLowOutline } from 'ionicons/icons';

import { CALIBRATION } from '../../config';
import { formatFreq, levelKey, levelMax, type Bound } from '../../calibration/steps';
import { setInaudible, setLevel, type Range } from '../../calibration/store';
import FreqChips from './FreqChips';
import { useTestTone } from '../../services/test-tone';

interface Props {
  freq: number | null;
  bound: Bound;
  range: Range | undefined;
  levels: Record<string, Range>;
  reached: number;
}

/** Bezeichnung des Klangs in den nötigen Fällen (den Ton hören / der Ton ist) */
interface SoundName {
  acc: string;
  nom: string;
}

const TEXT: Record<Bound, { title: string; howTo: (s: SoundName) => string; comfort: string }> = {
  min: {
    title: 'Leiseste angenehme Lautstärke',
    howTo: (s) => `Schieben Sie den Regler langsam nach rechts, bis Sie ${s.acc} gerade angenehm hören.`,
    comfort: 'Angenehm heißt: Sie nehmen das Geräusch wahr, ohne sich stark darauf konzentrieren zu müssen.',
  },
  max: {
    title: 'Lauteste angenehme Lautstärke',
    howTo: (s) => `Schieben Sie weiter nach rechts, bis ${s.nom} gerade noch angenehm ist – nicht lauter.`,
    comfort: 'Angenehm heißt: Sie hören es mühelos, und es ist noch nicht unangenehm oder anstrengend laut.',
  },
};

export default function LevelStep({ freq, bound, range, levels, reached }: Props) {
  const [playing, setPlaying] = useState(true);
  const key = levelKey(freq);
  const isNoise = freq === null;
  const sound: SoundName = isNoise ? { acc: 'das Rauschen', nom: 'das Rauschen' } : { acc: 'den Ton', nom: 'der Ton' };
  const toneNumber = isNoise ? 0 : CALIBRATION.frequencies.indexOf(freq as (typeof CALIBRATION.frequencies)[number]) + 1;

  const lowest = bound === 'max' && range?.min !== undefined ? range.min : CALIBRATION.levelMinDb;
  const stored = range?.[bound];
  const value = stored ?? lowest;
  const set = (v: number) => setLevel(key, bound, Math.max(lowest, Math.min(levelMax(freq), v)));

  // Ton aus dem DSP; nicht im Hinweis-Fall "auch ganz laut nichts gehört"
  const silentStep = bound === 'max' && !!range?.inaudible;
  useTestTone(playing && !silentStep ? (isNoise ? { type: 'noise', level: value } : { type: 'sine', freq: freq ?? 1000, level: value }) : null);

  const overline = isNoise
    ? `Rauschen · ${bound === 'min' ? 'leise' : 'laut'}`
    : `Ton ${toneNumber} von ${CALIBRATION.frequencies.length} · ${formatFreq(freq)}`;

  // Wer schon beim leisesten Wert nichts hört, braucht keinen lautesten
  if (bound === 'max' && range?.inaudible) {
    return (
      <div className="step">
        {!isNoise && <FreqChips current={freq} levels={levels} reached={reached} />}
        <p className="step-overline">{overline}</p>
        <h2 className="step-title">{TEXT.max.title}</h2>
        <div className="notice">
          Sie hören {isNoise ? 'das Rauschen' : `den Ton ${formatFreq(freq)}`} auch ganz laut nicht. Ein lautester Wert ist
          deshalb nicht nötig – weiter zum nächsten Schritt.
        </div>
      </div>
    );
  }

  return (
    <div className="step">
      {!isNoise && <FreqChips current={freq} levels={levels} reached={reached} />}
      <p className="step-overline">{overline}</p>
      <h2 className="step-title">{TEXT[bound].title}</h2>
      <p className="step-lead">{TEXT[bound].howTo(sound)}</p>
      <p className="comfort-note">
        <IonIcon icon={informationCircleOutline} />
        <span>{TEXT[bound].comfort}</span>
      </p>

      <div className="level-display">
        <button
          type="button"
          className={`level-play ${playing ? 'playing' : ''}`}
          onClick={() => setPlaying(!playing)}
          aria-label={playing ? 'Ton pausieren' : 'Ton abspielen'}
        >
          <span className="level-ring" />
          <span className="level-ring delay" />
          <IonIcon icon={playing ? pause : play} />
        </button>
        <div className="level-value">
          <span className="level-number">{stored === undefined ? '–' : value}</span>
          <span className="level-unit">dBFS</span>
        </div>
        <span className="level-state">{playing ? (isNoise ? 'Rauschen läuft' : `${formatFreq(freq)} läuft`) : 'pausiert'}</span>
      </div>

      <div className="level-control">
        <IonButton className="level-minus" fill="clear" shape="round" onClick={() => set(value - CALIBRATION.levelStepDb)} aria-label="leiser">
          <IonIcon slot="icon-only" icon={remove} />
        </IonButton>
        <IonRange
          className="level-range"
          aria-label="Lautstärke"
          min={lowest}
          max={levelMax(freq)}
          step={CALIBRATION.levelStepDb}
          value={value}
          onIonInput={(e) => set(e.detail.value as number)}
        >
          <IonIcon slot="start" icon={volumeLowOutline} />
          <IonIcon slot="end" icon={volumeHighOutline} />
        </IonRange>
        <IonButton className="level-plus" fill="clear" shape="round" onClick={() => set(value + CALIBRATION.levelStepDb)} aria-label="lauter">
          <IonIcon slot="icon-only" icon={add} />
        </IonButton>
      </div>

      {bound === 'min' && (
        <IonCheckbox
          className="inaudible"
          labelPlacement="end"
          justify="start"
          checked={!!range?.inaudible}
          onIonChange={(e) => setInaudible(key, e.detail.checked)}
        >
          Ich höre {sound.acc} auch ganz rechts nicht
        </IonCheckbox>
      )}
    </div>
  );
}
