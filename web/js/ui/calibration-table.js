// -------------------------------------
// Darstellung: Messtabelle (Rohwert und dBFS im DSP <-> dBFS am Mikrofon <-> dB am Hörplatz), beim Einmessen und in der Diagnose
// -------------------------------------

import { calibrationRows } from '../logic/calibration.js';
import { formatDe, formatFreq, formatRaw } from '../logic/numbers.js';

const COLUMNS = [
    { title: 'Band', value: row => (row.freq === null ? 'gesamt' : formatFreq(row.freq)) },
    { title: 'DSP', unit: 'Rohwert', value: row => (Number.isFinite(row.raw) ? formatRaw(row.raw) : '–') },
    { title: 'DSP', unit: 'dBFS', value: row => format(row.level) },
    { title: 'Mikrofon', unit: 'dBFS', value: row => format(row.mic) },
    { title: 'Hörplatz', unit: 'dB', value: row => format(row.spl) },
    { title: 'Versatz', unit: 'dB', value: row => format(row.offset) },
    { title: 'hörbar', unit: 'ab dB', value: row => format(row.threshold), hearing: true }
];
const format = value => (Number.isFinite(value) ? formatDe(value) : '–');

function cell(tag, text, unit = '') {
    const element = document.createElement(tag);
    element.textContent = text;
    if (unit) {
        const small = document.createElement('small');
        small.textContent = unit;
        element.append(small);
    }
    return element;
}

// table: wie in logic/calibration.js (Werte dürfen während der Messung fehlen) oder null
// hearing: Hörschwelle je Band in dB SPL oder null (dann ohne diese Spalte)
export function renderCalibrationTable(container, table, hearing = null) {
    container.hidden = !table;
    if (!table) return;
    const columns = COLUMNS.filter(column => !column.hearing || hearing);
    const element = document.createElement('table');
    element.className = 'cal-table';
    const head = element.createTHead().insertRow();
    columns.forEach(({ title, unit }) => head.append(cell('th', title, unit)));
    const body = element.createTBody();
    calibrationRows(table, hearing).forEach(row => {
        const line = body.insertRow();
        columns.forEach(({ value }) => line.append(cell('td', value(row))));
    });
    container.replaceChildren(element);
}
