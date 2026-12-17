// ALLE Befehle an den ESP32 an einer Stelle (Gegenstück: firmware/src/Api.cpp, apiHandle).
// Ändert sich die Firmware-API, wird NUR diese Datei angepasst – die Oberfläche arbeitet mit DspSettings.
//
//   Befehl            Argumente (Firmware)                                   hier
//   /settings         –  → JSON (siehe parseSettings)                        loadSettings()
//   /mute             mute: 0 = stumm, 1 = Ton an                            sendMute()
//   /preGain          preGain (dB)                                           sendPreGain()
//   /postGain         postGain (dB)                                          sendPostGain()
//   /filterN          freqN, gainN, qN  (N = 1…8; hebt den Bypass auf!)      sendFilter()
//   /bypassFilterN    bypassN: 0/1                                           sendFilterBypass()
//   /limiter          enabled 0/1, threshold (dBFS, −24 … −3)                sendLimiter()
//   /compressor       compEnabled, expEnabled 0/1; expN, thrN, ratioN (N=1…4) sendCompressor()
//   /diagBypass       pre, eq, comp, exp, limiter 0/1 (nicht gespeichert)    sendDiagBypass()
//   /testSignal       type off|silence|sine|noise|band, level, freq, channel, duration, hold   sendTestSignal()
//   /applyAll         –                                                      applyAll()
//   /reset            –                                                      resetDevice()
import { ADVANCED } from '../config';
import { defaultSettings, type CompBand, type DspSettings, type Filter } from '../settings/dsp-store';
import { ble } from './ble';

const bit = (on: boolean) => (on ? 1 : 0);

// ---------------------------------------------------------------------------------------------
// Einstellungen lesen
// ---------------------------------------------------------------------------------------------

export interface DiagBypassFlags {
  pre: boolean;
  eq: boolean;
  comp: boolean;
  exp: boolean;
  limiter: boolean;
}

export interface DeviceState {
  settings: DspSettings;
  diagBypass: DiagBypassFlags;
  /** Mittenfrequenzen der Diagnose-Bänder, aus dem DSP gelesen (preL, preR, postL, postR) */
  rtaFreqs: Record<string, number[]>;
}

/** Antwort von /settings → DspSettings. Fehlende Felder behalten den Startwert. */
export function parseSettings(json: unknown): DeviceState {
  // eslint-free: die Antwort ist ungeprüftes JSON, jedes Feld wird einzeln geprüft
  const j = (json ?? {}) as Record<string, any>;
  const base = defaultSettings();
  const num = (v: unknown, fallback: number) => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);

  const filters: Filter[] = base.filters.map((def, i) => {
    const f = j.filters?.[i];
    if (!f) return def;
    // Nie eingestellte Filter (configured = false, Q = 0): Startwerte zeigen, Bypass wie gemeldet
    if (!f.configured) return { ...def, bypass: f.bypass === 1 };
    return { freq: num(f.freq, def.freq), gain: num(f.gain, def.gain), q: num(f.q, def.q), bypass: f.bypass === 1 };
  });

  const bands: CompBand[] = base.comp.bands.map((def, i) => {
    const b = j.compressor?.bands?.[i];
    return b ? { expThreshold: num(b.expThreshold, def.expThreshold), threshold: num(b.threshold, def.threshold), ratio: num(b.ratio, def.ratio) } : def;
  });

  const d = j.diagBypass ?? {};
  return {
    settings: {
      preGainDb: num(j.preGain, base.preGainDb),
      postGainDb: num(j.postGain, base.postGainDb),
      muted: j.mute === 0, // Firmware: 1 = Ton an
      limiter: { enabled: j.limiter?.enabled ?? base.limiter.enabled, thresholdDb: num(j.limiter?.threshold, base.limiter.thresholdDb) },
      comp: { compEnabled: !!(j.compressor?.compEnabled ?? base.comp.compEnabled), expEnabled: !!(j.compressor?.expEnabled ?? base.comp.expEnabled), bands },
      filters,
    },
    diagBypass: { pre: !!d.pre, eq: !!d.eq, comp: !!d.comp, exp: !!d.exp, limiter: !!d.limiter },
    rtaFreqs: j.rtaFreqs ?? {},
  };
}

