// -------------------------------------
// Darstellung: Lautstärke je Frequenz per Regler einstellen (Vorlage #fitSliderTemplate).
// Benutzt im Hörtest ("gerade noch hörbar") und bei der Obergrenze ("laut, aber angenehm").
// Ablauf und Töne: services/slider-test.js
// -------------------------------------

import { SLIDER_TEST, TEST_BANDS } from '../config.js';
import { $ } from './dom.js';
import { formatFreq } from '../logic/numbers.js';

// container: Element für den Regler; texts: { hint, ok, atMax }; bands: Indizes in TEST_BANDS, je einer ein Knopf
export function createSliderPanel({ container, texts, bands }) {
    const panel = $('fitSliderTemplate').content.firstElementChild.cloneNode(true);
    const part = role => panel.querySelector(`[data-role="${role}"]`);
    const [chipRow, title, hint, level, softer, louder, ok, atMax] =
        ['bands', 'title', 'hint', 'level', 'softer', 'louder', 'ok', 'atMax'].map(part);
    hint.innerHTML = texts.hint;
    ok.textContent = texts.ok;
    atMax.textContent = texts.atMax;
    container.appendChild(panel);

    let test = null;
    const chips = new Map(bands.map(band => {
        const chip = document.createElement('button');
        chip.type = 'button';
        chip.className = 'fit-band';
        chip.textContent = formatFreq(TEST_BANDS[band].freq);
        chip.addEventListener('click', () => { if (test) test.goTo(band); });
        chipRow.appendChild(chip);
        return [band, chip];
    }));

    function showLevel(touched) {
        const percent = Math.round((level.value - level.min) / (level.max - level.min) * 100);
        level.setAttribute('aria-valuetext', `${percent} Prozent`);
        ok.disabled = !touched; // nicht versehentlich weiter, ohne etwas eingestellt zu haben
        atMax.hidden = level.value !== level.max;
    }
    function changeLevel(value) {
        level.value = value;
        showLevel(true);
        if (test) test.setLevel(Number(level.value));
    }
    level.addEventListener('input', () => changeLevel(level.value));
    softer.addEventListener('click', () => changeLevel(Number(level.value) - SLIDER_TEST.buttonStepDb));
    louder.addEventListener('click', () => changeLevel(Number(level.value) + SLIDER_TEST.buttonStepDb));
    ok.addEventListener('click', () => { if (test) test.confirm(); });
    atMax.addEventListener('click', () => { if (test) test.confirm(true); });

    return {
        // Test, den der Regler steuert (null = keiner)
        connect(newTest) { test = newTest; },

        // Anzeige auf ein Band umstellen (Werte aus createSliderTest: onBand), total = Anzahl der Bänder im Test
        showBand({ band, number, level: value, min, max, touched, confirmed }, total) {
            chipRow.hidden = total === 1;
            title.textContent = (total > 1 ? `Ton ${number} von ${total}: ` : '') + formatFreq(TEST_BANDS[band].freq);
            level.min = min;
            level.max = max;
            level.value = value;
            showLevel(touched);
            chips.forEach((chip, i) => {
                chip.classList.toggle('active', i === band);
                chip.classList.toggle('done', confirmed.has(i));
            });
        }
    };
}
