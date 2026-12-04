// -------------------------------------
// Gemeinsame Hilfen für die Darstellung
// -------------------------------------

export const $ = id => document.getElementById(id);

// Statuszeile unter einer Karte setzen. type: 'ok' | 'error' | 'info' | 'warn' (Farbe per CSS)
export function setStatus(elementOrId, text, type = 'info') {
    const el = typeof elementOrId === 'string' ? $(elementOrId) : elementOrId;
    el.textContent = text;
    el.dataset.type = type;
}

// Auswahl aus mehreren Knöpfen: den aktiven hervorheben
export const setPressed = (buttons, isActive) => buttons.forEach(button => {
    button.classList.toggle('active', isActive(button));
    button.setAttribute('aria-pressed', String(isActive(button)));
});

// Befehl ausführen und das Ergebnis in der Statuszeile zeigen ("Sende …" -> "✓ Antwort" / "Fehler: …").
// action: Funktion, die ein Promise mit dem Antworttext liefert. Gibt true bei Erfolg zurück.
export async function runCommand(statusId, action) {
    setStatus(statusId, 'Sende …', 'info');
    try {
        const text = await action();
        setStatus(statusId, '✓ ' + text, 'ok');
        return true;
    } catch (err) {
        console.error(err);
        setStatus(statusId, 'Fehler: ' + err.message, 'error');
        return false;
    }
}

// Enter in einem Eingabefeld löst den zugehörigen Knopf aus
export function sendOnEnter(input, button) {
    input.addEventListener('keydown', event => {
        if (event.key === 'Enter') {
            event.preventDefault();
            button.click();
        }
    });
}

// Slider und Textfeld koppeln: Slider bewegt -> Text; Text getippt -> Slider; Slider losgelassen -> onCommit
export function linkSliderAndInput(slider, input, onCommit) {
    slider.addEventListener('input', () => { input.value = slider.value; });
    slider.addEventListener('change', onCommit);
    input.addEventListener('input', () => {
        const value = String(input.value).trim().replace(',', '.');
        if (/^-?\d+(?:\.\d+)?$/.test(value)) slider.value = value;
    });
}

// SVG-Element erzeugen
const SVG_NS = 'http://www.w3.org/2000/svg';
export function svgEl(tag, attrs = {}, parent = null) {
    const el = document.createElementNS(SVG_NS, tag);
    for (const [key, value] of Object.entries(attrs)) el.setAttribute(key, value);
    if (parent) parent.appendChild(el);
    return el;
}

// Tooltip neben dem Mauszeiger, relativ zur Karte; am rechten Rand nach links klappen
export function placeTooltip(tooltip, card, event) {
    const cardRect = card.getBoundingClientRect();
    let left = event.clientX - cardRect.left + 14;
    if (left + tooltip.offsetWidth > cardRect.width - 8) {
        left = event.clientX - cardRect.left - tooltip.offsetWidth - 14;
    }
    tooltip.style.left = `${left}px`;
    tooltip.style.top = `${event.clientY - cardRect.top + 14}px`;
}