export async function loadSettings(): Promise<DeviceState> {
  const r = await ble.send('/settings', {}, { coalesce: false });
  return parseSettings(r.json);
}

// ---------------------------------------------------------------------------------------------
// Einstellungen schreiben (gleicher Pfad wird zusammengefasst: der neueste Wert gewinnt)
// ---------------------------------------------------------------------------------------------

export const sendMute = (muted: boolean) => ble.send('/mute', { mute: bit(!muted) });
export const sendPreGain = (db: number) => ble.send('/preGain', { preGain: db });
export const sendPostGain = (db: number) => ble.send('/postGain', { postGain: db });

/** Filter index 0…7. ACHTUNG Firmware: neue Werte heben den Bypass auf. */
export function sendFilter(index: number, f: Filter) {
  const n = index + 1;
  return ble.send(`/filter${n}`, { [`freq${n}`]: f.freq, [`gain${n}`]: f.gain, [`q${n}`]: f.q });
}

export function sendFilterBypass(index: number, bypass: boolean) {
  const n = index + 1;
  return ble.send(`/bypassFilter${n}`, { [`bypass${n}`]: bit(bypass) });
}

export function sendLimiter(l: DspSettings['limiter']) {
  const threshold = Math.max(ADVANCED.limiter.min, Math.min(ADVANCED.limiter.max, l.thresholdDb));
  return ble.send('/limiter', { enabled: bit(l.enabled), threshold });
}

export function sendCompressor(c: DspSettings['comp']) {
  const args: Record<string, number> = { compEnabled: bit(c.compEnabled), expEnabled: bit(c.expEnabled) };
  c.bands.forEach((b, i) => {
    args[`exp${i + 1}`] = b.expThreshold;
    args[`thr${i + 1}`] = b.threshold;
    args[`ratio${i + 1}`] = b.ratio;
  });
  return ble.send('/compressor', args);
}

export function sendDiagBypass(f: DiagBypassFlags) {
  return ble.send('/diagBypass', { pre: bit(f.pre), eq: bit(f.eq), comp: bit(f.comp), exp: bit(f.exp), limiter: bit(f.limiter) });
}

// ---------------------------------------------------------------------------------------------
// Testton aus dem DSP (läuft HINTER der Kette: ohne EQ, Kompressor, Limiter; Musik ist solange stumm)
// ---------------------------------------------------------------------------------------------

export type TestSignalType = 'sine' | 'noise' | 'band';

/** Höchstpegel der Firmware je Art (dBFS) [Firmware: TEST_*_MAX_DB in TestSignal.h] – lauter wird abgelehnt */
export const TEST_SIGNAL_MAX_DB: Record<TestSignalType, number> = { sine: -10, noise: -20, band: -15 };
export const TEST_SIGNAL_MIN_DB = -100;

export interface TestSignalArgs {
  type: TestSignalType;
  level: number;
  /** Hz, nicht bei noise */
  freq?: number;
  channel?: 'L' | 'R' | 'LR';
  /** ms, 100 … 60000; danach endet der Ton von selbst */
  duration: number;
  /** Musik danach stumm lassen (der nächste Ton folgt) */
  hold?: boolean;
}

export function sendTestSignal(a: TestSignalArgs) {
  const level = Math.max(TEST_SIGNAL_MIN_DB, Math.min(TEST_SIGNAL_MAX_DB[a.type], a.level));
  return ble.send(
    '/testSignal',
    { type: a.type, level, freq: a.freq, channel: a.channel ?? 'LR', duration: a.duration, hold: bit(!!a.hold) },
    { coalesce: 'testSignal' },
  );
}

export const stopTestSignal = () => ble.send('/testSignal', { type: 'off' }, { coalesce: 'testSignal' });

// ---------------------------------------------------------------------------------------------
// System
// ---------------------------------------------------------------------------------------------

export const applyAll = () => ble.send('/applyAll', {}, { coalesce: false });
export const resetDevice = () => ble.send('/reset', {}, { coalesce: false });
