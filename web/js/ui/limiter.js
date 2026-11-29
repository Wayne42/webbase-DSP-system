// -------------------------------------
// Darstellung: Limiter (Schalter + Grenze in dBFS, nach Kalibrierung zusätzlich dB SPL)
// -------------------------------------

import { $, linkSliderAndInput, runCommand, sendOnEnter, setStatus } from './dom.js';
import { validateLimiterThreshold } from '../logic/validation.js';
import { dbfsToSpl } from '../logic/levels.js';
import { isValidNumber, parseNumber } from '../logic/numbers.js';

export function initLimiter({ api, store }) {
    const checkbox = $('limiterEnabled');
    const controls = $('limiterControls');
    const slider = $('limiterSlider');
    const input = $('limiterInput');
    const button = $('limiterSend');
    const chip = $('chipLimiter');
    const splText = $('limiterSpl');
    const statusId = 'outputLimiter';

    // Aus-Zustand: Grenze ausgegraut, Chip durchgestrichen
    function showEnabled(enabled) {
        controls.classList.toggle('is-off', !enabled);
        chip.classList.toggle('is-bypassed', !enabled);
        slider.disabled = !enabled;
        input.disabled = !enabled;
        button.disabled = !enabled;
    }

    function showSpl() {
        const spl = dbfsToSpl(parseNumber(input.value), store.get().calibration);
        splText.textContent = spl === null ? '' : `Grenze am Hörplatz ≈ ${Math.round(spl)} dB SPL (Spitzenpegel)`;
    }

    function send() {
        let text = input.value === '' ? slider.value : input.value;
        // Beim Ausschalten zählt die Grenze nicht -> ungültige Eingabe soll das Abschalten nicht blockieren
        if (!checkbox.checked && !isValidNumber(text)) text = slider.value;
        const { value, error } = validateLimiterThreshold(text);
        if (error) {
            setStatus(statusId, error, 'error');
            return;
        }
        input.value = text;
        runCommand(statusId, () => api.setLimiter({ enabled: checkbox.checked, threshold: value }));
    }

    linkSliderAndInput(slider, input, send);
    sendOnEnter(input, button);
    slider.addEventListener('input', showSpl);
    input.addEventListener('input', showSpl);
    button.addEventListener('click', send);
    checkbox.addEventListener('change', () => {
        showEnabled(checkbox.checked);
        send();
    });
    showEnabled(checkbox.checked);

    // gespeicherte Werte vom ESP32 eintragen: { enabled, threshold }
    store.subscribe(({ settings }) => {
        if (!settings) return;
        checkbox.checked = settings.limiter.enabled !== false;
        input.value = settings.limiter.threshold;
        slider.value = settings.limiter.threshold;
        showEnabled(checkbox.checked);
        showSpl();
    }, ['settings']);
    store.subscribe(showSpl, ['calibration']);
}
