// -------------------------------------
// Globale Variablen
// -------------------------------------

// Verbindung zum ESP32 (Bluetooth) steckt in transport.js (DspTransport)

// Anzahl der Filter, muss zu NUM_FILTERS in der Firmware (include/IO.h) passen
const FILTER_COUNT = 8;

// Grenzen für die Parameter
const GAIN_LIMIT = 30;
const FILTER_LIMITS = {
    freqMin: 10,
    freqMax: 24000,
    gainMin: -45,
    gainMax: 45
};
// Limiter-Grenze in dBFS, muss zu GlobalData::Limiter in der Firmware (include/IO.h) passen
const LIMITER_LIMITS = {
    min: -24,
    max: -3
};

const $ = id => document.getElementById(id);


// -------------------------------------
// localStorage (Eingaben merken)
// Nur noch für Anzeige-Optionen (z. B. Kanal der Diagnose). DSP-Werte speichert der ESP32 (GET /settings).
// -------------------------------------

const STORAGE_PREFIX = 'dsp.';

const store = {
    get(key, fallback = null) {
        try {
            const raw = localStorage.getItem(STORAGE_PREFIX + key);
            return raw === null ? fallback : JSON.parse(raw);
        } catch (err) {
            return fallback;
        }
    },
    set(key, value) {
        try {
            localStorage.setItem(STORAGE_PREFIX + key, JSON.stringify(value));
        } catch (err) { /* localStorage nicht verfügbar -> ohne Speichern weiter */ }
    },
    clear() {
        try {
            Object.keys(localStorage)
                .filter(key => key.startsWith(STORAGE_PREFIX))
                .forEach(key => localStorage.removeItem(key));
        } catch (err) { /* ignorieren */ }
    }
};


// -------------------------------------
// Helper Functions
// -------------------------------------

// Zahl mit optionalem Komma oder Punkt als Dezimaltrenner
function isValidNumber(str) {
    return /^-?\d+(?:[.,]\d+)?$/.test(String(str).trim());
}

// Komma -> Punkt, Leerzeichen entfernen
function normalizeNumber(str) {
    return String(str).trim().replace(',', '.');
}

// Statuszeile unter einer Karte setzen (type: 'ok' | 'error' | 'info')
function setStatus(outputElementID, text, type = 'info') {
    const el = $(outputElementID);
    el.textContent = text;
    el.dataset.type = type;
}

// POST-Request mit Formulardaten, Ergebnis in der Statuszeile anzeigen
// Läuft per Bluetooth, siehe transport.js
function sendPostRequest(path, data, outputElementID) {
    setStatus(outputElementID, 'Sende …', 'info');
    return DspTransport.post(path, data)
        .then(text => {
            console.log(`Antwort vom Server (${path}):`, text);
            setStatus(outputElementID, '✓ ' + text, 'ok');
        })
        .catch(err => {
            console.error(`Fehler (${path}):`, err);
            setStatus(outputElementID, 'Fehler: ' + err.message, 'error');
        });
}

// Enter in einem Eingabefeld löst den zugehörigen Senden-Button aus
function sendOnEnter(input, button) {
    input.addEventListener('keydown', event => {
        if (event.key === 'Enter') {
            event.preventDefault();
            button.click();
        }
    });
}


// -------------------------------------
// Pegelanzeige (LEDs)
// -------------------------------------

function handleChannelLevel(value, textElementId, signalLEDId) {
    const textElement = $(textElementId);
    const led = $(signalLEDId);
    let number;

    if (value === 'inf') {
        number = Infinity;
    } else if (value === '-inf') {
        number = -Infinity;
    } else {
        number = parseFloat(value);
    }

    if (Number.isNaN(number)) {
        textElement.textContent = 'NaN';
    } else if (!isFinite(number)) {
        textElement.textContent = '-∞ dBFS';
    } else {
        textElement.textContent = number.toFixed(1) + ' dBFS';
    }
    updateSignalLed(led, number);
}

function updateSignalLed(signalLed, level) {
    signalLed.classList.remove('green', 'yellow', 'red', 'black');

    if (!Number.isFinite(level)) {
        signalLed.classList.add('black');
        return;
    }
    if (level <= -70) {
        // LED bleibt grau
    } else if (level >= -40 && level < -10) {
        signalLed.classList.add('green');
    } else if (level >= -10 && level < -4) {
        signalLed.classList.add('yellow');
    } else if (level >= -4) {
        signalLed.classList.add('red');
    }
}


// -------------------------------------
// Pre / Post Gain
// Slider und Textfeld sind gekoppelt. Gespeichert wird auf dem ESP32.
// -------------------------------------

// Wert in Textfeld und Slider eintragen (z. B. aus den gespeicherten Einstellungen)
function showGain(name, dB) {
    $(`gain${name}Input`).value = dB;
    $(`gain${name}Slider`).value = dB;
}

function setupGain(name) {
    // name = 'Pre' | 'Post'
    const key = name.toLowerCase() + 'Gain';      // preGain / postGain (Route + Parameter)
    const slider = $(`gain${name}Slider`);
    const input = $(`gain${name}Input`);
    const button = $(`gain${name}Send`);
    const outputId = `outputGain${name}`;

    slider.addEventListener('input', () => {
        input.value = slider.value;
    });
    // Loslassen des Sliders sendet direkt
    slider.addEventListener('change', () => button.click());

    input.addEventListener('input', () => {
        if (isValidNumber(input.value)) slider.value = normalizeNumber(input.value);
    });
    sendOnEnter(input, button);

    button.addEventListener('click', () => {
        const value = input.value === '' ? slider.value : input.value;
        if (!isValidNumber(value)) {
            setStatus(outputId, 'Keine gültige Zahl (z. B. 0,5 oder -3)', 'error');
            return;
        }
        const normalized = normalizeNumber(value);
        const num = parseFloat(normalized);
        if (num < -GAIN_LIMIT || num > GAIN_LIMIT) {
            setStatus(outputId, `Nur Werte von -${GAIN_LIMIT} bis ${GAIN_LIMIT} dB`, 'error');
            return;
        }
        input.value = value;
        sendPostRequest(`/${key}`, { [key]: normalized }, outputId);
    });
}

setupGain('Pre');
setupGain('Post');


// -------------------------------------
// Filter
// -------------------------------------

// Gespeicherte Werte eines Filters eintragen: { configured, freq, gain, q, bypass } vom ESP32
function showFilter(n, filter) {
    if (filter.configured) {
        $(`freq${n}`).value = filter.freq;
        $(`gain${n}`).value = filter.gain;
        $(`q${n}`).value = filter.q;
    }
    setBypassButton(n, filter.bypass === 1);
}

// Erzeugt die Karte für Filter n (1-basiert) aus dem Template und vergibt die IDs
// IDs: freqN, gainN, qN, typeFilterN, bypassFilterN, filterNsend, outputFilterN
function createFilterCard(template, n) {
    const card = template.content.firstElementChild.cloneNode(true);
    const part = role => card.querySelector(`[data-role="${role}"]`);

    card.id = `filterCard${n}`;
    part('title').textContent = `Filter ${n}`;

    const ids = {
        bypass: `bypassFilter${n}`,
        type: `typeFilter${n}`,
        freq: `freq${n}`,
        gain: `gain${n}`,
        q: `q${n}`,
        send: `filter${n}send`,
        output: `outputFilter${n}`
    };
    for (const [role, id] of Object.entries(ids)) {
        part(role).id = id;
    }
    part('typeLabel').htmlFor = ids.type;
    part('freqLabel').htmlFor = ids.freq;
    part('gainLabel').htmlFor = ids.gain;
    part('qLabel').htmlFor = ids.q;

    return card;
}

