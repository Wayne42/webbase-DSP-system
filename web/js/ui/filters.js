// -------------------------------------
// Darstellung: Filter 1 ... FILTER_COUNT (Karten aus dem Template #filterTemplate) und
// die Sprung-Chips F1 ... F8 in der Navigation
// -------------------------------------

import { FILTER_COUNT, FILTER_TYPE } from '../config.js';
import { $, runCommand, sendOnEnter, setStatus } from './dom.js';
import { validateFilter } from '../logic/validation.js';

export function initFilters({ api, store }) {
    const template = $('filterTemplate');
    const grid = $('filterGrid');
    const chipPost = $('chipPost');
    const filters = []; // je Filter: { card, chip, parts }

    for (let n = 1; n <= FILTER_COUNT; n++) {
        const card = template.content.firstElementChild.cloneNode(true);
        const part = role => card.querySelector(`[data-role="${role}"]`);
        card.id = `filterCard${n}`;
        part('title').textContent = `Filter ${n}`;

        // IDs für Labels (Zugänglichkeit) und Tests
        const parts = {};
        for (const role of ['bypass', 'type', 'freq', 'gain', 'q', 'send', 'output']) {
            parts[role] = part(role);
            parts[role].id = `${role}Filter${n}`;
        }
        part('typeLabel').htmlFor = parts.type.id;
        part('freqLabel').htmlFor = parts.freq.id;
        part('gainLabel').htmlFor = parts.gain.id;
        part('qLabel').htmlFor = parts.q.id;
        grid.appendChild(card);

        const chip = document.createElement('a');
        chip.href = `#filterCard${n}`;
        chip.className = 'chip';
        chip.id = `chipFilter${n}`;
        chip.textContent = `F${n}`;
        chipPost.before(chip);

        const filter = { card, chip, parts };
        filters.push(filter);

        [parts.freq, parts.gain, parts.q].forEach(input => sendOnEnter(input, parts.send));
        parts.send.addEventListener('click', () => sendFilter(n, filter));
        parts.bypass.addEventListener('click', () => toggleBypass(n, filter));
        showBypass(filter, false);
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
        runCommand(parts.output.id, () => api.setFilter(n, { ...value, type: parts.type.value || FILTER_TYPE }));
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
            const filter = filters[i];
            // nicht eingestellt (z. B. nach dem Zurücksetzen): Felder leer, es gelten die Platzhalter
            ['freq', 'gain', 'q'].forEach(key => { filter.parts[key].value = saved.configured ? saved[key] : ''; });
            showBypass(filter, saved.bypass === 1);
        });
    }, ['settings']);

    return {
        // Sprung-Chips der Filter (für den Diagnose-Bypass)
        chips: () => filters.map(f => f.chip)
    };
}
