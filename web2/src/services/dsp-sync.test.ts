// Prüft die Verkabelung mit einem nachgebauten ESP32: welche Befehle mit welchen Argumenten gesendet werden.
import { beforeEach, describe, expect, it, vi } from 'vitest';

const fake = vi.hoisted(() => {
  // localStorage gibt es in Node nicht
  const data = new Map<string, string>();
  (globalThis as { localStorage?: unknown }).localStorage = {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
  };
  return { sent: [] as { path: string; args: Record<string, unknown> }[], settingsJson: {} as unknown };
});

vi.mock('./ble', async () => {
  const { createStore } = await import('./store');
  const status = createStore<{ state: string }>({ state: 'idle' });
  const ble = {
    status,
    meter: createStore(null),
    send: vi.fn(async (path: string, args: Record<string, unknown> = {}) => {
      fake.sent.push({ path, args });
      return path === '/settings' ? { id: 1, status: 200, json: fake.settingsJson } : { id: 1, status: 200, text: 'ok' };
    }),
  };
  class BleError extends Error {}
  return { ble, BleError };
});

import { ble } from './ble';
import { parseSettings } from './dsp-api';
import { reloadFromDevice } from './dsp-sync';
import { defaultSettings, dspSettings, setCompBand, setFilter, setLimiter, setMuted, setPreGain } from '../settings/dsp-store';
import { setBypass } from '../diagnosis/store';
import { updateSimple } from '../settings/simple-store';

const connect = (on: boolean) => ble.status.set({ state: on ? 'connected' : 'idle' } as never);
const flush = () => new Promise((r) => setTimeout(r, 0));

/** Antwort von /settings, wie settingsToJson() in firmware/src/Settings.cpp sie baut */
const firmwareJson = {
  version: 1,
  preGain: 3,
  postGain: -10,
  mute: 1,
  filters: [
    { configured: true, freq: 1000, gain: 6, q: 2, bypass: 0 },
    { configured: false, freq: 0, gain: 0, q: 0, bypass: 1 },
  ],
  limiter: { enabled: true, threshold: -6 },
  compressor: { compEnabled: true, expEnabled: false, bands: [{ expThreshold: -70, threshold: -45, ratio: 3 }] },
  diagBypass: { pre: false, eq: true, comp: false, exp: false, limiter: false },
  rtaFreqs: { preL: [250, 500] },
};

beforeEach(async () => {
  connect(false);
  dspSettings.set(defaultSettings());
  await flush();
  fake.sent.length = 0;
});

describe('parseSettings', () => {
  it('liest das Firmware-Format', () => {
    const { settings, diagBypass } = parseSettings(firmwareJson);
    expect(settings.preGainDb).toBe(3);
    expect(settings.postGainDb).toBe(-10);
    expect(settings.muted).toBe(false); // mute 1 = Ton an
    expect(settings.filters[0]).toEqual({ freq: 1000, gain: 6, q: 2, bypass: false });
    expect(settings.filters[1].bypass).toBe(true); // nie eingestellt: Startwerte, Bypass wie gemeldet
    expect(settings.filters[1].q).toBe(1.4);
    expect(settings.limiter).toEqual({ enabled: true, thresholdDb: -6 });
    expect(settings.comp.bands[0]).toEqual({ expThreshold: -70, threshold: -45, ratio: 3 });
    expect(settings.comp.expEnabled).toBe(false);
    expect(diagBypass.eq).toBe(true);
  });
});

describe('Senden', () => {
  it('ohne Verbindung wird nichts gesendet', () => {
    setPreGain(5);
    expect(fake.sent).toEqual([]);
  });

  it('sendet nur die Änderung, mit den Argumenten der Firmware', () => {
    connect(true);
    fake.sent.length = 0;
    setPreGain(4.5);
    setMuted(true);
    setLimiter({ thresholdDb: -9 });
    expect(fake.sent).toEqual([
      { path: '/preGain', args: { preGain: 4.5 } },
      { path: '/mute', args: { mute: 0 } },
      { path: '/limiter', args: { enabled: 1, threshold: -9 } },
    ]);
  });

  it('Kompressor: alle 4 Bänder als expN/thrN/ratioN', () => {
    connect(true);
    fake.sent.length = 0;
    setCompBand(1, { ratio: 3 });
    expect(fake.sent).toHaveLength(1);
    expect(fake.sent[0].path).toBe('/compressor');
    expect(fake.sent[0].args).toMatchObject({ compEnabled: 0, expEnabled: 0, exp1: -60, thr1: -40, ratio1: 2, ratio2: 3, thr4: -40 });
  });

  it('Filter: Werte → /filterN, umgehen → /bypassFilterN, wieder an → Werte', () => {
    connect(true);
    fake.sent.length = 0;
    setFilter(2, { gain: 6 });
    setFilter(2, { bypass: true });
    setFilter(2, { gain: 8 }); // umgangen: nichts senden
    setFilter(2, { bypass: false }); // wieder an: Werte schicken (schaltet in der Firmware ein)
    expect(fake.sent).toEqual([
      { path: '/filter3', args: { freq3: 1000, gain3: 6, q3: 1.4 } },
      { path: '/bypassFilter3', args: { bypass3: 1 } },
      { path: '/filter3', args: { freq3: 1000, gain3: 8, q3: 1.4 } },
    ]);
  });

  it('Umgehen: Diagnose + "Original hören" ergeben /diagBypass, Limiter bleibt bei "Original" aktiv', () => {
    connect(true);
    fake.sent.length = 0;
    setBypass('eq', true);
    updateSimple({ bypass: true });
    expect(fake.sent).toEqual([
      { path: '/diagBypass', args: { pre: 0, eq: 1, comp: 0, exp: 0, limiter: 0 } },
      { path: '/diagBypass', args: { pre: 1, eq: 1, comp: 1, exp: 1, limiter: 0 } },
    ]);
    updateSimple({ bypass: false });
    setBypass('eq', false);
  });
});

describe('Laden beim Verbinden', () => {
  it('übernimmt /settings und sendet dabei nichts zurück', async () => {
    fake.settingsJson = firmwareJson;
    connect(true);
    await flush();
    await reloadFromDevice();
    expect(dspSettings.get().preGainDb).toBe(3);
    expect(fake.sent.every((c) => c.path === '/settings')).toBe(true);
  });
});