// Bypass-Zustand in Button, Karte und Sprungnavigation anzeigen
function setBypassButton(n, isBypassed) {
    const button = $(`bypassFilter${n}`);
    button.classList.toggle('active', isBypassed);
    button.textContent = isBypassed ? 'Bypassed' : 'Bypass';
    $(`filterCard${n}`).classList.toggle('is-bypassed', isBypassed);
    $(`chipFilter${n}`).classList.toggle('is-bypassed', isBypassed);
}

// Liest, prüft und sendet die Parameter von Filter n
function sendFilter(n) {
    const outputId = `outputFilter${n}`;
    const inputs = ['freq', 'gain', 'q'].map(name => $(`${name}${n}`));
    const rawValues = inputs.map(input => input.value);

    if (rawValues.some(val => !isValidNumber(val))) {
        setStatus(outputId, 'Bitte Frequenz, Gain und Q als Zahl eingeben', 'error');
        return;
    }

    const normalized = rawValues.map(normalizeNumber);
    const [freq, gain, q] = normalized.map(parseFloat);

    if (freq < FILTER_LIMITS.freqMin || freq > FILTER_LIMITS.freqMax) {
        setStatus(outputId, `Frequenz: ${FILTER_LIMITS.freqMin} bis ${FILTER_LIMITS.freqMax} Hz`, 'error');
        return;
    }
    if (gain < FILTER_LIMITS.gainMin || gain > FILTER_LIMITS.gainMax) {
        setStatus(outputId, `Gain: ${FILTER_LIMITS.gainMin} bis ${FILTER_LIMITS.gainMax} dB`, 'error');
        return;
    }
    if (q <= 0) {
        setStatus(outputId, 'Q muss größer als 0 sein', 'error');
        return;
    }

    const type = $(`typeFilter${n}`).value;
    sendPostRequest(`/filter${n}`, {
        [`freq${n}`]: normalized[0],
        [`gain${n}`]: normalized[1],
        [`q${n}`]: normalized[2],
        [`type${n}`]: type
    }, outputId);

    // Neue Werte heben den Bypass auf (die Firmware macht das ebenso)
    setBypassButton(n, false);
}

// Bypass von Filter n umschalten (1 = Bypass aktiv, 0 = Bypass aus)
function toggleBypass(n) {
    const isBypassed = !$(`bypassFilter${n}`).classList.contains('active');
    setBypassButton(n, isBypassed);
    sendPostRequest(`/bypassFilter${n}`, { [`bypass${n}`]: isBypassed ? 1 : 0 }, `outputFilter${n}`);
}

// Alle Filter-Karten und Sprung-Chips erzeugen (Werte kommen später per loadSettings())
(() => {
    const template = $('filterTemplate');
    const grid = $('filterGrid');
    const chipPost = $('chipPost');

    for (let n = 1; n <= FILTER_COUNT; n++) {
        grid.appendChild(createFilterCard(template, n));

        const chip = document.createElement('a');
        chip.href = `#filterCard${n}`;
        chip.className = 'chip';
        chip.id = `chipFilter${n}`;
        chip.textContent = `F${n}`;
        chipPost.before(chip);

        for (const name of ['freq', 'gain', 'q']) {
            sendOnEnter($(`${name}${n}`), $(`filter${n}send`));
        }
        setBypassButton(n, false);

        $(`filter${n}send`).addEventListener('click', () => sendFilter(n));
        $(`bypassFilter${n}`).addEventListener('click', () => toggleBypass(n));
    }
})();


// -------------------------------------
// Limiter
// Schalter an/aus + Grenze in dBFS (gespeichert auf dem ESP32)
// -------------------------------------

const limiterUI = (() => {
    const checkbox = $('limiterEnabled');
    const controls = $('limiterControls');
    const slider = $('limiterSlider');
    const input = $('limiterInput');
    const button = $('limiterSend');
    const chip = $('chipLimiter');
    const outputId = 'outputLimiter';

    // Aus-Zustand anzeigen: Grenze ausgegraut, Chip durchgestrichen
    function showEnabled(enabled) {
        controls.classList.toggle('is-off', !enabled);
        chip.classList.toggle('is-bypassed', !enabled);
        slider.disabled = !enabled;
        input.disabled = !enabled;
        button.disabled = !enabled;
    }
    showEnabled(checkbox.checked);

    // Prüft die Grenze und sendet Zustand + Grenze an den ESP
    function send() {
        let value = input.value === '' ? slider.value : input.value;
        // Beim Ausschalten zählt die Grenze nicht -> ungültige Eingabe soll das Abschalten nicht blockieren
        if (!checkbox.checked && !isValidNumber(value)) value = slider.value;
        if (!isValidNumber(value)) {
            setStatus(outputId, 'Keine gültige Zahl (z. B. -6 oder -4,5)', 'error');
            return;
        }
        const normalized = normalizeNumber(value);
        const num = parseFloat(normalized);
        if (num < LIMITER_LIMITS.min || num > LIMITER_LIMITS.max) {
            setStatus(outputId, `Nur Werte von ${LIMITER_LIMITS.min} bis ${LIMITER_LIMITS.max} dBFS`, 'error');
            return;
        }
        input.value = value;
        sendPostRequest('/limiter', {
            enabled: checkbox.checked ? 1 : 0,
            threshold: normalized
        }, outputId);
    }

    checkbox.addEventListener('change', () => {
        showEnabled(checkbox.checked);
        send();
    });

    slider.addEventListener('input', () => {
        input.value = slider.value;
    });
    // Loslassen des Sliders sendet direkt
    slider.addEventListener('change', send);

    input.addEventListener('input', () => {
        if (isValidNumber(input.value)) slider.value = normalizeNumber(input.value);
    });
    sendOnEnter(input, button);

    button.addEventListener('click', send);

    return {
        // gespeicherte Werte vom ESP32 eintragen: { enabled, threshold }
        show(limiter) {
            checkbox.checked = limiter.enabled !== false;
            input.value = limiter.threshold;
            slider.value = limiter.threshold;
            showEnabled(checkbox.checked);
        }
    };
})();


// -------------------------------------
// Mute
// -------------------------------------

$('muteCheckbox').addEventListener('change', () => {
    const value = $('muteCheckbox').checked ? 0 : 1; // 0 = stumm, 1 = Ton an
    sendPostRequest('/mute', { mute: value }, 'outputMute');
});


// -------------------------------------
// Kompressor (WDRC) + Expander, 4 Bänder, gilt für L und R
// Die Kennlinie muss zu GlobalData::Compressor::gainDb() in der Firmware passen.
// -------------------------------------

