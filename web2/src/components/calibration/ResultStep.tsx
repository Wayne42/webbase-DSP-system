// Ergebnis: EQ-Kurve, Wohlfühlbereich je Ton, einzelne Schritte wiederholen, neu beginnen.
// Die Vorschau rechnet die gewählte Übersetzungs-Variante (translation/) – genau das, was "Übernehmen" einstellt.
import { IonButton, IonCard, IonCardContent, IonCardHeader, IonCardTitle, IonChip, IonIcon, IonItem, IonLabel, IonList, useIonAlert } from '@ionic/react';
import { micOutline, pulseOutline, refreshOutline, volumeMediumOutline, volumeMuteOutline } from 'ionicons/icons';

import { CALIBRATION } from '../../config';
import { formatFreq, groupStart, stepIndex } from '../../calibration/steps';
import { goTo, restart, type CalibrationState, type Range } from '../../calibration/store';
import FilterChart from '../advanced/FilterChart';
import { dbfs } from '../advanced/format';
import { useStore } from '../../services/store';
import { dspSettings } from '../../settings/dsp-store';
import { selectTranslation, useTranslation, VARIANTS } from '../../translation';

const L_MIN = CALIBRATION.levelMinDb;
const L_SPAN = CALIBRATION.levelMaxDb.tone - CALIBRATION.levelMinDb;
const pct = (db: number) => `${((db - L_MIN) / L_SPAN) * 100}%`;

/** Balken von leisester bis lautester angenehmer Lautstärke */
function RangeBar({ label, range }: { label: string; range: Range | undefined }) {
  const has = range?.min !== undefined && range?.max !== undefined;
  return (
    <div className="range-row">
      <span className="range-label">{label}</span>
      <div className="range-track">
        {range?.inaudible ? (
          <span className="range-note">nicht hörbar</span>
        ) : has ? (
          <div className="range-fill" style={{ left: pct(range.min!), right: `calc(100% - ${pct(range.max!)})` }} />
        ) : (
          <span className="range-note">fehlt</span>
        )}
      </div>
      <span className="range-span">{has && !range?.inaudible ? `${range.max! - range.min!} dB` : ''}</span>
    </div>
  );
}

function expanderText({ expander }: CalibrationState): string {
  if (expander.noHiss) return 'kein Störgeräusch – Expander aus';
  if (expander.threshold === undefined) return 'fehlt';
  if (expander.threshold <= CALIBRATION.expanderMinDb) return 'Expander aus';
  return `leiser als ${expander.threshold} dBFS wird ausgeblendet`;
}

export default function ResultStep({ state }: { state: CalibrationState }) {
  const [showAlert] = useIonAlert();
  const variant = useTranslation();
  const current = useStore(dspSettings);
  const preview = variant.calibration(state, current);

  const confirmRestart = () =>
    void showAlert({
      header: 'Ganz neu beginnen?',
      message: 'Alle Eingaben und Messwerte dieser Kalibrierung werden gelöscht.',
      buttons: [
        { text: 'Abbrechen', role: 'cancel' },
        { text: 'Neu beginnen', role: 'destructive', handler: restart },
      ],
    });

  return (
    <div className="step">
      <p className="step-overline">Ergebnis</p>
      <h2 className="step-title">Ihre Klangkurve</h2>
      <p className="step-lead">So würde der Klang angepasst: Wo Sie schlechter hören, wird lauter gemacht.</p>

      <IonCard>
        <IonCardHeader className="card-header-row">
          <IonCardTitle>EQ</IonCardTitle>
          <IonChip color="medium">Vorschau</IonChip>
        </IonCardHeader>
        <IonCardContent>
          {/* Variante wählen: nur sichtbar, wenn es mehr als eine gibt (neue in translation/index.ts eintragen) */}
          {VARIANTS.length > 1 && (
            <label className="variant-select">
              <span>Berechnung</span>
              <select value={variant.id} onChange={(e) => selectTranslation(e.target.value)}>
                {VARIANTS.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <p className="muted small">
            <strong>{variant.name}:</strong> {variant.description}
          </p>
          <FilterChart filters={preview.filters} selected={null} onSelect={() => undefined} />
          <p className="muted small">
            Störgeräusch: {preview.comp.expEnabled ? `Expander an (ab ${dbfs(preview.comp.bands[0].expThreshold)} im DSP)` : 'Expander aus'}. „Übernehmen“ stellt
            genau das ein und überträgt es an den Lautsprecher.
          </p>
        </IonCardContent>
      </IonCard>

      <IonCard>
        <IonCardHeader>
          <IonCardTitle>Wohlfühlbereich</IonCardTitle>
        </IonCardHeader>
        <IonCardContent>
          <p className="muted small">Von leise angenehm bis laut angenehm (Länge = Spanne in dB).</p>
          <div className="range-row">
            <span className="range-label">Stille</span>
            <span className="range-expander">{expanderText(state)}</span>
          </div>
          <RangeBar label="Rauschen" range={state.levels.noise} />
          {[...CALIBRATION.frequencies]
            .sort((a, b) => a - b)
            .map((f) => (
              <RangeBar key={f} label={formatFreq(f)} range={state.levels[f]} />
            ))}
        </IonCardContent>
      </IonCard>

      <IonCard>
        <IonCardHeader>
          <IonCardTitle>Schritt wiederholen</IonCardTitle>
        </IonCardHeader>
        <IonCardContent>
          <IonList lines="full">
            <IonItem button detail onClick={() => goTo(groupStart('quiet'))}>
              <IonIcon slot="start" icon={volumeMuteOutline} />
              <IonLabel>Störgeräusch ausblenden</IonLabel>
            </IonItem>
            <IonItem button detail onClick={() => goTo(groupStart('noise'))}>
              <IonIcon slot="start" icon={volumeMediumOutline} />
              <IonLabel>Rauschen</IonLabel>
            </IonItem>
            {CALIBRATION.frequencies.map((f) => (
              <IonItem key={f} button detail onClick={() => goTo(stepIndex(`tone-${f}-min`))}>
                <IonIcon slot="start" icon={pulseOutline} />
                <IonLabel>Ton {formatFreq(f)}</IonLabel>
              </IonItem>
            ))}
            <IonItem button detail onClick={() => goTo(groupStart('mic'))}>
              <IonIcon slot="start" icon={micOutline} />
              <IonLabel>Mikrofon-Messung</IonLabel>
            </IonItem>
          </IonList>
        </IonCardContent>
      </IonCard>

      <IonButton expand="block" fill="clear" color="danger" onClick={confirmRestart}>
        <IonIcon slot="start" icon={refreshOutline} />
        Ganz neu beginnen
      </IonButton>
    </div>
  );
}
