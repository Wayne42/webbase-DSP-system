// -------------------------------------
// Darstellung: Diagnose-Karte: ein Diagramm mit dem Pegel pro Band vorher (Eingang) und nachher (Ausgang),
// Einheit Rohwert, dBFS oder dB am Hörplatz, alle Rohwerte als Tabelle, Nutzen der Hörhilfe, Kanal L/R, Anzeige anhalten, Messtabelle
// -------------------------------------

import { BENEFIT, RTA_DEFAULT_FREQUENCIES, RTA_MAX_VALID_DB } from '../config.js';
import { $, setStatus } from './dom.js';
import { computeBenefit } from '../logic/benefit.js';
import { bandOffsets } from '../logic/calibration.js';
import { RAW_SOURCE_NAMES } from '../logic/level-fit.js';
import { formatFreq, formatRaw } from '../logic/numbers.js';
import { checkFrequencies, combineChannels, computeRows } from '../logic/rta.js';
import { PREF_KEYS, preferences } from '../state/preferences.js';
import { renderCalibrationTable } from './calibration-table.js';
import { createLiveLevels } from './charts/live-levels.js';

export function initDiagnosis({ store, actions }) {
    const card = $('sectionRta');
    const statusId = 'rtaStatus';

    let channel = preferences.get(PREF_KEYS.rtaChannel, 'L') === 'R' ? 'R' : 'L';
    let wantedUnit = preferences.get(PREF_KEYS.rtaUnit, 'raw');
    let freqs = RTA_DEFAULT_FREQUENCIES;
    let frozen = false;
    let slowRows = null; // stark geglättete Pegel für den Nutzen, damit die Zahlen ruhig stehen
    // dBFS gibt es nur nach dem Pegel-Abgleich, dB am Hörplatz zusätzlich nur mit der Messtabelle
    const unitAvailable = {
        raw: () => true,
        dbfs: () => !!store.get().rtaScale,
        spl: () => !!store.get().rtaScale && !!bandOffsets(store.get().calibration)
    };
    const unit = () => (unitAvailable[wantedUnit] && unitAvailable[wantedUnit]() ? wantedUnit : 'raw');
    // Am Hörplatz zählt, was aus beiden Lautsprechern zusammen ankommt
    const offsets = () => (unit() === 'spl' ? bandOffsets(store.get().calibration) : null);
    const chart = createLiveLevels({
        container: $('rtaChart'), tooltip: $('rtaTooltip'), card, raw: true, title: () => (offsets() ? 'L+R' : `Kanal ${channel}`)
    });

    // --- Zeichnen aus dem Zustand (einmal je Messung, weil geglättet wird) ---
    function render() {
        const { liveMeter, meter, muted } = store.get();
        if (!liveMeter || !meter || !meter.Rta) {
            chart.clear();
            slowRows = null;
            renderBenefit();
            renderRawTable(null);
            setStatus(statusId, liveMeter ? 'Warte auf Daten vom ESP32 … Kommt nichts, ist die Firmware älter als diese Seite und muss neu geflasht werden.' : 'Live-Messwerte sind aus – oben bei „Ausgangspegel“ einschalten.', 'info');
            return;
        }
        renderRawTable(meter.raw.Rta);
        if (unit() === 'raw') {
            chart.update(meter.raw.Rta[`pre${channel}`], meter.raw.Rta[`post${channel}`]);
            setStatus(statusId, muted ? 'Der Ausgang ist stumm geschaltet.' : '', 'info');
            return;
        }
        const { Rta } = meter;
        const values = side => (offsets() ? combineChannels(Rta[`${side}L`], Rta[`${side}R`]) : Rta[`${side}${channel}`] || []);
        const pre = values('pre');
        const post = values('post');
        const rows = chart.update(pre, post, muted);
        slowRows = computeRows(pre, post, slowRows, muted, BENEFIT.smoothing);
        renderBenefit();
        if (Object.values(Rta).flat().some(value => value > RTA_MAX_VALID_DB)) {
            setStatus(statusId, 'Werte über 0 dBFS sind hier nicht möglich, die Umrechnung stimmt also nicht. Bitte „Pegel abgleichen“ oder den Rohwert ansehen.', 'warn');
        } else if (muted) setStatus(statusId, 'Der Ausgang ist stumm geschaltet, deshalb fehlt „nachher“.', 'info');
        else if (rows.every(row => row.pre === null)) setStatus(statusId, 'Kein Eingangssignal. Die Linien erscheinen, sobald Musik läuft.', 'info');
        else setStatus(statusId, '', 'info');
    }
    store.subscribe(() => { if (!frozen) render(); }, ['meter', 'liveMeter', 'muted']);

    // --- Alle Rohwerte, genau wie sie im Speicher des DSP stehen ---
    const RAW_BLOCKS = ['preL', 'preR', 'postL', 'postR'];
    function renderRawTable(values) {
        $('rawTable').replaceChildren(...freqs.map((freq, i) => {
            const row = document.createElement('tr');
            [formatFreq(freq), ...RAW_BLOCKS.map(block => (values ? formatRaw(values[block][i]) : '–'))]
                .forEach(text => { row.insertCell().textContent = text; });
            return row;
        }));
    }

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
        const { calibration, hearing, rtaScale } = store.get();
        const toSpl = offsets();
        const raw = unit() === 'raw';
        const available = unitAvailable.spl();
        setPressed(unitButtons, button => button.dataset.unit === unit());
        setPressed(channelButtons, button => button.dataset.channel === channel);
        unitButtons.forEach(button => { button.disabled = !unitAvailable[button.dataset.unit](); });
        $('rtaChannels').hidden = !!toSpl;
        $('rtaUnitMissing').hidden = available;
        $('rtaHint').textContent = toSpl
            ? `Lautstärke an deinem Platz in dB, „vorher“ heißt: ohne Hörhilfe.${hearing ? ' Gestrichelt: ab hier hörst du etwas.' : ''}`
            : raw ? 'Zahlen genau so, wie sie im DSP stehen, ohne Umrechnung. Das sind keine dB, positive Werte sind hier normal.'
            : 'Pegel in dBFS, unten je Band die Änderung in dB.';
        $('rawSource').textContent = RAW_SOURCE_NAMES[rtaScale ? rtaScale.source : 0];
        chart.setScale(toSpl, toSpl ? hearing : null, raw);
        slowRows = null;
        render();

        $('calTableArea').hidden = !available;
        renderCalibrationTable($('calTable'), available ? calibration.table : null, hearing);
    }
    unitButtons.forEach(button => button.addEventListener('click', () => {
        wantedUnit = button.dataset.unit;
        preferences.set(PREF_KEYS.rtaUnit, button.dataset.unit);
        applyView();
    }));
    channelButtons.forEach(button => button.addEventListener('click', () => {
        channel = button.dataset.channel;
        preferences.set(PREF_KEYS.rtaChannel, channel);
        applyView();
    }));
    store.subscribe(applyView, ['calibration', 'hearing', 'rtaScale']);

    // Bandfrequenzen aus dem DSP (zeigt auch, ob das Lesen per SPI klappt)
    store.subscribe(({ rtaFreqs }) => {
        const check = checkFrequencies(rtaFreqs);
        if (check.readable) {
            freqs = check.freqs;
            chart.setFrequencies(freqs);
        }
        let problem = '';
        if (!check.readable) problem = 'Die Bandfrequenzen konnten nicht aus dem DSP gelesen werden. Passt die Firmware zum Programm im DSP?';
        else if (check.mismatch) problem = 'Achtung: Die 4 Diagnose-Blöcke im DSP haben unterschiedliche Frequenzen.';
        setStatus('rtaFreqInfo', problem, 'warn');
    }, ['rtaFreqs']);

    // Pegel-Abgleich: Ohne ihn gibt es nur Rohwerte
    const scaleButton = $('rtaScaleStart');
    store.subscribe(({ rtaScale }) => setStatus('rtaScaleStatus', rtaScale ? '' : 'Für dBFS müssen die Pegel einmal abgeglichen werden.', 'info'), ['rtaScale']);
    scaleButton.addEventListener('click', async () => {
        if (!actions.isConnected()) {
            setStatus('rtaScaleStatus', 'Bitte zuerst per Bluetooth verbinden.', 'error');
            return;
        }
        scaleButton.disabled = true;
        try {
            await actions.calibrateLevels({ onProgress: part => setStatus('rtaScaleStatus', `Leise Testtöne laufen … ${Math.round(part * 100)} %`, 'info') });
            await actions.loadSettings(); // der ESP32 verwirft eine Messtabelle mit der alten Umrechnung
            applyView(); // nicht mit den alten Werten glätten
            setStatus('rtaScaleStatus', '✓ Abgeglichen und auf dem ESP32 gespeichert', 'ok');
        } catch (err) {
            setStatus('rtaScaleStatus', err.message, 'error');
        } finally {
            actions.stopTestSignal();
            scaleButton.disabled = false;
        }
    });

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
