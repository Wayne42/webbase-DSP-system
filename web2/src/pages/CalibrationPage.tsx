// Bildschirm "Kalibrierung": geführter Ablauf, ein Schritt pro Bildschirm.
// Oben Fortschritt (Gruppen antippbar), unten immer Zurück / Weiter.
// Ablauf: calibration/steps.ts · Zustand: calibration/store.ts · Platzhalter: calibration/demo.ts
import { useEffect, useRef } from 'react';
import { useIonToast } from '@ionic/react';

import PageLayout from '../components/PageLayout';
import ExpanderStep from '../components/calibration/ExpanderStep';
import IntroStep from '../components/calibration/IntroStep';
import LevelStep from '../components/calibration/LevelStep';
import MicStep, { micComplete } from '../components/calibration/MicStep';
import ResultStep from '../components/calibration/ResultStep';
import SetupStep, { SETUP_CHECKS } from '../components/calibration/SetupStep';
import WizardFooter from '../components/calibration/WizardFooter';
import WizardProgress from '../components/calibration/WizardProgress';
import { STEPS, levelKey, type Step } from '../calibration/steps';
import { back, calibration, next, type CalibrationState } from '../calibration/store';
import { ble } from '../services/ble';
import { applyCalibration, currentTranslation } from '../translation';
import { useStore } from '../services/store';
import '../components/calibration/calibration.css';

/** Darf man weiter? Wenn nein: Hinweis, was noch fehlt. */
function blocker(step: Step, s: CalibrationState): string | null {
  switch (step.kind) {
    case 'setup':
      return SETUP_CHECKS.every((c) => s.setup[c.id]) ? null : 'Bitte alle Punkte der Reihe nach abhaken.';
    case 'expander':
      return s.expander.noHiss || s.expander.threshold !== undefined
        ? null
        : 'Bitte den Regler einstellen oder „Ich höre kein Störgeräusch“ wählen.';
    case 'level': {
      const r = s.levels[levelKey(step.freq)];
      if (r?.inaudible) return null;
      return r?.[step.bound] === undefined ? 'Bitte den Regler einstellen.' : null;
    }
    case 'mic':
      return micComplete(s.mic) ? null : 'Bitte die Messung abschließen.';
    default:
      return null;
  }
}

function StepView({ step, state }: { step: Step; state: CalibrationState }) {
  switch (step.kind) {
    case 'intro':
      return <IntroStep />;
    case 'setup':
      return <SetupStep checks={state.setup} />;
    case 'expander':
      return <ExpanderStep expander={state.expander} laterStepsDone={state.reached > state.index} />;
    case 'level':
      return (
        <LevelStep
          freq={step.freq}
          bound={step.bound}
          range={state.levels[levelKey(step.freq)]}
          levels={state.levels}
          reached={state.reached}
        />
      );
    case 'mic':
      return <MicStep mic={state.mic} levels={state.levels} />;
    case 'result':
      return <ResultStep state={state} />;
  }
}

export default function CalibrationPage() {
  const state = useStore(calibration);
  const [showToast] = useIonToast();
  const contentRef = useRef<HTMLIonContentElement>(null);
  const step = STEPS[state.index];
  const hint = blocker(step, state);
  const isLast = state.index === STEPS.length - 1;

  // neuer Schritt → nach oben scrollen
  useEffect(() => {
    void contentRef.current?.scrollToTop(0);
  }, [state.index]);

  const footer = (
    <WizardFooter
      onBack={state.index > 0 ? back : undefined}
      onNext={
        isLast
          ? () => {
              // gewählte Variante rechnet alles in DSP-Einstellungen um; dsp-sync sendet die Änderungen
              applyCalibration(state);
              const sent = ble.status.get().state === 'connected';
              void showToast({
                message: sent ? `Übernommen (${currentTranslation().name}) und an den Lautsprecher gesendet.` : 'Nicht verbunden – bitte mit dem Lautsprecher verbinden und erneut übernehmen.',
                duration: 3500,
                position: 'top',
                color: sent ? 'success' : 'warning',
              });
            }
          : next
      }
      nextLabel={isLast ? 'Übernehmen' : state.index === 0 ? 'Los geht’s' : 'Weiter'}
      nextDisabled={hint !== null}
      hint={hint ?? undefined}
    />
  );

  return (
    <PageLayout
      title="Kalibrierung"
      subheader={<WizardProgress index={state.index} reached={state.reached} />}
      footer={footer}
      contentRef={contentRef}
    >
      {/* key: bei jedem Schritt neu aufbauen (Einblend-Animation, frischer Zustand) */}
      <div key={step.id} className="step-enter">
        <StepView step={step} state={state} />
      </div>
    </PageLayout>
  );
}
