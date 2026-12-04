// -------------------------------------
// Messwerte aus "Kalibrierung & Hörtest", gespeichert im Browser. Jeder Schritt speichert nur seinen Teil.
//   noise    leiseste Lautstärke: { level, notHeard }
//   room     Einmessen:           { offset, bandOffsets, ambientSpl }
//   hearing  Hörtest:             { thresholds: [{ level, notHeard }] }
//   loud     Obergrenze:          { bands: [{ level, atMax }] } oder { skipped: true }
//   hiss     Grundrauschen:       { bands: [dBFS] } oder { skipped: true }
// Noch nicht gemessen: null
// -------------------------------------

import { PREF_KEYS, preferences } from './preferences.js';

const KEYS = {
    noise: PREF_KEYS.fittingNoise, room: PREF_KEYS.fittingRoom, hearing: PREF_KEYS.fittingHearing,
    loud: PREF_KEYS.fittingLoud, hiss: PREF_KEYS.fittingHiss
};

export function createFittingData() {
    const data = Object.fromEntries(Object.entries(KEYS).map(([name, key]) => [name, preferences.get(key, null)]));
    data.save = (name, value) => {
        data[name] = value;
        preferences.set(KEYS[name], value);
    };
    return data;
}
