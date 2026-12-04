// -------------------------------------
// Darstellung: Schritt "Ergebnis": aus den Messwerten die Einstellungen berechnen, senden, erklären und vergleichen
// Rechnung: logic/fitting.js, Senden: services/fitting-sender.js, Begründungen: ui/fitting-explanation.js
// -------------------------------------

import { FITTING, TEST_BANDS } from '../config.js';
import { $, setPressed } from './dom.js';
import { computeDynamics, computeEq, computeHearing, computePreGain } from '../logic/fitting.js';
import { formatDbChange, formatFreq } from '../logic/numbers.js';
import { combineRaw } from '../logic/rta.js';
import { PREF_KEYS, preferences } from '../state/preferences.js';
import { createBoostChart } from './charts/boost-chart.js';
import { createLiveLevels } from './charts/live-levels.js';
import { explainFitting } from './fitting-explanation.js';

// Textbaustein aus einem <template> füllen: values = { data-role: Text }
function fromTemplate(id, values) {
    const element = $(id).content.firstElementChild.cloneNode(true);
    Object.entries(values).forEach(([role, text]) => {
        const part = element.querySelector(`[data-role="${role}"]`);
        if (part) part.textContent = text;
    });
    return element;
}

export function initResultStep({ store, actions, data, sender, onClick, status, fail }) {
    let strength = preferences.get(PREF_KEYS.fittingStrength, 'medium');
    if (!FITTING.strengths[strength]) strength = 'medium';
    let fitting = null; // { hearing, eq, dynamics, preGain, noise }

    // --- Berechnen, zeigen, senden ---
    const chart = createBoostChart({
        container: $('fitChart'), tooltip: $('fitTooltip'), card: $('fitCard'),
        tooltipText: i => {
            const { thresholdSpl, loss, masked, notHeard } = fitting.hearing[i];
            return `<strong>${formatFreq(TEST_BANDS[i].freq)}: ${formatDbChange(fitting.eq[i].boost)}</strong>` +
                `Hörschwelle: ${notHeard ? 'über ' : ''}${Math.round(thresholdSpl)} dB<br>` +
                (masked ? 'vom Raumgeräusch verdeckt' : `Hörverlust: ${Math.round(loss)} dB`);
        }
    });
    const strengthButtons = [...document.querySelectorAll('[data-strength]')];

    function render() {
        const { noise, room, hearing: test, loud, hiss } = data;
        const hearing = computeHearing({ ...room, thresholds: test.thresholds });
        const preGain = computePreGain(noise.level);
        const eq = computeEq(hearing, strength, preGain);
        const dynamics = computeDynamics(hearing, eq, room, preGain, { loud: loud.bands || null, hiss: hiss.bands ? hiss : null });
        fitting = { hearing, eq, dynamics, preGain, noise };

        setPressed(strengthButtons, button => button.dataset.strength === strength);
        chart.update(eq.map(band => band.boost));
        $('fitExplanation').replaceChildren(...explainFitting(fitting).map(({ title, purpose, rows }) => {
            const block = fromTemplate('fitExplanationTemplate', { title, purpose });
            block.querySelector('[data-role="rows"]').append(...rows.map(row => {
                const item = fromTemplate('fitRowTemplate', row);
                item.classList.toggle('is-neutral', row.neutral);
                return item;
            }));
            return block;
        }));
    }

    async function apply() {
        status('Wird eingestellt …', 'info');
        await sender.apply(fitting);
        status('✓ Eingestellt und auf dem ESP32 gespeichert', 'ok');
    }
    strengthButtons.forEach(button => button.addEventListener('click', () => {
        strength = button.dataset.strength;
        preferences.set(PREF_KEYS.fittingStrength, strength);
        render();
        apply().catch(fail);
    }));
    onClick('fitApply', apply);

    // --- Vergleich "ohne" / "mit" Anpassung ---
    const compareButtons = [...document.querySelectorAll('[data-compare]')];
    function showCompare() {
        const { pre, eq, comp, exp } = store.get().diagBypass;
        const without = pre && eq && comp && exp;
        setPressed(compareButtons, button => (button.dataset.compare === 'without') === without);
    }
    compareButtons.forEach(button => button.addEventListener('click', () => {
        sender.setBypassed(button.dataset.compare === 'without').catch(fail);
    }));
    store.subscribe(showCompare, ['diagBypass']);

    // --- Live-Diagramm vorher/nachher; abschaltbar, weil die laufende Abfrage ein leises Störgeräusch verursachen kann ---
    const levels = createLiveLevels({ raw: true, container: $('fitLiveChart'), tooltip: $('fitTooltip'), card: $('fitCard') });
    store.subscribe(({ rtaFreqs }) => { if (rtaFreqs && rtaFreqs.preL) levels.setFrequencies(rtaFreqs.preL); }, ['rtaFreqs']);
    const isLiveOn = () => preferences.get(PREF_KEYS.fittingLive, true) !== false;
    let stopWatching = null;
    function stop() {
        if (stopWatching) stopWatching();
        stopWatching = null;
    }
    function showLive() {
        stop();
        $('fitLiveArea').hidden = !isLiveOn();
        $('fitLiveToggle').textContent = isLiveOn() ? 'Live-Diagramm ausblenden' : 'Live-Diagramm einblenden';
        if (!isLiveOn()) return;
        levels.restart();
        stopWatching = actions.watchMeter(({ raw: { Rta } }) =>
            levels.update(combineRaw(Rta.preL, Rta.preR), combineRaw(Rta.postL, Rta.postR)));
    }
    $('fitLiveToggle').addEventListener('click', () => {
        preferences.set(PREF_KEYS.fittingLive, !isLiveOn());
        showLive();
    });

    return {
        show() {
            render();
            showCompare();
            showLive();
        },
        stop, // beim Verlassen des Schritts: keine Messwerte mehr abfragen
        apply
    };
}
