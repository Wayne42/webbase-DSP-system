// -------------------------------------
// Darstellung: Schritt "Hörtest": jeden Ton per Regler so einstellen, dass er gerade noch hörbar ist (-> EQ)
// Geht für alle Frequenzen oder für eine einzelne. Regler und Ablauf: ui/slider-panel.js, services/slider-test.js
// -------------------------------------

import { HEARING_TEST, TEST_BANDS } from '../config.js';
import { $ } from './dom.js';
import { hearingRange } from '../logic/fitting.js';
import { formatFreq } from '../logic/numbers.js';
import { createSliderPanel } from './slider-panel.js';

// Gemeinsame Argumente aller Schritte: siehe ui/fitting.js
export function initHearingStep({ api, data, onClick, runTest, complete, isDone }) {
    const createTest = createSliderPanel({
        api, container: $('fitTestPanel'),
        texts: {
            hint: 'Schieb den Regler langsam nach rechts, bis du den Ton hörst. Dann wieder etwas zurück, bis du ihn ' +
                '<strong>gerade noch</strong> hörst.',
            ok: 'Gerade noch hörbar',
            atMax: 'Ich höre auch so nichts'
        }
    });

    // Einzelne Frequenz wiederholen: je Frequenz ein Knopf
    TEST_BANDS.forEach(({ freq }, band) => {
        const chip = document.createElement('button');
        chip.type = 'button';
        chip.className = 'fit-band';
        chip.textContent = formatFreq(freq);
        $('fitRepeatBands').appendChild(chip);
        onClick(chip, () => start([band]));
    });

    function setRunning(running) {
        $('fitTestIntro').hidden = running;
        $('fitTestPanel').hidden = !running;
        $('fitTestCancel').hidden = !running;
    }

    // bands: Indizes in TEST_BANDS
    async function start(bands) {
        const result = await runTest(createTest(bands.map(band => {
            const { freq } = TEST_BANDS[band];
            return { label: formatFreq(freq), signal: { type: 'band', freq }, ...hearingRange(data.room.bandOffsets[band]) };
        })), setRunning);
        if (!result) return;

        // Nur die getesteten Frequenzen ersetzen, der Rest bleibt
        const thresholds = data.hearing ? [...data.hearing.thresholds] : [];
        bands.forEach((band, i) => { thresholds[band] = result[i]; });
        data.save('hearing', { thresholds });
        await complete('fitTest');
    }
    onClick('fitTestStart', () => start(HEARING_TEST.order));

    return {
        show() {
            setRunning(false);
            const tested = isDone('fitTest');
            $('fitRepeat').hidden = !tested;
            $('fitTestStart').textContent = tested ? 'Alle Frequenzen testen' : 'Hörtest starten';
        }
    };
}
