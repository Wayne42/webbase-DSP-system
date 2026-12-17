// Bildschirm "Einfach": das Nötigste für den Alltag.
//   Ton aus · Original hören (DSP-Einstellungen überspringen) · Verstärkung leise/laut · Störgeräusch ausblenden
// Werte: settings/simple-store.ts (vorerst nur im Browser, noch keine Befehle an den ESP32).
import { IonButton, IonCard, IonCardContent, IonCardHeader, IonCardTitle, IonIcon } from '@ionic/react';
import {
  bluetoothOutline,
  chevronForward,
  earOutline,
  micOutline,
  settingsOutline,
  volumeHighOutline,
  volumeLowOutline,
  volumeMuteOutline,
  volumeMute,
} from 'ionicons/icons';

import PageLayout from '../components/PageLayout';
import SettingSlider from '../components/SettingSlider';
import ToggleTile from '../components/ToggleTile';
import { CALIBRATION, SIMPLE } from '../config';
import { ble, useBleStatus } from '../services/ble';
import { useStore } from '../services/store';
import { dspSettings, setMuted } from '../settings/dsp-store';
import { simpleSettings, updateSimple } from '../settings/simple-store';
import './SimplePage.css';

const formatGain = (v: number) => (v > 0 ? `+${v} dB` : '0 dB');
const formatExpander = (v: number) => (v <= CALIBRATION.expanderMinDb ? 'Aus' : `${v} dBFS`);

export default function SimplePage() {
  const s = useStore(simpleSettings);
  // "Ton aus" ist derselbe Schalter wie unter Erweitert → Ausgang
  const muted = useStore(dspSettings, (d) => d.muted);
  const ble$ = useBleStatus();
  const connected = ble$.state === 'connected';

  return (
    <PageLayout title="Einstellungen">
      <div className="simple">
        {!connected && ble$.state !== 'unsupported' && (
          <div className="banner banner-info">
            <IonIcon icon={bluetoothOutline} />
            <span>Nicht verbunden – Änderungen kommen erst nach dem Verbinden am Lautsprecher an.</span>
            <IonButton size="small" fill="clear" onClick={() => void ble.connect()} disabled={ble$.state !== 'idle'}>
              Verbinden
            </IonButton>
          </div>
        )}

        <div className="tiles">
          <ToggleTile
            active={muted}
            onToggle={() => setMuted(!muted)}
            title="Ton aus"
            offText="Ton läuft"
            onText="Stumm"
            icon={volumeMuteOutline}
            activeIcon={volumeMute}
            color="danger"
          />
          <ToggleTile
            active={s.bypass}
            onToggle={() => updateSimple({ bypass: !s.bypass })}
            title="Original hören"
            offText="Angepasst"
            onText="Ohne Anpassung"
            icon={earOutline}
            color="warning"
          />
        </div>

        {s.bypass && (
          <div className="banner banner-warning">
            <IonIcon icon={earOutline} />
            <span>Sie hören das Original. Die Einstellungen unten wirken erst wieder, wenn „Original hören“ aus ist.</span>
          </div>
        )}

        <IonCard>
          <IonCardHeader>
            <IonCardTitle>Verstärkung</IonCardTitle>
          </IonCardHeader>
          <IonCardContent>
            <SettingSlider
              title="Leise Geräusche"
              description="Wie stark leise Töne (z. B. ruhige Sprache) angehoben werden"
              value={s.gainSoftDb}
              min={SIMPLE.gainSoft.min}
              max={SIMPLE.gainSoft.max}
              step={SIMPLE.gainSoft.step}
              format={formatGain}
              onChange={(v) => updateSimple({ gainSoftDb: v })}
              startLabel={<IonIcon icon={volumeLowOutline} />}
              disabled={s.bypass}
            />
            <SettingSlider
              title="Laute Geräusche"
              description="Wie stark laute Töne angehoben werden – weniger schont die Ohren"
              value={s.gainLoudDb}
              min={SIMPLE.gainLoud.min}
              max={SIMPLE.gainLoud.max}
              step={SIMPLE.gainLoud.step}
              format={formatGain}
              onChange={(v) => updateSimple({ gainLoudDb: v })}
              startLabel={<IonIcon icon={volumeHighOutline} />}
              disabled={s.bypass}
            />
          </IonCardContent>
        </IonCard>

        <IonCard>
          <IonCardHeader>
            <IonCardTitle>Störgeräusch ausblenden</IonCardTitle>
          </IonCardHeader>
          <IonCardContent>
            <SettingSlider
              title="Grundrauschen"
              description="So weit nach rechts, bis das Rauschen in Pausen weg ist – nicht weiter"
              value={s.expanderDb}
              min={CALIBRATION.expanderMinDb}
              max={CALIBRATION.expanderMaxDb}
              step={CALIBRATION.expanderStepDb}
              format={formatExpander}
              onChange={(v) => updateSimple({ expanderDb: v })}
              startLabel="aus"
              endLabel={<IonIcon icon={volumeMuteOutline} />}
              disabled={s.bypass}
            />
          </IonCardContent>
        </IonCard>

        <div className="simple-links">
          <IonButton fill="clear" routerLink="/kalibrierung" routerDirection="root">
            <IonIcon slot="start" icon={micOutline} />
            Neu kalibrieren
            <IonIcon slot="end" icon={chevronForward} />
          </IonButton>
          <IonButton fill="clear" color="medium" routerLink="/erweitert" routerDirection="root">
            <IonIcon slot="start" icon={settingsOutline} />
            Alle Einstellungen
            <IonIcon slot="end" icon={chevronForward} />
          </IonButton>
        </div>
      </div>
    </PageLayout>
  );
}
