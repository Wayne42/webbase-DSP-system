// Ein EQ-Filter als aufklappbare Zeile.
// Zugeklappt: Nummer, Zusammenfassung ("1 kHz · +6,0 dB · Q 1,4"), Schalter an/aus.
// Aufgeklappt: Frequenz (log), Verstärkung, Güte Q (log); Wert antippen = genaue Eingabe.
import { IonIcon, IonToggle } from '@ionic/react';
import { chevronDown } from 'ionicons/icons';

import { ADVANCED } from '../../config';
import { setFilter, type Filter } from '../../settings/dsp-store';
import SettingSlider from '../SettingSlider';
import { hz, num, signedDb } from './format';

interface Props {
  index: number;
  filter: Filter;
  open: boolean;
  onOpen: (open: boolean) => void;
}

const F = ADVANCED.filter;

export default function FilterRow({ index, filter, open, onOpen }: Props) {
  const { freq, gain, q, bypass } = filter;
  const neutral = gain === 0;

  return (
    <div id={`filter-${index}`} className={`filter-row ${open ? 'open' : ''} ${bypass ? 'bypassed' : ''}`}>
      <div className="filter-head">
        <button type="button" className="filter-summary" onClick={() => onOpen(!open)} aria-expanded={open}>
          <span className="filter-num">{index + 1}</span>
          <span className="filter-text">
            <strong>{hz(freq)}</strong>
            <span className={neutral ? 'muted' : ''}>{signedDb(gain)}</span>
            <span className="muted">Q {num(q, 1)}</span>
          </span>
          <IonIcon className="filter-chevron" icon={chevronDown} />
        </button>
        <IonToggle
          checked={!bypass}
          onIonChange={(e) => setFilter(index, { bypass: !e.detail.checked })}
          aria-label={`Filter ${index + 1} ${bypass ? 'einschalten' : 'umgehen'}`}
        />
      </div>

      {open && (
        <div className="filter-body">
          <div className="filter-type">
            Typ: Glocke (Bell){bypass && <span className="filter-off"> · umgangen – wirkt gerade nicht</span>}
          </div>
          <SettingSlider
            title="Frequenz"
            value={freq}
            min={F.freq.min}
            max={F.freq.max}
            log
            round={(v) => Math.round(v)}
            format={hz}
            onChange={(v) => setFilter(index, { freq: v })}
            editable
            inputMin={F.freq.inputMin}
            inputMax={F.freq.inputMax}
            unit="Hz"
          />
          <SettingSlider
            title="Verstärkung"
            value={gain}
            min={F.gain.min}
            max={F.gain.max}
            step={F.gain.step}
            format={(v) => signedDb(v)}
            onChange={(v) => setFilter(index, { gain: v })}
            editable
            inputMin={F.gain.inputMin}
            inputMax={F.gain.inputMax}
            unit="dB"
          />
          <SettingSlider
            title="Güte Q"
            description="Klein = breit, groß = schmal"
            value={q}
            min={F.q.min}
            max={F.q.max}
            log
            stepFactor={1.1}
            round={(v) => Math.round(v * 100) / 100}
            format={(v) => num(v, 2)}
            onChange={(v) => setFilter(index, { q: v })}
            editable
            inputMin={F.q.inputMin}
            inputMax={F.q.inputMax}
          />
        </div>
      )}
    </div>
  );
}
