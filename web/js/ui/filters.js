// -------------------------------------
// Darstellung: Filter 1 ... FILTER_COUNT (Karten aus dem Template #filterTemplate) und
// die Sprung-Chips F1 ... F8 in der Navigation.
// Frequenz, Gain und Q je per Slider; das kleine Feld daneben zeigt den Wert und nimmt genaue Eingaben an.
// Gesendet wird beim Loslassen des Sliders bzw. nach einer Eingabe.
// -------------------------------------

import { FILTER_COUNT, FILTER_DEFAULTS, FILTER_SLIDERS, FILTER_TYPE } from '../config.js';
import { $, runCommand, setStatus } from './dom.js';
import { formatCompact, formatDbChange, formatFreq, parseNumber } from '../logic/numbers.js';
import { positionToValue, SLIDER_STEPS, valueToPosition } from '../logic/slider-scale.js';
import { validateFilter } from '../logic/validation.js';

const KEYS = ['freq', 'gain', 'q'];

export function initFilters({ api, store }) {
    const template = $('filterTemplate');
    const grid = $('filterGrid');
    const chipPost = $('chipPost');
    const filters = []; // je Filter: { card, chip, parts }

    for (let n = 1; n <= FILTER_COUNT; n++) {
        const card = template.content.firstElementChild.cloneNode(true);
        card.id = `filterCard${n}`;

        // IDs für Labels (Zugänglichkeit) und Tests, z. B. freqFilter1, freqSliderFilter1
        const parts = {};
        card.querySelectorAll('[data-role]').forEach(element => {
            parts[element.dataset.role] = element;
            element.id = `${element.dataset.role}Filter${n}`;
        });
        parts.title.textContent = `Filter ${n}`;
        grid.appendChild(card);

        const chip = document.createElement('a');
        chip.href = `#filterCard${n}`;
        chip.className = 'chip';
        chip.id = `chipFilter${n}`;
        chip.textContent = `F${n}`;
        chipPost.before(chip);

        const filter = { card, chip, parts };
        filters.push(filter);

        KEYS.forEach(key => {
            const slider = parts[`${key}Slider`];
            const input = parts[key];
            slider.max = SLIDER_STEPS;
            parts[`${key}Label`].htmlFor = slider.id;
            slider.addEventListener('input', () => {
                input.value = formatCompact(positionToValue(Number(slider.value), FILTER_SLIDERS[key]));
                showSummary(filter);
            });
            slider.addEventListener('change', () => sendFilter(n, filter));
            input.addEventListener('change', () => { // Enter oder Feld verlassen
                showSlider(filter, key);
                showSummary(filter);
                sendFilter(n, filter);
            });
        });
        parts.bypass.addEventListener('click', () => toggleBypass(n, filter));
        showValues(filter, FILTER_DEFAULTS[n - 1]);
        showBypass(filter, false);
    }

    function showSlider({ parts }, key) {
        const value = parseNumber(parts[key].value);
        if (value === null) return;
        const slider = parts[`${key}Slider`];
        slider.value = valueToPosition(value, FILTER_SLIDERS[key]);
        slider.setAttribute('aria-valuetext', parts[key].value);
    }

    // Kurzfassung in der Überschrift, sichtbar wenn die Karte eingeklappt ist
    function showSummary({ parts }) {
        const freq = parseNumber(parts.freq.value);
        const gain = parseNumber(parts.gain.value);
        parts.summary.textContent = freq === null || gain === null ? '' : `${formatFreq(freq)} · ${formatDbChange(gain)}`;
    }

    function showValues(filter, values) {
        KEYS.forEach(key => {
            filter.parts[key].value = String(values[key]).replace('.', ',');
            showSlider(filter, key);
        });
        showSummary(filter);
    }

    // Bypass-Zustand in Knopf, Karte und Sprung-Chip anzeigen
    function showBypass({ card, chip, parts }, bypassed) {
        parts.bypass.classList.toggle('active', bypassed);
        parts.bypass.textContent = bypassed ? 'Bypassed' : 'Bypass';
        card.classList.toggle('is-bypassed', bypassed);
        chip.classList.toggle('is-bypassed', bypassed);
    }

    function sendFilter(n, filter) {
        const { parts } = filter;
        const { value, error } = validateFilter({ freq: parts.freq.value, gain: parts.gain.value, q: parts.q.value });
        if (error) {
            setStatus(parts.output, error, 'error');
            return;
        }
        runCommand(parts.output.id, () => api.setFilter(n, { ...value, type: FILTER_TYPE }));
        showBypass(filter, false); // neue Werte heben den Bypass auf (die Firmware macht das ebenso)
    }

    function toggleBypass(n, filter) {
        const bypassed = !filter.parts.bypass.classList.contains('active');
        showBypass(filter, bypassed);
        runCommand(filter.parts.output.id, () => api.setFilterBypass(n, bypassed));
    }

    // gespeicherte Werte vom ESP32 eintragen: { configured, freq, gain, q, bypass }
    store.subscribe(({ settings }) => {
        if (!settings) return;
        settings.filters.slice(0, FILTER_COUNT).forEach((saved, i) => {
            // nicht eingestellt (z. B. nach dem Zurücksetzen): neutrale Startwerte zeigen
            showValues(filters[i], saved.configured ? saved : FILTER_DEFAULTS[i]);
            showBypass(filters[i], saved.bypass === 1);
        });
    }, ['settings']);

    return {
        // Sprung-Chips der Filter (für den Diagnose-Bypass)
        chips: () => filters.map(f => f.chip)
    };
}
