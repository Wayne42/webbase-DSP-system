// -------------------------------------
// Darstellung: Schritt "Hörtest" der Ansicht "Kalibrierung & Hörtest"
//   Modus 'button': kurze Töne, großer Knopf "Ich höre etwas"   (services/threshold-test.js)
//   Modus 'slider': Lautstärke je Frequenz selbst einstellen    (services/slider-test.js)
// Beide Modi gehen für alle Frequenzen oder für eine einzelne.
// -------------------------------------

import { HEARING_TEST, SLIDER_TEST, TEST_BANDS } from '../config.js';
import { $ } from './dom.js';
import { createSliderTest } from '../services/slider-test.js';
import { createThresholdTest } from '../services/threshold-test.js';
import { formatFreq } from '../logic/numbers.js';
import { PREF_KEYS, preferences } from '../state/preferences.js';

// onClick(Element, Aktion): Knopf mit Fehleranzeige; runTest(test, setRunning): führt einen Test aus
// getRoom(), getThresholds(): aktuelle Messwerte (oder null); onResult(Ergebnis): Werte der getesteten Frequenzen
export function initHearingStep({ api, onClick, runTest, setPressed, getRoom, getThresholds, onResult }) {
    let mode = preferences.get(PREF_KEYS.fittingMode, 'button') === 'slider' ? 'slider' : 'button';
    let sliderTest = null;

    const modeButtons = [...document.querySelectorAll('[data-test-mode]')];
    const level = $('fitLevel');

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

    // Eine Reihe Knöpfe, je Frequenz einer
    function createBandChips(container) {
        return TEST_BANDS.map(({ freq }) => {
            const chip = document.createElement('button');
            chip.type = 'button';
            chip.className = 'fit-band';
            chip.textContent = formatFreq(freq);
            container.appendChild(chip);
            return chip;
        });
    }
    const repeatChips = createBandChips($('fitRepeatBands'));
    const sliderChips = createBandChips($('fitSliderBands'));
    repeatChips.forEach((chip, band) => onClick(chip, () => start([band])));
    sliderChips.forEach((chip, band) => chip.addEventListener('click', () => { if (sliderTest) sliderTest.goTo(band); }));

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
            $('fitSliderBands').hidden = bands.length === 1;
            test = createSliderTest({ api, bandOffsets, bands, onBand: state => showSliderBand(state, bands) });
            sliderTest = test;
        } else {
            test = createThresholdTest({
                api, bandOffsets, order: bands,
                onProgress: part => { $('fitTestBar').style.width = `${Math.round(part * 100)}%`; }
            });
        }
        const result = await runTest(test, setRunning).finally(() => { sliderTest = null; });
        if (result) await onResult(result);
    }
    // Reihenfolge wie beim Knopf-Modus, aber ohne die Kontrolle am Ende
    onClick($('fitTestStart'), () => start(mode === 'slider' ? [...new Set(HEARING_TEST.order)] : HEARING_TEST.order));

    // --- Modus 'slider' ---
    function showSliderBand({ band, number, level: value, min, max, touched, confirmed }, bands) {
        $('fitSliderTitle').textContent = (bands.length > 1 ? `Ton ${number} von ${bands.length}: ` : '') + formatFreq(TEST_BANDS[band].freq);
        level.min = min;
        level.max = max;
        level.value = value;
        showLevelState(touched);
        sliderChips.forEach((chip, i) => {
            chip.classList.toggle('active', i === band);
            chip.classList.toggle('done', confirmed.has(i));
        });
    }
    function showLevelState(touched) {
        const percent = Math.round((level.value - level.min) / (level.max - level.min) * 100);
        level.setAttribute('aria-valuetext', `${percent} Prozent`);
        $('fitSliderOk').disabled = !touched; // nicht versehentlich mit unhörbarem Ton weiter
        $('fitSliderNotHeard').hidden = level.value !== level.max;
    }
    function changeLevel(value) {
        level.value = value;
        showLevelState(true);
        if (sliderTest) sliderTest.setLevel(Number(level.value));
    }
    level.addEventListener('input', () => changeLevel(level.value));
    $('fitSofter').addEventListener('click', () => changeLevel(Number(level.value) - SLIDER_TEST.buttonStepDb));
    $('fitLouder').addEventListener('click', () => changeLevel(Number(level.value) + SLIDER_TEST.buttonStepDb));
    $('fitSliderOk').addEventListener('click', () => { if (sliderTest) sliderTest.confirm(); });
    $('fitSliderNotHeard').addEventListener('click', () => { if (sliderTest) sliderTest.confirm(true); });

    return { show };
}