const COMP_BANDS = [
    { name: 'Band 1', range: 'unter 700 Hz' },
    { name: 'Band 2', range: '700 Hz – 1,5 kHz' },
    { name: 'Band 3', range: '1,5 – 3,5 kHz' },
    { name: 'Band 4', range: 'über 3,5 kHz' }
];
const COMP_LIMITS = { thrMin: -90, thrMax: 0, expMin: -100, ratioMin: 1, ratioMax: 10 };
const COMP_EXP_RATIO = 2;      // Expansion 1:2 (fest)
const COMP_EXP_MAX_ATT = 40;   // maximale Absenkung durch den Expander in dB
const COMP_CHART_RANGE = { min: -100, max: 0, step: 20 }; // Achsen des Kennlinien-Diagramms (dBFS)

// Verstärkung in dB bei Eingangspegel x (wie in der Firmware)
function compGainDb(band, x, compOn, expOn) {
    let gain = 0;
    if (compOn && x > band.threshold) gain -= (x - band.threshold) * (1 - 1 / band.ratio);
    if (expOn && x < band.expThreshold) gain -= Math.min((band.expThreshold - x) * (COMP_EXP_RATIO - 1), COMP_EXP_MAX_ATT);
    return gain;
}

const compressorUI = (() => {
    const SVG_NS = 'http://www.w3.org/2000/svg';
    const SIZE = { width: 640, height: 300 };
    const PAD = { left: 44, right: 12, top: 10, bottom: 32 };
    const plotW = SIZE.width - PAD.left - PAD.right;
    const plotH = SIZE.height - PAD.top - PAD.bottom;
    const range = COMP_CHART_RANGE;
    const outputId = 'outputComp';
    const card = $('sectionComp');
    const tooltip = $('compTooltip');
    const compSwitch = $('compEnabled');
    const expSwitch = $('expEnabled');

    const xPos = v => PAD.left + (v - range.min) / (range.max - range.min) * plotW;
    const yPos = v => PAD.top + (range.max - Math.max(range.min, Math.min(range.max, v))) / (range.max - range.min) * plotH;
    const fmt = v => `${Number(v.toFixed(1))}`.replace('.', ',');

    // Eingabetabelle: eine Spalte pro Band
    const ROWS = [
        { key: 'expThreshold', label: 'Expander-Schwelle', unit: 'dBFS' },
        { key: 'threshold', label: 'Kompressor-Schwelle', unit: 'dBFS' },
        { key: 'ratio', label: 'Ratio', unit: ': 1' }
    ];
    const inputs = ROWS.map(() => []); // inputs[row][band]
    const headRow = $('compTableHead');
    COMP_BANDS.forEach(band => {
        const th = document.createElement('th');
        th.innerHTML = `${band.name}<span>${band.range}</span>`;
        headRow.appendChild(th);
    });
    ROWS.forEach((row, r) => {
        const tr = document.createElement('tr');
        const th = document.createElement('th');
        th.scope = 'row';
        th.textContent = row.label;
        tr.appendChild(th);
        COMP_BANDS.forEach((band, b) => {
            const td = document.createElement('td');
            const field = document.createElement('div');
            field.className = 'field field-unit';
            const input = document.createElement('input');
            input.type = 'text';
            input.inputMode = 'decimal';
            input.setAttribute('aria-label', `${row.label} ${band.name}`);
            input.addEventListener('input', draw);
            sendOnEnter(input, $('compSend'));
            const unit = document.createElement('span');
            unit.className = 'unit';
            unit.textContent = row.unit;
            field.append(input, unit);
            td.appendChild(field);
            tr.appendChild(td);
            inputs[r][b] = input;
        });
        $('compTableBody').appendChild(tr);
    });

    // Liest die Eingaben. strict = true -> Fehlermeldung bei ungültigen Werten, sonst null
    function readBands(strict) {
        const bands = [];
        for (let b = 0; b < COMP_BANDS.length; b++) {
            const values = {};
            for (let r = 0; r < ROWS.length; r++) {
                const raw = inputs[r][b].value;
                if (!isValidNumber(raw)) {
                    if (strict) setStatus(outputId, `${COMP_BANDS[b].name}: ${ROWS[r].label} ist keine gültige Zahl`, 'error');
                    return null;
                }
                values[ROWS[r].key] = parseFloat(normalizeNumber(raw));
            }
            if (strict) {
                const name = COMP_BANDS[b].name;
                if (values.threshold < COMP_LIMITS.thrMin || values.threshold > COMP_LIMITS.thrMax) {
                    setStatus(outputId, `${name}: Kompressor-Schwelle ${COMP_LIMITS.thrMin} bis ${COMP_LIMITS.thrMax} dBFS`, 'error');
                    return null;
                }
                if (values.expThreshold < COMP_LIMITS.expMin || values.expThreshold > values.threshold) {
                    setStatus(outputId, `${name}: Expander-Schwelle ${COMP_LIMITS.expMin} dBFS bis zur Kompressor-Schwelle`, 'error');
                    return null;
                }
                if (values.ratio < COMP_LIMITS.ratioMin || values.ratio > COMP_LIMITS.ratioMax) {
                    setStatus(outputId, `${name}: Ratio ${COMP_LIMITS.ratioMin} bis ${COMP_LIMITS.ratioMax}`, 'error');
                    return null;
                }
            }
            bands.push(values);
        }
        return bands;
    }

    // --- Kennlinien-Diagramm ---
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', `0 0 ${SIZE.width} ${SIZE.height}`);
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', 'Kennlinien: Ausgangspegel über Eingangspegel je Band');
    const el = (tag, attrs, parent = svg) => {
        const node = document.createElementNS(SVG_NS, tag);
        for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
        parent.appendChild(node);
        return node;
    };
    for (let v = range.min; v <= range.max; v += range.step) {
        el('line', { class: 'grid', x1: PAD.left, x2: SIZE.width - PAD.right, y1: yPos(v), y2: yPos(v) });
        el('line', { class: 'grid', x1: xPos(v), x2: xPos(v), y1: PAD.top, y2: PAD.top + plotH });
        el('text', { x: PAD.left - 6, y: yPos(v) + 4, 'text-anchor': 'end' }).textContent = v;
        el('text', { x: xPos(v), y: SIZE.height - 14, 'text-anchor': 'middle' }).textContent = v;
    }
    el('text', { x: PAD.left + plotW / 2, y: SIZE.height - 1, 'text-anchor': 'middle' }).textContent = 'Eingang (dBFS)';
    el('line', { class: 'comp-ref', x1: xPos(range.min), y1: yPos(range.min), x2: xPos(range.max), y2: yPos(range.max) });
    const lines = COMP_BANDS.map((_, b) => el('polyline', { class: `comp-line comp-line-${b + 1}`, points: '' }));
    const crosshair = el('line', { class: 'comp-cross', x1: 0, x2: 0, y1: PAD.top, y2: PAD.top + plotH, visibility: 'hidden' });
    const hit = el('rect', { class: 'hit', x: PAD.left, y: PAD.top, width: plotW, height: plotH });
    $('compChart').appendChild(svg);

    // Legende
    COMP_BANDS.forEach((band, b) => {
        const item = document.createElement('span');
        item.innerHTML = `<i class="comp-swatch comp-swatch-${b + 1}"></i>${band.name} (${band.range})`;
        $('compLegend').appendChild(item);
    });

    let currentBands = null;

    function draw() {
        currentBands = readBands(false);
        lines.forEach((line, b) => {
            if (!currentBands) {
                line.setAttribute('points', '');
                return;
            }
            const points = [];
            for (let x = range.min; x <= range.max; x += 1) {
                const y = x + compGainDb(currentBands[b], x, compSwitch.checked, expSwitch.checked);
                points.push(`${xPos(x).toFixed(1)},${yPos(y).toFixed(1)}`);
            }
            line.setAttribute('points', points.join(' '));
        });
    }

    function showTooltip(event) {
        if (!currentBands) return;
        const rect = svg.getBoundingClientRect();
        const scale = SIZE.width / rect.width;
        const svgX = (event.clientX - rect.left) * scale;
        const x = Math.round(range.min + (svgX - PAD.left) / plotW * (range.max - range.min));
        const clampedX = Math.max(range.min, Math.min(range.max, x));
        crosshair.setAttribute('x1', xPos(clampedX));
        crosshair.setAttribute('x2', xPos(clampedX));
        crosshair.setAttribute('visibility', 'visible');

        const rows = currentBands.map((band, b) => {
            const gain = compGainDb(band, clampedX, compSwitch.checked, expSwitch.checked);
            return `<span class="comp-swatch comp-swatch-${b + 1}"></span>${COMP_BANDS[b].name}: ${fmt(clampedX + gain)} dBFS (${gain < 0 ? '−' + fmt(-gain) : '±0'} dB)`;
        });
        tooltip.innerHTML = `<strong>Eingang ${fmt(clampedX)} dBFS</strong>${rows.join('<br>')}`;
        tooltip.hidden = false;
        const cardRect = card.getBoundingClientRect();
        let left = event.clientX - cardRect.left + 14;
        if (left + tooltip.offsetWidth > cardRect.width - 8) left = event.clientX - cardRect.left - tooltip.offsetWidth - 14;
        tooltip.style.left = `${left}px`;
        tooltip.style.top = `${event.clientY - cardRect.top + 14}px`;
    }
    hit.addEventListener('pointermove', showTooltip);
    hit.addEventListener('pointerleave', () => {
        tooltip.hidden = true;
        crosshair.setAttribute('visibility', 'hidden');
    });

    // Schalter: Expander-Zeile bzw. Kompressor-Zeilen ausgrauen
    function showSwitches() {
        inputs[0].forEach(input => { input.disabled = !expSwitch.checked; });
        inputs[1].forEach(input => { input.disabled = !compSwitch.checked; });
        inputs[2].forEach(input => { input.disabled = !compSwitch.checked; });
        draw();
    }

    function send() {
        const bands = readBands(true);
        if (!bands) return;
        const data = { compEnabled: compSwitch.checked ? 1 : 0, expEnabled: expSwitch.checked ? 1 : 0 };
        bands.forEach((band, b) => {
            data[`exp${b + 1}`] = band.expThreshold;
            data[`thr${b + 1}`] = band.threshold;
            data[`ratio${b + 1}`] = band.ratio;
        });
        sendPostRequest('/compressor', data, outputId);
    }

    compSwitch.addEventListener('change', () => { showSwitches(); send(); });
    expSwitch.addEventListener('change', () => { showSwitches(); send(); });
    $('compSend').addEventListener('click', send);
    $('compCopy').addEventListener('click', () => {
        ROWS.forEach((_, r) => inputs[r].forEach(input => { input.value = inputs[r][0].value; }));
        draw();
        setStatus(outputId, 'Werte von Band 1 übernommen – mit „Senden“ übertragen.', 'info');
    });

    return {
        // gespeicherte Werte vom ESP32 eintragen: { compEnabled, expEnabled, bands: [{ expThreshold, threshold, ratio }] }
        show(comp) {
            compSwitch.checked = comp.compEnabled !== false;
            expSwitch.checked = comp.expEnabled !== false;
            comp.bands.forEach((band, b) => {
                ROWS.forEach((row, r) => { inputs[r][b].value = fmt(band[row.key]); });
            });
            showSwitches();
        }
    };
})();


