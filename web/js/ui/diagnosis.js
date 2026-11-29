// -------------------------------------
// Darstellung: Diagnose-Karte (Pegel pro Band vorher/nachher): Kennzahlen, Diagramme, Tabelle,
// Kanal L/R, Pre/PostGain herausrechnen, Anzeige anhalten, Bandfrequenzen
// -------------------------------------

import { RTA_BAND_COUNT, RTA_DEFAULT_FREQUENCIES, RTA_FLOOR_DB } from '../config.js';
import { $, placeTooltip, setStatus } from './dom.js';
import { checkFrequencies, computeRows, computeStats } from '../logic/rta.js';
import { formatDbChange, formatDe, formatFreq } from '../logic/numbers.js';
import { PREF_KEYS, preferences } from '../state/preferences.js';
import { createRtaCharts } from './charts/rta-charts.js';

const formatLevel = v => (v === null ? '–' : v <= RTA_FLOOR_DB ? '−∞' : `${formatDe(v)} dBFS`);
const formatDiff = v => (v === null ? '–' : formatDbChange(v));

export function initDiagnosis({ store }) {
    const card = $('sectionRta');
    const tooltip = $('rtaTooltip');
    const statusId = 'rtaStatus';

    let channel = preferences.get(PREF_KEYS.rtaChannel, 'L') === 'R' ? 'R' : 'L';
    let removeGains = preferences.get(PREF_KEYS.rtaRemoveGains, false) === true;
    let frozen = false;
    let freqs = RTA_DEFAULT_FREQUENCIES.slice();
    let rows = [];
    let hoverBand = null;

    const charts = createRtaCharts({
        levelContainer: $('rtaLevelChart'),
        diffContainer: $('rtaDiffChart'),
        onHover: (band, event) => showTooltip(band, event),
        onLeave: hideTooltip
    });

    // Tabelle: eine Zeile pro Band + Ausgangspegel zum Vergleich
    function tableRow(firstText) {
        const tr = document.createElement('tr');
        const cells = [firstText, '–', '–', '–'].map(text => {
            const td = document.createElement('td');
            td.textContent = text;
            tr.appendChild(td);
            return td;
        });
        $('rtaTableBody').appendChild(tr);
        return { tr, cells };
    }
    const tableCells = Array.from({ length: RTA_BAND_COUNT }, () => tableRow('').cells);
    const meterRow = tableRow('Ausgangspegel (gesamt)');
    meterRow.tr.className = 'rta-meter-row';

    function setFrequencies(newFreqs) {
        freqs = newFreqs;
        charts.setFrequencies(freqs);
        freqs.forEach((f, i) => { tableCells[i][0].textContent = formatFreq(f); });
    }
    setFrequencies(freqs);

    // --- Tooltip ---
    function showTooltip(band, event) {
        hoverBand = band;
        charts.highlight(band);
        const row = rows[band];
        tooltip.innerHTML = `<strong>${formatFreq(freqs[band])} · Kanal ${channel}</strong>` +
            `<span class="rta-dot rta-dot-pre"></span>vorher: ${row ? formatLevel(row.pre) : '–'}<br>` +
            `<span class="rta-dot rta-dot-post"></span>nachher: ${row ? formatLevel(row.post) : '–'}<br>` +
            `Änderung: ${row ? formatDiff(row.diff) : '–'}`;
        tooltip.hidden = false;
        if (event) placeTooltip(tooltip, card, event);
    }
    function hideTooltip() {
        hoverBand = null;
        tooltip.hidden = true;
        charts.highlight(null);
    }

    // --- Kennzahlen ---
    function setStat(valueId, noteId, value, note) {
        $(valueId).textContent = value;
        $(noteId).textContent = note || ' ';
    }
    function showStats() {
        const stats = computeStats(rows);
        if (!stats) {
            setStat('rtaStatBoost', 'rtaStatBoostBand', '–');
            setStat('rtaStatCut', 'rtaStatCutBand', '–');
            setStat('rtaStatMean', 'rtaStatMeanNote', '–');
            return;
        }
        if (stats.boost) setStat('rtaStatBoost', 'rtaStatBoostBand', formatDiff(stats.boost.diff), `bei ${formatFreq(freqs[stats.boost.index])}`);
        else setStat('rtaStatBoost', 'rtaStatBoostBand', 'keine');
        if (stats.cut) setStat('rtaStatCut', 'rtaStatCutBand', formatDiff(stats.cut.diff), `bei ${formatFreq(freqs[stats.cut.index])}`);
        else setStat('rtaStatCut', 'rtaStatCutBand', 'keine');
        setStat('rtaStatMean', 'rtaStatMeanNote', formatDiff(stats.mean),
            stats.validCount === RTA_BAND_COUNT ? 'über alle Bänder' : `über ${stats.validCount} von ${RTA_BAND_COUNT} Bändern`);
    }

    // --- Zeichnen aus dem Zustand ---
    function render() {
        const { liveMeter, meter, muted } = store.get();
        if (!liveMeter) {
            setStatus(statusId, 'Live-Messwerte sind aus – oben bei „Ausgangspegel“ einschalten.', 'info');
            return;
        }
        if (!meter || !meter.Rta) {
            setStatus(statusId, 'Warte auf Daten vom ESP32 …', 'info');
            return;
        }
        const gains = meter.Gains || { pre: 0, post: 0 };
        const gainOffset = removeGains ? (Number(gains.pre) || 0) + (Number(gains.post) || 0) : 0;
        const result = computeRows(meter.Rta[`pre${channel}`] || [], meter.Rta[`post${channel}`] || [], { gainOffset, muted });
        rows = result.rows;

        charts.update(rows);
        rows.forEach((row, i) => {
            tableCells[i][1].textContent = formatLevel(row.pre);
            tableCells[i][2].textContent = formatLevel(row.post);
            tableCells[i][3].textContent = formatDiff(row.diff);
        });
        const total = Number(channel === 'L' ? meter.Left : meter.Right);
        meterRow.cells[2].textContent = Number.isFinite(total) ? formatLevel(total) : '−∞';
        showStats();

        if (muted) setStatus(statusId, 'Ausgang ist stumm geschaltet – keine Änderung berechenbar.', 'info');
        else if (result.allSilent) setStatus(statusId, 'Kein Eingangssignal – die Änderung erscheint, sobald Musik läuft.', 'info');
        else if (removeGains) setStatus(statusId, `Herausgerechnet: Pre ${formatDiff(Number(gains.pre) || 0)}, Post ${formatDiff(Number(gains.post) || 0)}.`, 'info');
        else setStatus(statusId, '', 'info');

        if (hoverBand !== null && !tooltip.hidden) showTooltip(hoverBand, null); // Inhalt aktualisieren
    }

    store.subscribe(() => { if (!frozen) render(); }, ['meter', 'liveMeter', 'muted']);

    // Bandfrequenzen aus dem DSP (zeigt auch, ob das Lesen per SPI klappt)
    store.subscribe(({ rtaFreqs }) => {
        const info = $('rtaFreqInfo');
        const check = checkFrequencies(rtaFreqs);
        if (!check.readable) {
            info.textContent = 'Bandfrequenzen konnten nicht aus dem DSP gelesen werden – Anzeige nutzt Ersatzwerte.';
            info.dataset.type = 'warn';
            return;
        }
        setFrequencies(check.freqs);
        info.textContent = `Bänder (aus dem DSP gelesen): ${check.freqs.map(formatFreq).join(', ')}` +
            (check.mismatch ? ' – ACHTUNG: Die 4 Diagnose-Blöcke haben unterschiedliche Frequenzen.' : '');
        info.dataset.type = check.mismatch ? 'warn' : 'info';
    }, ['rtaFreqs']);

    // --- Bedienelemente ---
    const channelButtons = [...card.querySelectorAll('[data-channel]')];
    function setChannel(value) {
        channel = value;
        preferences.set(PREF_KEYS.rtaChannel, value);
        channelButtons.forEach(btn => {
            const active = btn.dataset.channel === value;
            btn.classList.toggle('active', active);
            btn.setAttribute('aria-pressed', String(active));
        });
        render();
    }
    channelButtons.forEach(btn => btn.addEventListener('click', () => setChannel(btn.dataset.channel)));

    const removeCheckbox = $('rtaRemoveGains');
    removeCheckbox.checked = removeGains;
    removeCheckbox.addEventListener('change', () => {
        removeGains = removeCheckbox.checked;
        preferences.set(PREF_KEYS.rtaRemoveGains, removeGains);
        render();
    });

    const tableToggle = $('rtaTableToggle');
    tableToggle.addEventListener('click', () => {
        const wrap = $('rtaTableWrap');
        wrap.hidden = !wrap.hidden;
        tableToggle.setAttribute('aria-expanded', String(!wrap.hidden));
        tableToggle.textContent = wrap.hidden ? 'Als Tabelle' : 'Tabelle ausblenden';
    });

    const freezeButton = $('rtaFreeze');
    freezeButton.addEventListener('click', () => {
        frozen = !frozen;
        freezeButton.setAttribute('aria-pressed', String(frozen));
        freezeButton.textContent = frozen ? 'Anzeige fortsetzen' : 'Anzeige anhalten';
        card.classList.toggle('is-frozen', frozen);
        if (!frozen) render();
    });

    setChannel(channel);
}
