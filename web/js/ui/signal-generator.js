// -------------------------------------
// Darstellung: Testsignale in der Diagnose-Karte. Jede Zeile ist ein Signal (Art, Frequenz, Lautstärke, an/aus),
// alle laufen gleichzeitig auf DIESEM Gerät (services/signal-generator.js). Geht ohne Bluetooth-Verbindung.
// -------------------------------------

import { FILTER_SLIDERS, GENERATOR, TEST_BANDS } from '../config.js';
import { $, setStatus } from './dom.js';
import { createSignalGenerator } from '../services/signal-generator.js';
import { clamp, formatCompact, formatDe, parseNumber } from '../logic/numbers.js';
import { SIGNAL_TYPES, sumSignals } from '../logic/signals.js';
import { positionToValue, SLIDER_STEPS, valueToPosition } from '../logic/slider-scale.js';
import { PREF_KEYS, preferences } from '../state/preferences.js';

const FREQ = FILTER_SLIDERS.freq;
const HASH = '#testsignale'; // öffnet die Seite gleich bei den Testsignalen

export function initSignalGenerator() {
    const generator = createSignalGenerator();
    const list = $('signalList');
    let nextId = 1;
    let rows = []; // { id, signal: { type, freq, level }, on, element, show }

    const save = () => preferences.set(PREF_KEYS.testSignals, rows.map(row => row.signal)); // an/aus nicht: nach dem Laden ist es still

    function renderSummary() {
        const active = rows.filter(row => row.on);
        $('signalStopAll').disabled = active.length === 0;
        $('signalAddTone').disabled = $('signalAddNoise').disabled = rows.length >= GENERATOR.maxSignals;
        if (active.length === 0) {
            setStatus('signalStatus', '', 'info');
            return;
        }
        const { rmsDb, clipping } = sumSignals(active.map(row => row.signal));
        const text = `${active.length === 1 ? '1 Signal läuft' : `${active.length} Signale laufen`}, zusammen ${formatDe(rmsDb)} dBFS.`;
        setStatus('signalStatus', clipping ? `${text} Das übersteuert: bitte einzelne Signale leiser stellen.` : text, clipping ? 'error' : 'info');
    }

    function setOn(row, on) {
        row.on = on;
        if (on) generator.play(row.id, row.signal);
        else generator.stop(row.id);
        row.show();
        renderSummary();
    }

    function change(row, patch) {
        Object.assign(row.signal, patch);
        if (row.on) generator.play(row.id, row.signal);
        row.show();
        renderSummary();
        save();
    }

    function remove(row) {
        generator.stop(row.id);
        row.element.remove();
        rows = rows.filter(other => other !== row);
        renderSummary();
        save();
    }

    function add(signal) {
        const element = $('signalTemplate').content.firstElementChild.cloneNode(true);
        const part = role => element.querySelector(`[data-role="${role}"]`);
        const row = { id: nextId++, signal: { ...signal }, on: false, element };
        const [onSwitch, type, freqRow, freqSlider, freq, levelSlider, level] =
            ['on', 'type', 'freqRow', 'freqSlider', 'freq', 'levelSlider', 'level'].map(part);

        Object.entries(SIGNAL_TYPES).forEach(([value, { label }]) => type.add(new Option(label, value)));
        freqSlider.max = SLIDER_STEPS;
        levelSlider.min = GENERATOR.levelMinDb;
        levelSlider.max = GENERATOR.levelMaxDb;

        row.show = () => {
            const { type: kind, freq: hz, level: db } = row.signal;
            element.classList.toggle('is-on', row.on);
            onSwitch.checked = row.on;
            type.value = kind;
            freqRow.hidden = !SIGNAL_TYPES[kind].hasFreq;
            freqSlider.value = valueToPosition(hz, FREQ);
            levelSlider.value = db;
            if (document.activeElement !== freq) freq.value = formatCompact(hz);
            if (document.activeElement !== level) level.value = formatCompact(db);
        };

        onSwitch.addEventListener('change', () => setOn(row, onSwitch.checked));
        type.addEventListener('change', () => change(row, { type: type.value }));
        freqSlider.addEventListener('input', () => change(row, { freq: positionToValue(Number(freqSlider.value), FREQ) }));
        levelSlider.addEventListener('input', () => change(row, { level: Number(levelSlider.value) }));
        // Genaue Eingabe: ungültiges verwerfen, sonst auf den erlaubten Bereich begrenzen
        const onInput = (input, key, min, max) => input.addEventListener('change', () => {
            const value = parseNumber(input.value);
            input.blur();
            change(row, value === null ? {} : { [key]: clamp(value, min, max) });
        });
        onInput(freq, 'freq', FREQ.min, FREQ.max);
        onInput(level, 'level', GENERATOR.levelMinDb, GENERATOR.levelMaxDb);
        part('remove').addEventListener('click', () => remove(row));

        rows.push(row);
        list.appendChild(element);
        row.show();
        return row;
    }

    function addFromButton(type) {
        // Neue Signale liegen auf dem nächsten Band der Diagnose, das noch nicht benutzt wird
        const used = rows.map(row => row.signal.freq);
        const band = TEST_BANDS.find(({ freq }) => !used.includes(freq)) || TEST_BANDS[2];
        add({ type, freq: band.freq, level: GENERATOR.levelStartDb });
        renderSummary();
        save();
    }
    $('signalAddTone').addEventListener('click', () => addFromButton('sine'));
    $('signalAddNoise').addEventListener('click', () => addFromButton('band'));
    $('signalAllBands').addEventListener('click', () => {
        [...rows].forEach(remove);
        TEST_BANDS.forEach(({ freq }) => setOn(add({ type: 'sine', freq, level: GENERATOR.levelStartDb }), true));
        save();
    });
    $('signalStopAll').addEventListener('click', () => {
        generator.stopAll();
        rows.forEach(row => { row.on = false; row.show(); });
        renderSummary();
    });

    const channelButtons = [...document.querySelectorAll('[data-signal-channel]')];
    channelButtons.forEach(button => button.addEventListener('click', () => {
        generator.setChannel(button.dataset.signalChannel);
        channelButtons.forEach(other => {
            other.classList.toggle('active', other === button);
            other.setAttribute('aria-pressed', String(other === button));
        });
    }));

    // --- Startzustand ---
    const saved = preferences.get(PREF_KEYS.testSignals, null);
    const valid = Array.isArray(saved) ? saved.filter(signal => signal && SIGNAL_TYPES[signal.type]) : [];
    (valid.length ? valid.slice(0, GENERATOR.maxSignals) : [{ type: 'sine', freq: 1000, level: GENERATOR.levelStartDb }]).forEach(({ type, freq, level }) => add({
        type,
        freq: clamp(Number(freq) || 1000, FREQ.min, FREQ.max),
        level: clamp(Number.isFinite(level) ? level : GENERATOR.levelStartDb, GENERATOR.levelMinDb, GENERATOR.levelMaxDb)
    }));
    renderSummary();

    const link = $('signalLink');
    link.href = HASH;
    link.textContent = location.origin + location.pathname + HASH;
    if (location.hash === HASH) {
        $('signalArea').open = true;
        requestAnimationFrame(() => { // erst wenn initCollapsible() gelaufen ist
            const card = $('signalArea').closest('[data-collapsible]');
            if (card.classList.contains('is-collapsed')) card.querySelector('.collapse-btn').click();
            $('signalArea').scrollIntoView({ behavior: 'instant' });
        });
    }
}