// -------------------------------------
// Einstellungen: vom ESP32 laden, alle an den DSP senden
// -------------------------------------

$('applyAll').addEventListener('click', () => {
    sendPostRequest('/applyAll', {}, 'outputSystem');
});


// -------------------------------------
// Sprungnavigation: aktiven Abschnitt beim Scrollen markieren
// -------------------------------------

(() => {
    const subnav = $('subnav');
    const chips = [...subnav.querySelectorAll('.chip')];
    const targets = chips.map(chip => document.querySelector(chip.getAttribute('href')));

    function setActive(index) {
        chips.forEach((chip, i) => chip.classList.toggle('active', i === index));
        // aktiven Chip in der (horizontal scrollbaren) Leiste sichtbar halten
        const chip = chips[index];
        const left = chip.offsetLeft - (subnav.clientWidth - chip.offsetWidth) / 2;
        subnav.scrollTo({ left, behavior: 'smooth' });
    }

    function update() {
        const offset = $('subnav').getBoundingClientRect().bottom + 40;
        // Karten in derselben Zeile (gleiche Oberkante) -> die erste der Zeile markieren
        let active = 0;
        let activeTop = -Infinity;
        targets.forEach((el, i) => {
            const top = el.getBoundingClientRect().top;
            if (top <= offset && top > activeTop + 1) {
                active = i;
                activeTop = top;
            }
        });
        // ganz unten angekommen -> letzten Abschnitt markieren
        if (window.innerHeight + window.scrollY >= document.body.scrollHeight - 2) {
            active = targets.length - 1;
        }
        if (!chips[active].classList.contains('active')) setActive(active);
    }

    let ticking = false;
    window.addEventListener('scroll', () => {
        if (ticking) return;
        ticking = true;
        requestAnimationFrame(() => { update(); ticking = false; });
    }, { passive: true });
    update();
})();


// -------------------------------------
// Diagnose: Pegel pro Band vorher (Eingang) / nachher (Ausgang)
// Daten kommen per Bluetooth (Feld "Rta", siehe transport.js), Quelle: Meter::getBinary() in der Firmware.
// Die Bandfrequenzen liest der ESP32 aus dem DSP (GET /settings -> "rtaFreqs").
// Oben: Hantel-Diagramm (heller Punkt = vorher, dunkler Punkt = nachher),
// unten: Änderung pro Band (Anhebung blau, Absenkung rot), dazu drei Kennzahlen.
// -------------------------------------

const RTA_BAND_COUNT = 8; // muss zu NUM_RTA_BANDS (include/IO.h) passen
// Nur Ersatz, bis die Frequenzen aus dem DSP gelesen sind (Stand Export 28.11.2026)
const RTA_DEFAULT_FREQUENCIES = [100, 1100, 2100, 3100, 4100, 5100, 6100, 7100];
const RTA_LEVEL_RANGE = { min: -100, max: 0, step: 20 }; // dBFS, oberes Diagramm
const RTA_DIFF_RANGE = { min: -30, max: 30, step: 15 };  // dB, unteres Diagramm
const RTA_SILENCE_DB = -90;  // ist "vorher" leiser, ist die Änderung nicht aussagekräftig
const RTA_FLOOR_DB = -119.9; // Firmware begrenzt Stille auf -120 dB
const RTA_SMOOTH_MS = 120;   // Zeitkonstante der Anzeige-Glättung

