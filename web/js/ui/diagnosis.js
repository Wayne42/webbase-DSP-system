// -------------------------------------
// Darstellung: Diagnose-Karte: ein Diagramm mit dem Pegel pro Band vorher (Eingang) und nachher (Ausgang),
// Einheit dBFS oder dB am Hörplatz, Nutzen der Hörhilfe, Kanal L/R, Anzeige anhalten, Messtabelle
// -------------------------------------

import { BENEFIT } from '../config.js';
import { $, setStatus } from './dom.js';
import { computeBenefit } from '../logic/benefit.js';
import { bandOffsets } from '../logic/calibration.js';
import { checkFrequencies, combineChannels, computeRows } from '../logic/rta.js';
import { PREF_KEYS, preferences } from '../state/preferences.js';
import { renderCalibrationTable } from './calibration-table.js';
import { createLiveLevels } from './charts/live-levels.js';

export function initDiagnosis({ store }) {
    const card = $('sectionRta');
    const statusId = 'rtaStatus';

    let channel = preferences.get(PREF_KEYS.rtaChannel, 'L') === 'R' ? 'R' : 'L';
    let wantSpl = preferences.get(PREF_KEYS.rtaUnit, 'dbfs') === 'spl';
    let frozen = false;
    let slowRows = null; // stark geglättete Pegel für den Nutzen, damit die Zahlen ruhig stehen
    // dB am Hörplatz gibt es nur mit der Messtabelle; dort zählt, was aus beiden Lautsprechern zusammen ankommt
    const offsets = () => (wantSpl ? bandOffsets(store.get().calibration) : null);
    const chart = createLiveLevels({
        container: $('rtaChart'), tooltip: $('rtaTooltip'), card, title: () => (offsets() ? 'L+R' : `Kanal ${channel}`)
    });

    // --- Zeichnen aus dem Zustand (einmal je Messung, weil geglättet wird) ---
    function render() {
        const { liveMeter, meter, muted } = store.get();
        if (!liveMeter || !meter || !meter.Rta) {
            chart.clear();
            slowRows = null;
            renderBenefit();
            setStatus(statusId, liveMeter ? 'Warte auf Daten vom ESP32 …' : 'Live-Messwerte sind aus – oben bei „Ausgangspegel“ einschalten.', 'info');
            return;
        }
        const { Rta } = meter;
        const values = side => (offsets() ? combineChannels(Rta[`${side}L`], Rta[`${side}R`]) : Rta[`${side}${channel}`] || []);
        const pre = values('pre');
        const post = values('post');
        const rows = chart.update(pre, post, muted);
        slowRows = computeRows(pre, post, slowRows, muted, BENEFIT.smoothing);
        renderBenefit();
        if (muted) setStatus(statusId, 'Der Ausgang ist stumm geschaltet, deshalb fehlt „nachher“.', 'info');
        else if (rows.every(row => row.pre === null)) setStatus(statusId, 'Kein Eingangssignal. Die Linien erscheinen, sobald Musik läuft.', 'info');
        else setStatus(statusId, '', 'info');
    }
    store.subscribe(() => { if (!frozen) render(); }, ['meter', 'liveMeter', 'muted']);

    // --- Nutzen der Hörhilfe (nur in dB am Hörplatz und mit bekannter Hörschwelle) ---
    function renderBenefit() {
        const { hearing } = store.get();
        const toSpl = offsets();
        $('benefitArea').hidden = !toSpl;
        if (!toSpl) return;
        $('benefitMissing').hidden = !!hearing;
        $('benefitValues').hidden = !hearing;
        if (!hearing) return;
        const add = (value, i) => (value === null ? null : value + toSpl[i]);
        const result = slowRows && computeBenefit(slowRows.map((row, i) => ({ pre: add(row.pre, i), post: add(row.post, i) })), hearing);
        const percent = value => `${Math.round(value * 100)} %`;
        $('benefitWithout').textContent = result ? percent(result.without) : '–';
        $('benefitWith').textContent = result ? percent(result.with) : '–';
        const saved = result ? Math.round(result.savedDb) : 0;
        $('benefitSaved').textContent = result ? `${result.limited ? 'über ' : ''}${Math.abs(saved)} dB` : '–';
        $('benefitSavedLabel').textContent = saved < 0 ? 'musst du lauter stellen' : 'leiser stellen möglich';
        let text = 'Spiel etwas ab, am besten Sprache. Die Werte gelten für das, was gerade läuft.';
        if (result && saved > 0) text = `Ohne Hörhilfe müsstest du ${result.limited ? 'mehr als ' : 'etwa '}${saved} dB lauter drehen, um genauso viel zu hören.`;
        else if (result && saved < 0) text = `Mit diesen Einstellungen hörst du weniger als ohne. Es fehlen etwa ${-saved} dB, zum Beispiel am Verstärker.`;
        else if (result) text = 'Mit und ohne Hörhilfe hörst du gerade etwa gleich viel.';
        $('benefitText').textContent = text;
    }

    // --- Einheit und Messtabelle ---
    const unitButtons = [...card.querySelectorAll('[data-unit]')];
    const channelButtons = [...card.querySelectorAll('[data-channel]')];
    const setPressed = (buttons, isActive) => buttons.forEach(button => {
        button.classList.toggle('active', isActive(button));
        button.setAttribute('aria-pressed', String(isActive(button)));
    });

    // Nach jeder Änderung von Einheit, Kanal, Messtabelle oder Hörschwelle: nicht mit den alten Werten glätten
    function applyView() {
        const { calibration, hearing } = store.get();
        const toSpl = offsets();
        const available = !!bandOffsets(calibration);
        setPressed(unitButtons, button => (button.dataset.unit === 'spl') === !!toSpl);
        setPressed(channelButtons, button => button.dataset.channel === channel);
        unitButtons.forEach(button => { button.disabled = button.dataset.unit === 'spl' && !available; });
        $('rtaChannels').hidden = !!toSpl;
        $('rtaUnitMissing').hidden = available;
        $('rtaHint').textContent = toSpl
            ? `Lautstärke an deinem Platz in dB, „vorher“ heißt: ohne Hörhilfe.${hearing ? ' Gestrichelt: ab hier hörst du etwas.' : ''}`
            : 'Pegel in dBFS, unten je Band die Änderung in dB.';
        chart.setScale(toSpl, toSpl ? hearing : null);
        slowRows = null;
        render();

        $('calTableArea').hidden = !available;
        renderCalibrationTable($('calTable'), available ? calibration.table : null, hearing);
    }
    unitButtons.forEach(button => button.addEventListener('click', () => {
        wantSpl = button.dataset.unit === 'spl';
        preferences.set(PREF_KEYS.rtaUnit, button.dataset.unit);
        applyView();
    }));
    channelButtons.forEach(button => button.addEventListener('click', () => {
        channel = button.dataset.channel;
        preferences.set(PREF_KEYS.rtaChannel, channel);
        applyView();
    }));
    store.subscribe(applyView, ['calibration', 'hearing']);

    // Bandfrequenzen aus dem DSP (zeigt auch, ob das Lesen per SPI klappt)
    store.subscribe(({ rtaFreqs }) => {
        const check = checkFrequencies(rtaFreqs);
        if (check.readable) chart.setFrequencies(check.freqs);
        let problem = '';
        if (!check.readable) problem = 'Die Bandfrequenzen konnten nicht aus dem DSP gelesen werden. Passt die Firmware zum Programm im DSP?';
        else if (check.mismatch) problem = 'Achtung: Die 4 Diagnose-Blöcke im DSP haben unterschiedliche Frequenzen.';
        setStatus('rtaFreqInfo', problem, 'warn');
    }, ['rtaFreqs']);

    const freezeButton = $('rtaFreeze');
    freezeButton.addEventListener('click', () => {
        frozen = !frozen;
        freezeButton.setAttribute('aria-pressed', String(frozen));
        freezeButton.textContent = frozen ? 'Anzeige fortsetzen' : 'Anzeige anhalten';
        card.classList.toggle('is-frozen', frozen);
        if (!frozen) render();
    });

    applyView();
}
