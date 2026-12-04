// -------------------------------------
// Zentraler Zustand der Weboberfläche. Die Darstellung liest daraus und zeichnet neu,
// wenn sich etwas ändert (subscribe). Geändert wird er nur in main.js bzw. über Aktionen.
//
// Felder:
//   connection   { state: 'ok' | 'error' | 'pending', text, clickable }  Bluetooth-Verbindung
//   settings     gespeicherte Einstellungen vom ESP32 (Befehl /settings) oder null
//   loadError    Text, wenn die Einstellungen nicht geladen werden konnten
//   calibration  { valid, offset, table }  dB SPL = dBFS + offset; table: Messtabelle oder null (logic/calibration.js)
//   rtaScale     Umrechnung der Bandpegel in dBFS (logic/level-fit.js), null = noch nicht abgeglichen
//   hearing      Hörschwelle je Band in dB SPL oder null
//   diagBypass   { pre, eq, comp, exp, limiter }  vorübergehend umgangen
//   rtaFreqs     Bandfrequenzen der Diagnose vom ESP32 (oder null)
//   liveMeter    Live-Messwerte eingeschaltet?
//   meter        letzte Messwerte { Left, Right, Gains, Rta } oder null
//   view         sichtbare Ansicht: 'viewEq' | 'viewFitting'
// -------------------------------------

export function createStore(initialState) {
    let state = { ...initialState };
    const listeners = new Set();

    return {
        get: () => state,

        // Teil des Zustands ändern; Abonnenten bekommen (neuer Zustand, geänderte Felder)
        set(patch) {
            state = { ...state, ...patch };
            listeners.forEach(listener => listener(state, patch));
        },

        // listener(state, patch) bei jeder Änderung; mit keys nur, wenn eins dieser Felder geändert wurde.
        // Gibt eine Funktion zum Abmelden zurück.
        subscribe(listener, keys = null) {
            const wrapped = keys
                ? (s, patch) => { if (keys.some(key => key in patch)) listener(s, patch); }
                : listener;
            listeners.add(wrapped);
            return () => listeners.delete(wrapped);
        }
    };
}
