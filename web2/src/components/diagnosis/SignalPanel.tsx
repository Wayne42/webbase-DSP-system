// Testsignale aus DIESEM Gerät (gedacht für das Gerät am Eingang des ADAU): mehrere Töne/Rauschen gleichzeitig.
// PLATZHALTER: Die Wiedergabe (Web Audio) ist noch nicht eingebaut – nur Bedienung; die Demo-Messwerte reagieren darauf.
import { IonButton, IonIcon, IonToggle } from '@ionic/react';
import { addOutline, closeOutline, gridOutline, stopCircleOutline, warningOutline } from 'ionicons/icons';

import { DIAGNOSIS } from '../../config';
import { SIGNAL_TYPES, sumSignals } from '../../diagnosis/levels';
import {
  addSignal,
  removeSignal,
  setSignalsAllBands,
  stopAllSignals,
  updateDiagnosis,
  updateSignal,
  type SignalChannel,
  type SignalType,
  type TestSignal,
} from '../../diagnosis/store';
import PillGroup from '../PillGroup';
import SettingSlider from '../SettingSlider';
import { dbfs, hz } from '../advanced/format';

interface Props {
  signals: TestSignal[];
  channel: SignalChannel;
}

const S = DIAGNOSIS.signal;

function SignalRow({ s }: { s: TestSignal }) {
  const type = SIGNAL_TYPES[s.type];
  return (
    <div className={`signal-row ${s.on ? '' : 'off'}`}>
      <div className="signal-head">
        <IonToggle checked={s.on} onIonChange={(e) => updateSignal(s.id, { on: e.detail.checked })} aria-label="Signal an" />
        <select
          className="signal-type"
          value={s.type}
          onChange={(e) => updateSignal(s.id, { type: e.target.value as SignalType })}
          aria-label="Art des Signals"
        >
          {(Object.keys(SIGNAL_TYPES) as SignalType[]).map((t) => (
            <option key={t} value={t}>
              {SIGNAL_TYPES[t].label}
            </option>
          ))}
        </select>
        <span className="signal-spacer" />
        <IonButton fill="clear" color="medium" size="small" onClick={() => removeSignal(s.id)} aria-label="Signal entfernen">
          <IonIcon slot="icon-only" icon={closeOutline} />
        </IonButton>
      </div>
      {type.hasFreq && (
        <SettingSlider
          title="Frequenz"
          value={s.freq}
          min={S.freqMin}
          max={S.freqMax}
          log
          round={(v) => Math.round(v)}
          format={hz}
          onChange={(v) => updateSignal(s.id, { freq: v })}
          editable
          unit="Hz"
        />
      )}
      <SettingSlider
        title="Pegel"
        description="RMS, wie in der Diagnose"
        value={s.level}
        min={S.levelMin}
        max={S.levelMax}
        format={(v) => dbfs(v)}
        onChange={(v) => updateSignal(s.id, { level: v })}
        editable
        unit="dBFS"
      />
    </div>
  );
}

export default function SignalPanel({ signals, channel }: Props) {
  const running = signals.filter((s) => s.on);
  const sum = sumSignals(running);

  return (
    <div className="signals">
      <div className="banner banner-info">
        <IonIcon icon={warningOutline} />
        <span>
          Der Ton kommt aus <strong>diesem</strong> Gerät – gedacht für das Gerät am Eingang des Lautsprechers. Lautstärke dort auf 100 %,
          den Verstärker vorher leise stellen. <em>Vorschau: Die Wiedergabe ist noch nicht eingebaut.</em>
        </span>
      </div>

      <PillGroup
        label="Kanal der Testsignale"
        value={channel}
        onChange={(v) => updateDiagnosis({ signalChannel: v })}
        options={[
          { value: 'LR', label: 'L + R' },
          { value: 'L', label: 'nur L' },
          { value: 'R', label: 'nur R' },
        ]}
      />

      {signals.length === 0 && <p className="muted small signal-empty">Noch kein Signal. Unten einen Ton oder Rauschen hinzufügen.</p>}
      {signals.map((s) => (
        <SignalRow key={s.id} s={s} />
      ))}

      <div className="signal-buttons">
        <IonButton fill="outline" size="small" onClick={() => addSignal('sine')}>
          <IonIcon slot="start" icon={addOutline} />
          Ton
        </IonButton>
        <IonButton fill="outline" size="small" onClick={() => addSignal('pink')}>
          <IonIcon slot="start" icon={addOutline} />
          Rauschen
        </IonButton>
        <IonButton fill="outline" size="small" onClick={setSignalsAllBands} title="Ersetzt die Liste durch je einen Ton pro Diagnose-Band">
          <IonIcon slot="start" icon={gridOutline} />
          Alle {DIAGNOSIS.bands.length} Bänder
        </IonButton>
      </div>

      {running.length > 0 && (
        <p className="small signal-status">
          {running.length} Signal{running.length > 1 ? 'e' : ''} an · zusammen {dbfs(sum.rmsDb, 1)}
        </p>
      )}
      {sum.clipping && (
        <div className="banner banner-warning">
          <IonIcon icon={warningOutline} />
          <span>Die Spitzen können über 0 dBFS gehen (Übersteuerung). Pegel senken.</span>
        </div>
      )}

      <IonButton expand="block" color="danger" disabled={running.length === 0} onClick={stopAllSignals}>
        <IonIcon slot="start" icon={stopCircleOutline} />
        Alle ausschalten
      </IonButton>
    </div>
  );
}