const rta = (() => {
    const SVG_NS = 'http://www.w3.org/2000/svg';
    const WIDTH = 640;
    const PAD = { left: 44, right: 8, top: 12, bottom: 24 };
    const plotW = WIDTH - PAD.left - PAD.right;
    const bandW = plotW / RTA_BAND_COUNT;
    const card = $('sectionRta');
    const tooltip = $('rtaTooltip');
    const statusId = 'rtaStatus';
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let freqs = RTA_DEFAULT_FREQUENCIES.slice();
    let channel = store.get('rtaChannel', 'L') === 'R' ? 'R' : 'L';
    let removeGains = store.get('rtaRemoveGains', false) === true;
    let lastData = null;  // letzte Nachricht vom ESP
    let rows = [];        // Zielwerte pro Band { pre, post, diff } für Tooltip, Kennzahlen und Tabelle
    let hoverBand = null;
    let frozen = false;

    const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
    const num = v => v.toFixed(1).replace('.', ',').replace('-', '−');
    const formatFreq = f => (f >= 1000 ? `${String(Math.round(f / 100) / 10).replace('.', ',')} kHz` : `${Math.round(f)} Hz`);
    const formatFreqShort = f => (f >= 1000 ? `${Math.round(f / 100) / 10}k` : `${Math.round(f)}`);
    const formatLevel = v => (v === null ? '–' : v <= RTA_FLOOR_DB ? '−∞' : `${num(v)} dBFS`);
    const formatDiff = v => (v === null ? '–' : `${v > 0.05 ? '+' : ''}${num(v)} dB`);
    const center = i => PAD.left + i * bandW + bandW / 2;

    function svgEl(tag, attrs, parent) {
        const el = document.createElementNS(SVG_NS, tag);
        for (const [key, value] of Object.entries(attrs)) el.setAttribute(key, value);
        if (parent) parent.appendChild(el);
        return el;
    }

    // Balken zwischen Grundlinie y0 und Datenende y1, abgerundet nur am Datenende
    function barPath(x, y0, y1, w) {
        const h = Math.abs(y1 - y0);
        if (h < 0.5) return '';
        const r = Math.min(4, w / 2, h);
        const dir = y1 < y0 ? 1 : -1; // nach oben: +1
        const yr = y1 + dir * r;
        return `M${x},${y0}V${yr}Q${x},${y1} ${x + r},${y1}H${x + w - r}Q${x + w},${y1} ${x + w},${yr}V${y0}Z`;
    }

    // Gerüst eines Diagramms: Raster, y-Achse, Bandbeschriftung, Hover-Spalten
    function createFrame(containerId, height, range, baseline, label) {
        const plotH = height - PAD.top - PAD.bottom;
        const y = v => PAD.top + (range.max - clamp(v, range.min, range.max)) / (range.max - range.min) * plotH;
        const svg = svgEl('svg', { viewBox: `0 0 ${WIDTH} ${height}`, role: 'img', 'aria-label': label });

        const columns = [];
        for (let i = 0; i < RTA_BAND_COUNT; i++) {
            columns.push(svgEl('rect', { class: 'rta-column', x: PAD.left + i * bandW + 2, y: PAD.top, width: bandW - 4, height: plotH, rx: 6 }, svg));
        }
        for (let v = range.min; v <= range.max; v += range.step) {
            svgEl('line', { class: v === baseline ? 'axis' : 'grid', x1: PAD.left, x2: WIDTH - PAD.right, y1: y(v), y2: y(v) }, svg);
            svgEl('text', { x: PAD.left - 8, y: y(v) + 4, 'text-anchor': 'end' }, svg).textContent = v > 0 ? `+${v}` : `${v}`;
        }
        const labels = [];
        for (let i = 0; i < RTA_BAND_COUNT; i++) {
            labels.push(svgEl('text', { class: 'rta-band-label', x: center(i), y: height - 6, 'text-anchor': 'middle' }, svg));
        }

        const marks = svgEl('g', {}, svg);
        // Hover-Flächen über die ganze Bandbreite (größer als die Markierungen)
        for (let i = 0; i < RTA_BAND_COUNT; i++) {
            const hit = svgEl('rect', { class: 'hit', x: PAD.left + i * bandW, y: 0, width: bandW, height }, svg);
            hit.addEventListener('pointerenter', e => showTooltip(i, e));
            hit.addEventListener('pointermove', e => showTooltip(i, e));
            hit.addEventListener('pointerleave', hideTooltip);
        }

        $(containerId).appendChild(svg);
        return { y, marks, columns, labels };
    }

    // Oberes Diagramm: Hantel pro Band
    const level = createFrame('rtaLevelChart', 230, RTA_LEVEL_RANGE, RTA_LEVEL_RANGE.min, 'Pegel pro Band vorher und nachher in dBFS');
    const dumbbells = [];
    for (let i = 0; i < RTA_BAND_COUNT; i++) {
        dumbbells.push({
            connector: svgEl('line', { class: 'rta-connector', x1: center(i), x2: center(i), y1: 0, y2: 0, visibility: 'hidden' }, level.marks),
            pre: svgEl('circle', { class: 'rta-pre', cx: center(i), cy: 0, r: 6, visibility: 'hidden' }, level.marks),
            post: svgEl('circle', { class: 'rta-post', cx: center(i), cy: 0, r: 7, visibility: 'hidden' }, level.marks)
        });
    }

    // Unteres Diagramm: Änderung als Balken ab 0 dB
    const diff = createFrame('rtaDiffChart', 150, RTA_DIFF_RANGE, 0, 'Änderung pro Band in dB');
    const diffBarW = Math.min(22, bandW * 0.4);
    const diffBars = [];
    for (let i = 0; i < RTA_BAND_COUNT; i++) {
        diffBars.push(svgEl('path', { class: 'rta-bar rta-up', d: '' }, diff.marks));
    }

    // Tabelle (Zugänglichkeit + genaue Werte), letzte Zeile = Ausgangspegel zum Vergleich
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
    const tableCells = [];
    for (let i = 0; i < RTA_BAND_COUNT; i++) tableCells.push(tableRow('').cells);
    const meterRow = tableRow('Ausgangspegel (gesamt)');
    meterRow.tr.className = 'rta-meter-row';

    // Beschriftungen an die (aus dem DSP gelesenen) Frequenzen anpassen
    function relabel() {
        freqs.forEach((f, i) => {
            level.labels[i].textContent = formatFreqShort(f);
            diff.labels[i].textContent = formatFreqShort(f);
            tableCells[i][0].textContent = formatFreq(f);
        });
    }
    relabel();

    // --- Anzeige mit Glättung: Zielwerte (rows) werden in shown weich angefahren ---
    const shown = Array.from({ length: RTA_BAND_COUNT }, () => ({ pre: null, post: null, diff: null }));
    let lastFrame = null;
    let animating = false;
    let lastFrameRan = 0; // Zeitpunkt des letzten Animations-Frames (bzw. der Anforderung)

    function step(current, target, k) {
        if (target === null) return null;
        if (current === null) return target; // erscheint: direkt an die Stelle, nicht von unten einfliegen
        const next = current + (target - current) * k;
        return Math.abs(target - next) < 0.05 ? target : next;
    }

    function drawBand(i) {
        const s = shown[i];
        const d = dumbbells[i];
        const preVisible = s.pre !== null && s.pre > RTA_FLOOR_DB;
        const postVisible = s.post !== null && s.post > RTA_FLOOR_DB;
        const yPre = level.y(preVisible ? s.pre : RTA_LEVEL_RANGE.min);
        const yPost = level.y(postVisible ? s.post : RTA_LEVEL_RANGE.min);
        d.pre.setAttribute('cy', yPre);
        d.pre.setAttribute('visibility', preVisible ? 'visible' : 'hidden');
        d.post.setAttribute('cy', yPost);
        d.post.setAttribute('visibility', postVisible ? 'visible' : 'hidden');
        d.connector.setAttribute('y1', yPre);
        d.connector.setAttribute('y2', yPost);
        d.connector.setAttribute('visibility', preVisible && postVisible ? 'visible' : 'hidden');

        const value = s.diff === null ? 0 : s.diff;
        diffBars[i].setAttribute('d', barPath(center(i) - diffBarW / 2, diff.y(0), diff.y(value), diffBarW));
        diffBars[i].setAttribute('class', `rta-bar ${value >= 0 ? 'rta-up' : 'rta-down'}`);
    }

    function frame(now) {
        lastFrameRan = performance.now();
        const dt = lastFrame === null ? 16 : Math.min(200, now - lastFrame);
        lastFrame = now;
        const k = reduceMotion ? 1 : 1 - Math.exp(-dt / RTA_SMOOTH_MS);
        let moving = false;
        for (let i = 0; i < RTA_BAND_COUNT; i++) {
            const target = rows[i] || { pre: null, post: null, diff: null };
            for (const key of ['pre', 'post', 'diff']) {
                shown[i][key] = step(shown[i][key], target[key], k);
                if (shown[i][key] !== target[key]) moving = true;
            }
            drawBand(i);
        }
        if (moving) {
            requestAnimationFrame(frame);
        } else {
            animating = false;
            lastFrame = null;
        }
    }

    // Ohne Animation direkt auf die Zielwerte springen
    function snapAll() {
        for (let i = 0; i < RTA_BAND_COUNT; i++) {
            const target = rows[i] || { pre: null, post: null, diff: null };
            shown[i] = { pre: target.pre, post: target.post, diff: target.diff };
            drawBand(i);
        }
    }

    // Startet die weiche Animation. Kommen keine Animations-Frames an (Tab im Hintergrund,
    // eingebettete Browser-Ansicht, Energiesparmodus), wird direkt gezeichnet, damit die
    // Grafik nie auf alten Werten stehen bleibt.
    function startAnimation() {
        if (reduceMotion || document.hidden) {
            snapAll();
            return;
        }
        if (animating) {
            if (performance.now() - lastFrameRan > 300) snapAll(); // Frames hängen -> direkt zeichnen
            return;
        }
        animating = true;
        lastFrameRan = performance.now();
        requestAnimationFrame(frame);
    }

    function setStat(valueId, noteId, value, note) {
        $(valueId).textContent = value;
        $(noteId).textContent = note || ' ';
    }

    function updateStats() {
        const valid = rows.map((row, i) => ({ diff: row.diff, i })).filter(r => r.diff !== null);
        if (valid.length === 0) {
            setStat('rtaStatBoost', 'rtaStatBoostBand', '–');
            setStat('rtaStatCut', 'rtaStatCutBand', '–');
            setStat('rtaStatMean', 'rtaStatMeanNote', '–');
            return;
        }
        const max = valid.reduce((a, b) => (b.diff > a.diff ? b : a));
        const min = valid.reduce((a, b) => (b.diff < a.diff ? b : a));
        const mean = valid.reduce((sum, r) => sum + r.diff, 0) / valid.length;

        if (max.diff > 0.05) setStat('rtaStatBoost', 'rtaStatBoostBand', formatDiff(max.diff), `bei ${formatFreq(freqs[max.i])}`);
        else setStat('rtaStatBoost', 'rtaStatBoostBand', 'keine');
        if (min.diff < -0.05) setStat('rtaStatCut', 'rtaStatCutBand', formatDiff(min.diff), `bei ${formatFreq(freqs[min.i])}`);
        else setStat('rtaStatCut', 'rtaStatCutBand', 'keine');
        setStat('rtaStatMean', 'rtaStatMeanNote', formatDiff(mean),
            valid.length === RTA_BAND_COUNT ? 'über alle Bänder' : `über ${valid.length} von ${RTA_BAND_COUNT} Bändern`);
    }

    function showTooltip(band, event) {
        hoverBand = band;
        [level, diff].forEach(chart => chart.columns.forEach((col, i) => col.classList.toggle('active', i === band)));

        const row = rows[band];
        tooltip.innerHTML = `<strong>${formatFreq(freqs[band])} · Kanal ${channel}</strong>` +
            `<span class="rta-dot rta-dot-pre"></span>vorher: ${row ? formatLevel(row.pre) : '–'}<br>` +
            `<span class="rta-dot rta-dot-post"></span>nachher: ${row ? formatLevel(row.post) : '–'}<br>` +
            `Änderung: ${row ? formatDiff(row.diff) : '–'}`;
        tooltip.hidden = false;

        if (event) {
            // Position relativ zur Karte, am rechten Rand nach links klappen
            const cardRect = card.getBoundingClientRect();
            let left = event.clientX - cardRect.left + 14;
            if (left + tooltip.offsetWidth > cardRect.width - 8) {
                left = event.clientX - cardRect.left - tooltip.offsetWidth - 14;
            }
            tooltip.style.left = `${left}px`;
            tooltip.style.top = `${event.clientY - cardRect.top + 14}px`;
        }
    }

    function hideTooltip() {
        hoverBand = null;
        tooltip.hidden = true;
        [level, diff].forEach(chart => chart.columns.forEach(col => col.classList.remove('active')));
    }

    function render() {
        if (!lastData || !lastData.Rta) {
            setStatus(statusId, 'Warte auf Daten vom ESP …', 'info');
            return;
        }
        const pre = lastData.Rta[`pre${channel}`] || [];
        const post = lastData.Rta[`post${channel}`] || [];
        const gains = lastData.Gains || { pre: 0, post: 0 };
        const gainOffset = removeGains ? (Number(gains.pre) || 0) + (Number(gains.post) || 0) : 0;
        const muted = $('muteCheckbox').checked;

        let silentBands = 0;
        rows = [];
        for (let i = 0; i < RTA_BAND_COUNT; i++) {
            const p = Number.isFinite(pre[i]) ? pre[i] : null;
            const q = Number.isFinite(post[i]) ? post[i] : null;
            const tooQuiet = p === null || p < RTA_SILENCE_DB;
            if (tooQuiet) silentBands++;
            const change = (tooQuiet || q === null || muted) ? null : q - p - gainOffset;
            rows.push({ pre: p, post: q, diff: change });
            tableCells[i][1].textContent = formatLevel(p);
            tableCells[i][2].textContent = formatLevel(q);
            tableCells[i][3].textContent = formatDiff(change);
        }

        // Breitbandiger Ausgangspegel (gleiche Messstelle wie "nachher") zum Plausibilitäts-Vergleich
        const meter = Number(channel === 'L' ? lastData.Left : lastData.Right);
        meterRow.cells[2].textContent = Number.isFinite(meter) ? formatLevel(meter) : '−∞';

        updateStats();
        startAnimation();

        if (muted) {
            setStatus(statusId, 'Ausgang ist stumm geschaltet – keine Änderung berechenbar.', 'info');
        } else if (silentBands === RTA_BAND_COUNT) {
            setStatus(statusId, 'Kein Eingangssignal – die Änderung erscheint, sobald Musik läuft.', 'info');
        } else if (removeGains) {
            setStatus(statusId, `Herausgerechnet: Pre ${formatDiff(Number(gains.pre) || 0)}, Post ${formatDiff(Number(gains.post) || 0)}.`, 'info');
        } else {
            setStatus(statusId, '', 'info');
        }

        if (hoverBand !== null && !tooltip.hidden) showTooltip(hoverBand, null); // Inhalt aktualisieren, Position bleibt
    }

    // Bedienelemente
    const channelButtons = [...card.querySelectorAll('[data-channel]')];
    function setChannel(value) {
        channel = value;
        store.set('rtaChannel', value);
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
        store.set('rtaRemoveGains', removeGains);
        render();
    });

    const tableToggle = $('rtaTableToggle');
    tableToggle.addEventListener('click', () => {
        const wrap = $('rtaTableWrap');
        wrap.hidden = !wrap.hidden;
        tableToggle.setAttribute('aria-expanded', String(!wrap.hidden));
        tableToggle.textContent = wrap.hidden ? 'Als Tabelle' : 'Tabelle ausblenden';
    });

    $('muteCheckbox').addEventListener('change', render);

    // Anzeige anhalten: neue Werte werden ignoriert, bis wieder fortgesetzt wird
    const freezeButton = $('rtaFreeze');
    freezeButton.addEventListener('click', () => {
        frozen = !frozen;
        freezeButton.setAttribute('aria-pressed', String(frozen));
        freezeButton.textContent = frozen ? 'Anzeige fortsetzen' : 'Anzeige anhalten';
        card.classList.toggle('is-frozen', frozen);
        if (!frozen) render();
    });

    setChannel(channel);

    return {
        update(data) {
            if (frozen) return;
            lastData = data;
            render();
        },

        // Bandfrequenzen aus dem DSP übernehmen: { preL, preR, postL, postR } in Hz (0 = nicht lesbar)
        setFrequencies(rtaFreqs) {
            const info = $('rtaFreqInfo');
            const blocks = rtaFreqs ? ['preL', 'preR', 'postL', 'postR'].map(key => rtaFreqs[key] || []) : [];
            const readable = blocks.length === 4 && blocks.every(b => b.length === RTA_BAND_COUNT && b.every(f => f > 0));
            if (!readable) {
                info.textContent = 'Bandfrequenzen konnten nicht aus dem DSP gelesen werden – Anzeige nutzt Ersatzwerte. ' +
                    'Läuft der DSP und ist der USBi abgezogen?';
                info.dataset.type = 'warn';
                return;
            }
            freqs = blocks[0].slice();
            relabel();
            // Alle 4 Messpunkte sollten gleich eingestellt sein, sonst ist vorher/nachher nicht vergleichbar
            const mismatch = blocks.some(b => b.some((f, i) => Math.abs(f - freqs[i]) > Math.max(5, freqs[i] * 0.02)));
            info.textContent = `Bänder (aus dem DSP gelesen): ${freqs.map(formatFreq).join(', ')}` +
                (mismatch ? ' – ACHTUNG: Die 4 Diagnose-Blöcke haben unterschiedliche Frequenzen.' : '');
            info.dataset.type = mismatch ? 'warn' : 'info';
        }
    };
})();


