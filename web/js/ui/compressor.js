// -------------------------------------
// Darstellung: Kompressor & Expander (Schalter, Eingabetabelle pro Band, Kennlinien-Diagramm)
// -------------------------------------

import { COMP_BANDS } from '../config.js';
import { $, runCommand, sendOnEnter, setStatus } from './dom.js';
import { BAND_FIELDS, parseBands } from '../logic/compressor.js';
import { formatCompact } from '../logic/numbers.js';
import { createCompressorChart } from './charts/compressor-chart.js';

export function initCompressor({ api, store }) {
    const compSwitch = $('compEnabled');
    const expSwitch = $('expEnabled');
    const sendButton = $('compSend');
    const statusId = 'outputComp';

    // Eingabetabelle: eine Spalte pro Band, eine Zeile pro Feld. inputs[bandIndex][fieldKey]
    const inputs = COMP_BANDS.map(() => ({}));
    const headRow = $('compTableHead');
    COMP_BANDS.forEach(band => {
        const th = document.createElement('th');
        th.innerHTML = `${band.name}<span>${band.range}</span>`;
        headRow.appendChild(th);
    });
    BAND_FIELDS.forEach(field => {
        const tr = document.createElement('tr');
        const th = document.createElement('th');
        th.scope = 'row';
        th.textContent = field.label;
        tr.appendChild(th);
        COMP_BANDS.forEach((band, b) => {
            const td = document.createElement('td');
            const wrapper = document.createElement('div');
            wrapper.className = 'field field-unit';
            const input = document.createElement('input');
            input.type = 'text';
            input.inputMode = 'decimal';
            input.setAttribute('aria-label', `${field.label} ${band.name}`);
            input.addEventListener('input', redraw);
            sendOnEnter(input, sendButton);
            const unit = document.createElement('span');
            unit.className = 'unit';
            unit.textContent = field.unit;
            wrapper.append(input, unit);
            td.appendChild(wrapper);
            tr.appendChild(td);
            inputs[b][field.key] = input;
        });
        $('compTableBody').appendChild(tr);
    });

    const chart = createCompressorChart({
        container: $('compChart'), legend: $('compLegend'), tooltip: $('compTooltip'), card: $('sectionComp')
    });

    const readTexts = () => inputs.map(band => Object.fromEntries(Object.entries(band).map(([key, input]) => [key, input.value])));

    function redraw() {
        const { value } = parseBands(readTexts(), false);
        chart.draw(value || null, compSwitch.checked, expSwitch.checked);
    }

    // Schalter: Expander-Zeile bzw. Kompressor-Zeilen ausgrauen
    function showSwitches() {
        inputs.forEach(band => {
            band.expThreshold.disabled = !expSwitch.checked;
            band.threshold.disabled = !compSwitch.checked;
            band.ratio.disabled = !compSwitch.checked;
        });
        redraw();
    }

    function send() {
        const { value, error } = parseBands(readTexts(), true);
        if (error) {
            setStatus(statusId, error, 'error');
            return;
        }
        runCommand(statusId, () => api.setCompressor({
            compEnabled: compSwitch.checked, expEnabled: expSwitch.checked, bands: value
        }));
    }

    compSwitch.addEventListener('change', () => { showSwitches(); send(); });
    expSwitch.addEventListener('change', () => { showSwitches(); send(); });
    sendButton.addEventListener('click', send);
    $('compCopy').addEventListener('click', () => {
        inputs.forEach(band => BAND_FIELDS.forEach(({ key }) => { band[key].value = inputs[0][key].value; }));
        redraw();
        setStatus(statusId, 'Werte von Band 1 übernommen – mit „Senden“ übertragen.', 'info');
    });

    // gespeicherte Werte vom ESP32 eintragen: { compEnabled, expEnabled, bands: [{ expThreshold, threshold, ratio }] }
    store.subscribe(({ settings }) => {
        if (!settings) return;
        const comp = settings.compressor;
        compSwitch.checked = comp.compEnabled !== false;
        expSwitch.checked = comp.expEnabled !== false;
        comp.bands.forEach((band, b) => {
            BAND_FIELDS.forEach(({ key }) => { inputs[b][key].value = formatCompact(band[key]); });
        });
        showSwitches();
    }, ['settings']);
}
