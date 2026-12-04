// -------------------------------------
// Darstellung: Schritt "Rauschen": ein Rauschen per Regler so einstellen, dass es gerade noch hörbar ist (-> PreGain)
// Regler und Ablauf: ui/slider-panel.js, services/slider-test.js; Rechnung: logic/fitting.js (computePreGain)
// -------------------------------------

import { NOISE_TEST } from '../config.js';
import { $ } from './dom.js';
import { computePreGain } from '../logic/fitting.js';
import { formatCompact } from '../logic/numbers.js';
import { createSliderPanel } from './slider-panel.js';

// Gemeinsame Argumente aller Schritte: siehe ui/fitting.js
export function initNoiseStep({ api, data, onClick, runTest, complete }) {
    const createTest = createSliderPanel({
        api, container: $('fitNoisePanel'),
        texts: {
            hint: 'Schieb den Regler langsam nach rechts, bis du das Rauschen hörst. Dann wieder etwas zurück, bis du es ' +
                '<strong>gerade noch</strong> hörst.',
            ok: 'Gerade noch hörbar',
            atMax: 'Ich höre auch so nichts'
        }
    });

    function setRunning(running) {
        $('fitNoiseIntro').hidden = running;
        $('fitNoiseStart').hidden = running;
        $('fitNoisePanel').hidden = !running;
        $('fitNoiseCancel').hidden = !running;
    }
    function showDone(done) {
        $('fitNoiseDone').hidden = !done;
        $('fitNoiseNext').hidden = !done;
    }

    onClick('fitNoiseStart', async () => {
        showDone(false);
        const { minDb, maxDb } = NOISE_TEST;
        const result = await runTest(createTest([{ label: 'Rauschen', signal: { type: 'noise' }, min: minDb, max: maxDb, start: minDb }]), setRunning);
        if (!result) return;
        const [noise] = result;
        if (noise.notHeard) throw new Error('Du hast das Rauschen nicht gehört. Bitte den Verstärker weiter aufdrehen und noch einmal starten.');
        data.save('noise', noise);
        const preGain = computePreGain(noise.level);
        $('fitNoiseIntro').hidden = true;
        $('fitNoiseDone').textContent = preGain > 0
            ? `Dein Mindest-Boost: +${formatCompact(preGain)} dB. Er wird am Ende als PreGain eingestellt.`
            : 'Du hörst auch leise Stellen gut genug. Es ist kein Mindest-Boost nötig.';
        $('fitNoiseStart').textContent = 'Noch einmal';
        showDone(true);
    });
    onClick('fitNoiseNext', () => complete('fitNoise'));

    return {
        show() {
            setRunning(false);
            showDone(false);
            $('fitNoiseStart').textContent = 'Rauschen starten';
        }
    };
}
