// -------------------------------------
// Darstellung: Pre Gain und Post Gain (Slider + Textfeld + Senden)
// -------------------------------------

import { $, linkSliderAndInput, runCommand, sendOnEnter, setStatus } from './dom.js';
import { validateGain } from '../logic/validation.js';

export function initGains({ api, store }) {
    const gains = [
        { name: 'Pre', which: 'pre', settingsKey: 'preGain' },
        { name: 'Post', which: 'post', settingsKey: 'postGain' }
    ];

    gains.forEach(({ name, which }) => {
        const slider = $(`gain${name}Slider`);
        const input = $(`gain${name}Input`);
        const button = $(`gain${name}Send`);
        const statusId = `outputGain${name}`;

        linkSliderAndInput(slider, input, () => button.click());
        sendOnEnter(input, button);

        button.addEventListener('click', () => {
            const text = input.value === '' ? slider.value : input.value;
            const { value, error } = validateGain(text);
            if (error) {
                setStatus(statusId, error, 'error');
                return;
            }
            input.value = text;
            runCommand(statusId, () => api.setGain(which, value));
        });
    });

    // gespeicherte Werte vom ESP32 eintragen
    store.subscribe(({ settings }) => {
        if (!settings) return;
        gains.forEach(({ name, settingsKey }) => {
            $(`gain${name}Input`).value = settings[settingsKey];
            $(`gain${name}Slider`).value = settings[settingsKey];
        });
    }, ['settings']);
}
