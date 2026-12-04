// -------------------------------------
// Darstellung: Schritt "Hörtest" der Ansicht "Kalibrierung & Hörtest"
//   Modus 'button': kurze Töne, großer Knopf "Ich höre etwas"   (services/threshold-test.js)
//   Modus 'slider': Lautstärke je Frequenz selbst einstellen    (services/slider-test.js)
// Beide Modi gehen für alle Frequenzen oder für eine einzelne.
// -------------------------------------

import { HEARING_TEST, TEST_BANDS } from '../config.js';
import { $ } from './dom.js';
import { createSliderTest } from '../services/slider-test.js';
import { createThresholdTest } from '../services/threshold-test.js';
import { testRange } from '../logic/hearing-test.js';
import { formatFreq } from '../logic/numbers.js';
import { PREF_KEYS, preferences } from '../state/preferences.js';
import { createSliderPanel } from './slider-panel.js';

// onClick(Element, Aktion): Knopf mit Fehleranzeige; runTest(test, setRunning): führt einen Test aus
// getRoom(), getThresholds(): aktuelle Messwerte (oder null); onResult(Ergebnis): Werte der getesteten Frequenzen
export function initHearingStep({ api, onClick, runTest, setPressed, getRoom, getThresholds, onResult }) {
    let mode = preferences.get(PREF_KEYS.fittingMode, 'button') === 'slider' ? 'slider' : 'button';
    const modeButtons = [...document.querySelectorAll('[data-test-mode]')];
    const panel = createSliderPanel({
        container: $('fitTestSliderArea'), bands: TEST_BANDS.map((_, i) => i),
        texts: {
            hint: 'Schieb den Regler langsam nach rechts, bis du den Ton hörst. Dann wieder etwas zurück, bis du ihn ' +
                '<strong>gerade noch</strong> hörst.',
            ok: 'Gerade noch hörbar',
            atMax: 'Ich höre auch so nichts'
        }
    });

    function showMode() {
        setPressed(modeButtons, button => button.dataset.testMode === mode);
        $('fitTestHintButton').hidden = mode !== 'button';
        $('fitTestHintSlider').hidden = mode !== 'slider';
    }
    modeButtons.forEach(button => button.addEventListener('click', () => {
        mode = button.dataset.testMode;
        preferences.set(PREF_KEYS.fittingMode, mode);
        showMode();
    }));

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
        $('fitTestButtonArea').hidden = !running || mode !== 'button';
        $('fitTestSliderArea').hidden = !running || mode !== 'slider';
        $('fitTestCancel').hidden = !running;
        $('fitTestBar').style.width = '0%';
    }

    function show() {
        showMode();
        setRunning(false);
        const complete = !!getThresholds();
        $('fitRepeat').hidden = !complete;
        $('fitTestStart').textContent = complete ? 'Alle Frequenzen testen' : 'Hörtest starten';
    }

    // bands: Indizes in TEST_BANDS
    async function start(bands) {
        const { bandOffsets } = getRoom();
        let test;
        if (mode === 'slider') {
            test = createSliderTest({
                api, bands,
                getRange: band => {
                    const { min, max } = testRange(bandOffsets[band]);
                    return { min, max, start: min }; // unhörbar anfangen
                },
                onBand: state => panel.showBand(state, bands.length)
            });
            panel.connect(test);
        } else {
            test = createThresholdTest({
                api, bandOffsets, order: bands,
                onProgress: part => { $('fitTestBar').style.width = `${Math.round(part * 100)}%`; }
            });
        }
        const result = await runTest(test, setRunning).finally(() => panel.connect(null));
        if (result) await onResult(result);
    }
    // Reihenfolge wie beim Knopf-Modus, aber ohne die Kontrolle am Ende
    onClick($('fitTestStart'), () => start(mode === 'slider' ? [...new Set(HEARING_TEST.order)] : HEARING_TEST.order));

    return { show };
}