// -------------------------------------
// Diagnose-Bypass: EQ, Kompressor, Expander, Limiter vorübergehend umgehen
// Die Firmware schreibt dafür neutrale Werte in den DSP; nichts davon wird gespeichert.
// -------------------------------------

const DIAG_BYPASS_NAMES = { eq: 'EQ', comp: 'Kompressor', exp: 'Expander', limiter: 'Limiter' };

const diagBypassUI = (() => {
    const state = { eq: false, comp: false, exp: false, limiter: false };
    const buttons = [...document.querySelectorAll('[data-bypass]')];
    const statusId = 'rtaBypassStatus';

    // Sprung-Chips der umgangenen Teile durchstreichen (eigene Klasse, damit der echte Bypass unberührt bleibt)
    function chipsFor(key) {
        if (key === 'eq') return [...document.querySelectorAll('[id^="chipFilter"]')];
        if (key === 'comp' || key === 'exp') return [$('chipComp')];
        if (key === 'limiter') return [$('chipLimiter')];
        return [];
    }

    function show() {
        buttons.forEach(btn => {
            const active = state[btn.dataset.bypass];
            btn.classList.toggle('active', active);
            btn.setAttribute('aria-pressed', String(active));
        });
        // Kompressor-Chip nur durchstreichen, wenn Kompressor UND Expander umgangen sind
        Object.keys(state).forEach(key => chipsFor(key).forEach(chip => chip.classList.remove('is-diag-bypassed')));
        Object.keys(state).forEach(key => {
            const on = key === 'comp' || key === 'exp' ? state.comp && state.exp : state[key];
            if (on) chipsFor(key).forEach(chip => chip.classList.add('is-diag-bypassed'));
        });

        // Hinweis oben, damit ein vergessener Bypass auffällt
        const names = Object.keys(state).filter(key => state[key]).map(key => DIAG_BYPASS_NAMES[key]);
        setStatus('outputSystem', names.length
            ? `Zur Diagnose umgangen: ${names.join(', ')} – nicht gespeichert, nach Neustart wieder aktiv.`
            : '', 'warn');
    }

    // Antwort des ESP32 ("Umgangen: …" oder Fehler) erscheint unter den Knöpfen
    function send() {
        show();
        sendPostRequest('/diagBypass', {
            eq: state.eq ? 1 : 0,
            comp: state.comp ? 1 : 0,
            exp: state.exp ? 1 : 0,
            limiter: state.limiter ? 1 : 0
        }, statusId);
    }

    function setAll(value) {
        Object.keys(state).forEach(key => { state[key] = value; });
        send();
    }

    buttons.forEach(btn => btn.addEventListener('click', () => {
        state[btn.dataset.bypass] = !state[btn.dataset.bypass];
        send();
    }));
    $('bypassAll').addEventListener('click', () => setAll(true));
    $('bypassNone').addEventListener('click', () => setAll(false));

    return {
        // Zustand vom ESP32 übernehmen (z. B. nach dem Neuladen der Seite)
        show(diag) {
            if (!diag) return;
            Object.keys(state).forEach(key => { state[key] = diag[key] === true; });
            show();
            const names = Object.keys(state).filter(key => state[key]).map(key => DIAG_BYPASS_NAMES[key]);
            if (names.length) setStatus(statusId, `Umgangen: ${names.join(', ')}`, 'warn');
        }
    };
})();


