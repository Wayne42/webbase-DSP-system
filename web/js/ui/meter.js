// -------------------------------------
// Darstellung: Ausgangspegel (LEDs L/R, dB SPL) und Schalter "Live-Messwerte"
// -------------------------------------

import { $ } from './dom.js';
import { formatRaw } from '../logic/numbers.js';
import { dbfsToSpl, ledColor, sumLevelsDb } from '../logic/levels.js';

export function initMeter({ store, actions }) {
    const liveSwitch = $('liveMeter');
    const channels = [
        { key: 'Left', text: $('channelSignalLedL'), raw: $('rawLedL'), led: $('signalLedL') },
        { key: 'Right', text: $('channelSignalLedR'), raw: $('rawLedR'), led: $('signalLedR') }
    ];
    const splText = $('meterSpl');

    liveSwitch.addEventListener('change', () => actions.setLiveMeter(liveSwitch.checked));

    function showLevel({ text, led }, level) {
        text.textContent = Number.isFinite(level) ? `${level.toFixed(1)} dBFS` : 'unter -72 dBFS'; // kleinster Wert des Blocks, siehe dsp-levels.js
        const color = ledColor(level);
        led.className = color ? `led ${color}` : 'led';
    }

    function render({ liveMeter, meter, calibration }) {
        liveSwitch.checked = liveMeter;
        $('liveMeterHint').hidden = liveMeter;

        if (!liveMeter || !meter) {
            channels.forEach(({ text, raw, led }) => { text.textContent = '–'; raw.textContent = ''; led.className = 'led'; });
            splText.textContent = '';
            return;
        }
        channels.forEach(channel => {
            showLevel(channel, Number(meter[channel.key]));
            channel.raw.textContent = `roh ${formatRaw(meter.raw[channel.key])}`;
        });
        const spl = dbfsToSpl(sumLevelsDb(meter.Left, meter.Right), calibration);
        splText.textContent = spl === null ? '' : `Am Hörplatz ≈ ${Math.round(spl)} dB SPL (L+R)`;
    }

    store.subscribe(render, ['liveMeter', 'meter', 'calibration']);
    render(store.get());
}
