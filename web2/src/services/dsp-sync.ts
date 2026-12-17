// Abgleich Oberfläche ↔ ESP32. Der ESP32 ist die einzige Quelle für DSP-Einstellungen.
//
//   Verbinden      → /settings laden und in dspSettings übernehmen (ersetzt, was offline verstellt wurde)
//   jede Änderung  → nur die geänderten Teile senden (Unterschied alt/neu), egal woher sie kommt
//                    (Erweitert, Einfach, Kalibrierung, Varianten). Regler-Flut fasst die Warteschlange
//                    zusammen ("neuester Wert gewinnt").
//   Umgehen        → Diagnose "Zum Vergleich umgehen" und "Original hören" ergeben zusammen /diagBypass
//
// Ohne Verbindung wird nichts gesendet; die Werte bleiben nur als Vorschau im Browser.
import { createStore } from './store';
import { ble, BleError } from './ble';
import {
  applyAll as apiApplyAll,
  loadSettings,
  resetDevice,
  sendCompressor,
  sendDiagBypass,
  sendFilter,
  sendFilterBypass,
  sendLimiter,
  sendMute,
  sendPostGain,
  sendPreGain,
  type DiagBypassFlags,
} from './dsp-api';
import { dspSettings, type DspSettings, type Filter } from '../settings/dsp-store';
import { simpleSettings, updateSimple } from '../settings/simple-store';
import { diagnosis, updateDiagnosis } from '../diagnosis/store';

export interface SyncState {
  /** Einstellungen werden gerade vom ESP32 geladen */
  loading: boolean;
  /** letzter Fehler (für die Meldung unten), mit Zeit, damit gleiche Fehler erneut angezeigt werden */
  error?: { message: string; at: number };
  /** Zeitpunkt des letzten erfolgreichen Ladens */
  loadedAt?: number;
  /** Mittenfrequenzen der Diagnose-Bänder aus dem DSP */
  rtaFreqs?: Record<string, number[]>;
}

export const sync = createStore<SyncState>({ loading: false });

const connected = () => ble.status.get().state === 'connected';

function report(err: unknown): void {
  // Verbindung weg: das zeigt schon der Bluetooth-Knopf, keine zweite Meldung
  if (!connected()) return;
  const message = err instanceof BleError || err instanceof Error ? err.message : String(err);
  sync.set({ ...sync.get(), error: { message, at: Date.now() } });
}

const fire = (p: Promise<unknown>) => void p.catch(report);

// ---------------------------------------------------------------------------------------------
// Einstellungen: Unterschied senden
// ---------------------------------------------------------------------------------------------

/** true, solange Werte VOM ESP32 übernommen werden (die sollen nicht zurückgesendet werden) */
let applyingRemote = false;
let lastSent: DspSettings = dspSettings.get();

const sameFilterValues = (a: Filter, b: Filter) => a.freq === b.freq && a.gain === b.gain && a.q === b.q;

function sendDifferences(prev: DspSettings, next: DspSettings): void {
  if (prev.preGainDb !== next.preGainDb) fire(sendPreGain(next.preGainDb));
  if (prev.postGainDb !== next.postGainDb) fire(sendPostGain(next.postGainDb));
  if (prev.muted !== next.muted) fire(sendMute(next.muted));
  if (prev.limiter !== next.limiter) fire(sendLimiter(next.limiter));
  if (prev.comp !== next.comp) fire(sendCompressor(next.comp));

  next.filters.forEach((f, i) => {
    const old = prev.filters[i];
    if (old === f) return;
    if (f.bypass) {
      // umgehen: nur der Schalter (Werte werden beim Wieder-Einschalten mitgeschickt)
      if (!old.bypass) fire(sendFilterBypass(i, true));
    } else if (old.bypass || !sameFilterValues(old, f)) {
      // Werte senden; das schaltet in der Firmware den Filter auch wieder ein (auch nie eingestellte)
      fire(sendFilter(i, f));
    }
  });
}

dspSettings.subscribe(() => {
  const next = dspSettings.get();
  if (!applyingRemote && connected()) sendDifferences(lastSent, next);
  lastSent = next;
});

// ---------------------------------------------------------------------------------------------
// Umgehen: Diagnose + "Original hören" → /diagBypass
// ---------------------------------------------------------------------------------------------

/**
 * "Original hören" = alles umgehen, was den Klang verändert (Pre Gain, EQ, Kompressor, Expander).
 * Der Limiter bleibt aktiv: Er schützt Ohren und Lautsprecher.
 */
function wantedBypass(): DiagBypassFlags {
  const d = diagnosis.get().bypass;
  const original = simpleSettings.get().bypass;
  return { pre: original, eq: original || d.eq, comp: original || d.comp, exp: original || d.exp, limiter: d.limiter };
}

let lastBypass: DiagBypassFlags = wantedBypass();
const sameFlags = (a: DiagBypassFlags, b: DiagBypassFlags) =>
  a.pre === b.pre && a.eq === b.eq && a.comp === b.comp && a.exp === b.exp && a.limiter === b.limiter;

function onBypassChange(): void {
  const next = wantedBypass();
  if (sameFlags(next, lastBypass)) return;
  if (!applyingRemote && connected()) fire(sendDiagBypass(next));
  lastBypass = next;
}
diagnosis.subscribe(onBypassChange);
simpleSettings.subscribe(onBypassChange);

// ---------------------------------------------------------------------------------------------
// Laden beim Verbinden
// ---------------------------------------------------------------------------------------------

export async function reloadFromDevice(): Promise<void> {
  if (!connected()) return;
  sync.set({ ...sync.get(), loading: true });
  try {
    const device = await loadSettings();
    applyingRemote = true;
    try {
      dspSettings.set(device.settings);
      const f = device.diagBypass;
      // pre ist nur bei "Original hören" gesetzt; dann lassen sich EQ/Kompressor/Expander nicht mehr unterscheiden
      updateSimple({ bypass: f.pre });
      updateDiagnosis({ bypass: f.pre ? { eq: false, comp: false, exp: false, limiter: f.limiter } : { eq: f.eq, comp: f.comp, exp: f.exp, limiter: f.limiter } });
      lastBypass = wantedBypass();
    } finally {
      applyingRemote = false;
    }
    sync.set({ ...sync.get(), loading: false, loadedAt: Date.now(), rtaFreqs: device.rtaFreqs });
  } catch (err) {
    sync.set({ ...sync.get(), loading: false });
    report(err);
  }
}

let wasConnected = false;
ble.status.subscribe(() => {
  const now = connected();
  if (now && !wasConnected) void reloadFromDevice();
  wasConnected = now;
});

// ---------------------------------------------------------------------------------------------
// System
// ---------------------------------------------------------------------------------------------

/** "Alle an DSP senden": Firmware schreibt ihren gespeicherten Stand neu in den DSP */
export async function applyAllToDsp(): Promise<void> {
  await apiApplyAll();
}

/** "Alles zurücksetzen": auf dem ESP32 zurücksetzen und den neuen Stand laden */
export async function resetEverything(): Promise<void> {
  await resetDevice();
  await reloadFromDevice();
}

/** Für Meldungen: ist ein Gerät verbunden? */
export const isConnected = connected;