// -------------------------------------
// Messwerte (Pegel L/R + Diagnose) vom ESP32 per Bluetooth (transport.js)
// -------------------------------------

DspTransport.bindStatus($('connectionStatus'), $('outputSignalLeds'));

// Großer Verbindungsknopf oben (sichtbar, solange nicht verbunden)
(() => {
    const box = $('bleConnectBox');
    const button = $('bleConnect');
    const hint = $('bleConnectHint');
    if (!DspTransport.bluetoothSupported) {
        box.hidden = false;
        box.classList.add('is-unsupported');
        button.hidden = true;
        hint.textContent = 'Dieser Browser kann kein Bluetooth (Web Bluetooth). Bitte Chrome oder Edge verwenden ' +
            '(Android, Windows, macOS) – nicht Firefox, Safari oder Chrome auf dem iPhone.';
        return;
    }

    button.addEventListener('click', () => DspTransport.connect());
    DspTransport.onStatus(status => {
        box.hidden = status.state === 'ok';
        button.disabled = status.state === 'pending';
        button.textContent = status.state === 'pending' ? 'Verbinde …' : 'Per Bluetooth verbinden';
    });
})();
DspTransport.onMeter(data => {
    if (!$('liveMeter').checked) return; // z. B. während der Kalibrierung kurz eingeschaltet
    handleChannelLevel(data.Left, 'channelSignalLedL', 'signalLedL');
    handleChannelLevel(data.Right, 'channelSignalLedR', 'signalLedR');
    const spl = dbfsToSpl(sumLevelsDb(data.Left, data.Right));
    $('meterSpl').textContent = spl === null ? '' : `Am Hörplatz ≈ ${Math.round(spl)} dB SPL (L+R)`;
    if (data.Rta) rta.update(data);
});


