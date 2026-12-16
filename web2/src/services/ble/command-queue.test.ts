import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { BleError, CommandQueue } from './command-queue';
import type { BleResponse } from './protocol';

const OPTS = { maxInFlight: 3, maxCommandBytes: 512, responseTimeoutMs: 6000, writeRetryMs: 1500 };

/** Nachgebauter ESP32: merkt sich geschriebene Befehle, antwortet auf Zuruf. */
function fakeEsp() {
  const written: { id: number; path: string; args: Record<string, unknown> }[] = [];
  let failNext = 0;
  const write = vi.fn(async (bytes: Uint8Array) => {
    if (failNext > 0) {
      failNext--;
      throw new Error('GATT-Fehler');
    }
    written.push(JSON.parse(new TextDecoder().decode(bytes)));
  });
  const queue = new CommandQueue(write, OPTS);
  const reply = (id: number, status = 200, text = 'ok') => queue.handleResponse({ id, status, text } as BleResponse);
  return { queue, written, write, reply, failWrites: (n: number) => (failNext = n) };
}


describe('CommandQueue', () => {
  beforeEach(() => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }));
  afterEach(() => vi.useRealTimers());

  it('ohne Verbindung sofort abgelehnt', async () => {
    const { queue } = fakeEsp();
    await expect(queue.send('/mute')).rejects.toThrow('Nicht verbunden');
  });

  it('Antwort wird über die id zugeordnet', async () => {
    const { queue, written, reply } = fakeEsp();
    queue.setOnline(true);
    const a = queue.send('/a');
    const b = queue.send('/b');
    await vi.advanceTimersByTimeAsync(0);
    reply(written[1].id, 200, 'B');
    reply(written[0].id, 200, 'A');
    expect((await a).text).toBe('A');
    expect((await b).text).toBe('B');
  });

  it('höchstens 3 gleichzeitig unterwegs, Rest wartet', async () => {
    const { queue, written, reply } = fakeEsp();
    queue.setOnline(true);
    const all = ['/1', '/2', '/3', '/4', '/5'].map((p) => queue.send(p));
    await vi.advanceTimersByTimeAsync(0);
    expect(written.map((w) => w.path)).toEqual(['/1', '/2', '/3']);
    expect(queue.pending).toEqual({ inFlight: 3, queued: 2 });
    reply(written[0].id);
    await vi.advanceTimersByTimeAsync(0);
    expect(written.map((w) => w.path)).toEqual(['/1', '/2', '/3', '/4']);
    written.slice(1).forEach((w) => reply(w.id));
    await vi.advanceTimersByTimeAsync(0);
    reply(written[4].id);
    await expect(Promise.all(all)).resolves.toHaveLength(5);
  });

  it('Regler: neuester Wert gewinnt, kein Stau', async () => {
    const { queue, written, reply } = fakeEsp();
    queue.setOnline(true);
    // 3 Plätze belegen
    queue.send('/x1'); queue.send('/x2'); queue.send('/x3');
    // 100 Regler-Bewegungen, während alle Plätze belegt sind
    const moves = Array.from({ length: 100 }, (_, i) => queue.send('/postGain', { postGain: i }));
    await vi.advanceTimersByTimeAsync(0);
    expect(queue.pending.queued).toBe(1); // nur EIN wartender /postGain
    reply(written[0].id);
    await vi.advanceTimersByTimeAsync(0);
    const sent = written.filter((w) => w.path === '/postGain');
    expect(sent).toHaveLength(1);
    expect(sent[0].args).toEqual({ postGain: 99 }); // der neueste
    reply(sent[0].id, 200, 'gesetzt');
    // alle 100 Aufrufer bekommen die Antwort des gesendeten Befehls
    const results = await Promise.all(moves);
    expect(results.every((r) => r.text === 'gesetzt')).toBe(true);
  });

  it('coalesce: false hängt immer an', async () => {
    const { queue } = fakeEsp();
    queue.setOnline(true);
    queue.send('/a'); queue.send('/b'); queue.send('/c');
    queue.send('/reset', {}, { coalesce: false });
    queue.send('/reset', {}, { coalesce: false });
    await vi.advanceTimersByTimeAsync(0);
    expect(queue.pending.queued).toBe(2);
  });

  it('Fehlerstatus → abgelehnt mit Text und Status', async () => {
    const { queue, written, reply } = fakeEsp();
    queue.setOnline(true);
    const p = queue.send('/filter3', { freq3: 99999 });
    await vi.advanceTimersByTimeAsync(0);
    reply(written[0].id, 400, 'freq zu hoch');
    await expect(p).rejects.toMatchObject({ message: 'freq zu hoch', status: 400 });
  });

  it('accept: 404 als Erfolg (Ping)', async () => {
    const { queue, written, reply } = fakeEsp();
    queue.setOnline(true);
    const p = queue.send('/ping', {}, { accept: () => true });
    await vi.advanceTimersByTimeAsync(0);
    reply(written[0].id, 404, 'Unbekannter Befehl');
    await expect(p).resolves.toMatchObject({ status: 404 });
  });

  it('keine Antwort → nach 6 s abgelehnt, Platz wird frei', async () => {
    const { queue, written } = fakeEsp();
    queue.setOnline(true);
    const p = queue.send('/a');
    const rejected = expect(p).rejects.toThrow('Keine Antwort');
    await vi.advanceTimersByTimeAsync(5999);
    expect(queue.pending.inFlight).toBe(1);
    await vi.advanceTimersByTimeAsync(1);
    await rejected;
    expect(queue.pending.inFlight).toBe(0);
    expect(written).toHaveLength(1);
  });

  it('Antwort schneller als die Schreibbestätigung wird nicht verloren', async () => {
    let release!: () => void;
    let sentId = 0;
    const queue = new CommandQueue(async (bytes) => {
      sentId = JSON.parse(new TextDecoder().decode(bytes)).id;
      queue.handleResponse({ id: sentId, status: 200, text: 'schnell' });
      await new Promise<void>((r) => (release = r));
    }, OPTS);
    queue.setOnline(true);
    const p = queue.send('/a');
    await vi.advanceTimersByTimeAsync(0);
    release();
    await expect(p).resolves.toMatchObject({ text: 'schnell' });
  });

  it('Schreiben schlägt einmal fehl (PIN-Abfrage) → wird wiederholt', async () => {
    const { queue, written, reply, failWrites, write } = fakeEsp();
    queue.setOnline(true);
    failWrites(1);
    const p = queue.send('/a');
    await vi.advanceTimersByTimeAsync(1500);
    expect(write).toHaveBeenCalledTimes(2);
    reply(written[0].id);
    await expect(p).resolves.toBeTruthy();
  });

  it('Trennung → alles Offene abgelehnt', async () => {
    const { queue } = fakeEsp();
    queue.setOnline(true);
    const all = ['/1', '/2', '/3', '/4'].map((p) => queue.send(p));
    await vi.advanceTimersByTimeAsync(0);
    queue.setOnline(false);
    for (const p of all) await expect(p).rejects.toBeInstanceOf(BleError);
    expect(queue.pending).toEqual({ inFlight: 0, queued: 0 });
  });

  it('zu langer Befehl → abgelehnt, ohne zu schreiben', async () => {
    const { queue, write } = fakeEsp();
    queue.setOnline(true);
    const p = queue.send('/hearing', { thresholds: 'x'.repeat(600) });
    await expect(p).rejects.toThrow('zu lang');
    expect(write).not.toHaveBeenCalled();
  });
});
