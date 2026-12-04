// -------------------------------------
// Darstellung: Lautstärke von Tönen per Regler einstellen (Vorlage #fitSliderTemplate).
// Benutzt für das Rauschen, den Hörtest und "Laut". Ablauf und Töne: services/slider-test.js
// -------------------------------------

import { SLIDER_TEST } from '../config.js';
import { $ } from './dom.js';
import { createSliderTest } from '../services/slider-test.js';

// container: Element für den Regler; texts: { hint, ok, atMax }
// Liefert createTest(tones): Test für runTest() in ui/fitting.js; tones wie in services/slider-test.js, dazu label
export function createSliderPanel({ api, container, texts }) {
    const panel = $('fitSliderTemplate').content.firstElementChild.cloneNode(true);
    const [chipRow, title, hint, slider, softer, louder, ok, atMax] =
        ['bands', 'title', 'hint', 'level', 'softer', 'louder', 'ok', 'atMax'].map(role => panel.querySelector(`[data-role="${role}"]`));
    hint.innerHTML = texts.hint;
    ok.textContent = texts.ok;
    atMax.textContent = texts.atMax;
    container.appendChild(panel);

    let test = null;

    function showLevel(touched) {
        const percent = Math.round((slider.value - slider.min) / (slider.max - slider.min) * 100);
        slider.setAttribute('aria-valuetext', `${percent} Prozent`);
        ok.disabled = !touched; // nicht versehentlich weiter, ohne etwas eingestellt zu haben
        atMax.hidden = slider.value !== slider.max;
    }
    function changeLevel(value) {
        slider.value = value;
        showLevel(true);
        test.setLevel(Number(slider.value));
    }
    slider.addEventListener('input', () => changeLevel(slider.value));
    softer.addEventListener('click', () => changeLevel(Number(slider.value) - SLIDER_TEST.buttonStepDb));
    louder.addEventListener('click', () => changeLevel(Number(slider.value) + SLIDER_TEST.buttonStepDb));
    ok.addEventListener('click', () => test.confirm());
    atMax.addEventListener('click', () => test.confirm(true));

    return function createTest(tones) {
        // Je Ton ein Knopf, um zurückzuspringen
        const chips = tones.map(({ label }, index) => {
            const chip = document.createElement('button');
            chip.type = 'button';
            chip.className = 'fit-band';
            chip.textContent = label;
            chip.addEventListener('click', () => test.goTo(index));
            return chip;
        });
        chipRow.replaceChildren(...chips);
        chipRow.hidden = tones.length === 1;

        test = createSliderTest({
            api, tones,
            onTone({ index, level, min, max, touched, confirmed }) {
                title.textContent = (tones.length > 1 ? `Ton ${index + 1} von ${tones.length}: ` : '') + tones[index].label;
                slider.min = min;
                slider.max = max;
                slider.value = level;
                showLevel(touched);
                chips.forEach((chip, i) => {
                    chip.classList.toggle('active', i === index);
                    chip.classList.toggle('done', confirmed.has(i));
                });
            }
        });
        return test;
    };
}