// -------------------------------------
// Live-Messwerte ein/aus (Pegel + Diagnose). Aus = der ESP32 fragt den DSP nicht ab,
// weil die laufende Abfrage ein Störgeräusch verursachen kann. Standard: aus.
// -------------------------------------

const liveMeterUI = (() => {
    const box = $('liveMeter');

    function apply(enabled, save = true) {
        box.checked = enabled;
        if (save) store.set('liveMeter', enabled);
        DspTransport.setMeterEnabled(enabled);
        $('liveMeterHint').hidden = enabled;
        if (!enabled) {
            ['L', 'R'].forEach(ch => {
                $(`channelSignalLed${ch}`).textContent = '–';
                $(`signalLed${ch}`).className = 'led';
            });
            $('meterSpl').textContent = '';
            setStatus('rtaStatus', 'Live-Messwerte sind aus – oben bei „Ausgangspegel“ einschalten.', 'info');
        } else {
            setStatus('rtaStatus', 'Warte auf Daten vom ESP32 …', 'info');
        }
    }

    box.addEventListener('change', () => apply(box.checked));
    apply(store.get('liveMeter', false) === true, false);

    return { isOn: () => box.checked };
})();


// -------------------------------------
// Kalibrierung: dB SPL am Hörplatz = Ausgangspegel in dBFS (L und R zusammen) + Versatz.
// Wird in calibrate.js gemessen und auf dem ESP32 gespeichert (Befehl /calibration).
// -------------------------------------

const calibrationState = { valid: false, offset: 0 };

// Pegel von L und R zu einem Gesamtpegel zusammenfassen (Leistungen addieren)
function sumLevelsDb(left, right) {
    const power = [left, right]
        .map(v => Number(v))
        .filter(Number.isFinite)
        .reduce((sum, db) => sum + Math.pow(10, db / 10), 0);
    return power > 0 ? 10 * Math.log10(power) : -Infinity;
}

// dBFS -> dB SPL, null wenn nicht kalibriert oder kein Wert
function dbfsToSpl(db) {
    return calibrationState.valid && Number.isFinite(db) ? db + calibrationState.offset : null;
}

function updateLimiterSpl() {
    const threshold = parseFloat(normalizeNumber($('limiterInput').value));
    const spl = dbfsToSpl(threshold);
    $('limiterSpl').textContent = spl === null ? '' : `Grenze am Hörplatz ≈ ${Math.round(spl)} dB SPL (Spitzenpegel)`;
}

function setCalibrationState(calibration) {
    calibrationState.valid = !!(calibration && calibration.valid);
    calibrationState.offset = calibrationState.valid ? Number(calibration.offset) || 0 : 0;
    updateLimiterSpl();
    if (!calibrationState.valid) $('meterSpl').textContent = '';
}

$('limiterInput').addEventListener('input', updateLimiterSpl);
$('limiterSlider').addEventListener('input', updateLimiterSpl);


// -------------------------------------
// Gespeicherte Einstellungen vom ESP32 laden und in alle Felder eintragen
// (der ESP32 ist die einzige Quelle, der Browser speichert keine DSP-Werte)
// -------------------------------------

async function loadSettings() {
    setStatus('outputSystem', 'Lade Einstellungen vom ESP32 …', 'info');
    try {
        const settings = await DspTransport.getSettings();

        showGain('Pre', settings.preGain);
        showGain('Post', settings.postGain);
        settings.filters.forEach((filter, i) => {
            if (i < FILTER_COUNT) showFilter(i + 1, filter);
        });
        $('muteCheckbox').checked = settings.mute === 0; // 0 = stumm
        limiterUI.show(settings.limiter);
        compressorUI.show(settings.compressor);
        setCalibrationState(settings.calibration);
        if (typeof calibrationUI !== 'undefined') calibrationUI.show(settings.calibration);

        setStatus('outputSystem', '', 'info');
        diagBypassUI.show(settings.diagBypass); // setzt ggf. den Hinweis oben
        rta.setFrequencies(settings.rtaFreqs);  // Bandfrequenzen der Diagnose aus dem DSP
    } catch (err) {
        console.error('Einstellungen konnten nicht geladen werden:', err);
        setStatus('outputSystem', 'Einstellungen konnten nicht vom ESP32 geladen werden: ' + err.message, 'error');
    }
}

// -------------------------------------
// Ansichten: Equalizer und Hörtest auf einer Seite (Bluetooth-Verbindung bleibt beim Wechsel bestehen)
// -------------------------------------

(() => {
    const tabs = [...document.querySelectorAll('.tabs [data-view]')];
    const VIEW_HASHES = { viewHoertest: '#hoertest', viewCalibration: '#kalibrierung' };
    const subnav = $('subnav');

    function showView(viewId) {
        tabs.forEach(tab => {
            const active = tab.dataset.view === viewId;
            tab.classList.toggle('active', active);
            if (active) tab.setAttribute('aria-current', 'page');
            else tab.removeAttribute('aria-current');
            $(tab.dataset.view).hidden = !active;
        });
        subnav.hidden = viewId !== 'viewEq'; // Sprungnavigation gibt es nur im Equalizer
        history.replaceState(null, '', VIEW_HASHES[viewId] || location.pathname + location.search);
        window.scrollTo(0, 0);
        // Der Hörtest sendet Filter und Pre Gain -> im Equalizer den aktuellen Stand zeigen
        if (viewId === 'viewEq' && DspTransport.isReady()) loadSettings();
    }

    tabs.forEach(tab => tab.addEventListener('click', event => {
        event.preventDefault();
        showView(tab.dataset.view);
    }));

    const startView = Object.keys(VIEW_HASHES).find(id => VIEW_HASHES[id] === location.hash);
    if (startView) showView(startView);
})();


// -------------------------------------
// PWA: Offline-Betrieb und Installation (nur über HTTPS wie GitHub Pages oder localhost)
// -------------------------------------

if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    navigator.serviceWorker.register('sw.js').catch(err => console.warn('Service Worker nicht registriert:', err));
}


// Einstellungen laden, sobald eine Bluetooth-Verbindung besteht (auch nach jedem Wiederverbinden)
DspTransport.onReady(loadSettings);
