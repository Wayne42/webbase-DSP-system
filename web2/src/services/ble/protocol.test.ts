import { describe, expect, it } from 'vitest';

import { createAssembler, decodeMeter, decodeResponse, encodeCommand } from './protocol';

/** Teilt eine Nachricht wie notifyChunked() in firmware/src/BleHandler.cpp */
function chunk(message: Uint8Array, payloadPerChunk: number, startSeq = 0): Uint8Array[] {
  const chunks: Uint8Array[] = [];
  let offset = 0;
  let seq = startSeq;
  do {
    const count = Math.min(payloadPerChunk, message.length - offset);
    const first = offset === 0;
    const last = offset + count >= message.length;
    const c = new Uint8Array(count + 1);
    c[0] = (seq & 0x3f) | (first ? 0x40 : 0) | (last ? 0x80 : 0);
    c.set(message.subarray(offset, offset + count), 1);
    chunks.push(c);
    offset += count;
    seq++;
  } while (offset < message.length);
  return chunks;
}

const text = (b: Uint8Array) => new TextDecoder().decode(b);

describe('createAssembler', () => {
  it('Nachricht in einem Stück', () => {
    const got: string[] = [];
    const feed = createAssembler((b) => got.push(text(b)));
    chunk(new TextEncoder().encode('{"id":1}'), 100).forEach(feed);
    expect(got).toEqual(['{"id":1}']);
  });

  it('Nachricht in vielen Stücken, Nummer läuft über 63 hinaus', () => {
    const message = 'x'.repeat(70 * 5);
    const got: string[] = [];
    const feed = createAssembler((b) => got.push(text(b)));
    const chunks = chunk(new TextEncoder().encode(message), 5);
    expect(chunks.length).toBe(70);
    chunks.forEach(feed);
    expect(got).toEqual([message]);
  });

  it('fehlendes Stück → Nachricht verworfen, nächste kommt wieder an', () => {
    const got: string[] = [];
    const feed = createAssembler((b) => got.push(text(b)));
    const broken = chunk(new TextEncoder().encode('abcdefghij'), 3);
    broken.splice(1, 1); // zweites Stück fehlt
    broken.forEach(feed);
    chunk(new TextEncoder().encode('ok'), 3).forEach(feed);
    expect(got).toEqual(['ok']);
  });

  it('neues erstes Stück bricht unvollständige Nachricht ab', () => {
    const got: string[] = [];
    const feed = createAssembler((b) => got.push(text(b)));
    const a = chunk(new TextEncoder().encode('aaaaaaaa'), 3);
    feed(a[0]);
    chunk(new TextEncoder().encode('bbbbbb'), 3).forEach(feed);
    expect(got).toEqual(['bbbbbb']);
  });
});

describe('Befehl und Antwort', () => {
  it('Befehl als JSON', () => {
    expect(text(encodeCommand(7, '/postGain', { postGain: -3 }))).toBe('{"id":7,"path":"/postGain","args":{"postGain":-3}}');
  });
  it('Antwort lesen', () => {
    const r = decodeResponse(new TextEncoder().encode('{"id":7,"status":200,"json":{"a":1}}'));
    expect(r).toEqual({ id: 7, status: 200, json: { a: 1 } });
  });
});

describe('decodeMeter', () => {
  /** Paket wie meterRead() in firmware/src/Meter.cpp, 7 Bänder = 125 Bytes */
  function packet(bands: number): Uint8Array {
    const bytes = new Uint8Array(13 + 16 * bands);
    const v = new DataView(bytes.buffer);
    v.setUint8(0, 2);
    v.setInt16(1, -105, true); // −10,5 dB
    v.setInt16(3, 30, true); // +3,0 dB
    v.setInt32(5, 0x00800000, true); // 0,5
    v.setInt32(9, 0x01000000, true); // 1,0
    for (let i = 0; i < 4 * bands; i++) v.setInt32(13 + 4 * i, (i + 1) * 0x01000000, true);
    return bytes;
  }

  it('125 Bytes (7 Bänder) richtig zerlegt', () => {
    const f = decodeMeter(packet(7))!;
    expect(packet(7).length).toBe(125);
    expect(f.gainPreDb).toBe(-10.5);
    expect(f.gainPostDb).toBe(3);
    expect(f.outLeft).toBe(0.5);
    expect(f.outRight).toBe(1);
    expect(Array.from(f.preL)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(Array.from(f.preR)).toEqual([8, 9, 10, 11, 12, 13, 14]);
    expect(Array.from(f.postL)[0]).toBe(15);
    expect(Array.from(f.postR)[6]).toBe(28);
  });

  it('falsche Version oder zu kurz → null', () => {
    const p = packet(7);
    p[0] = 1;
    expect(decodeMeter(p)).toBeNull();
    expect(decodeMeter(new Uint8Array(5))).toBeNull();
  });

  it('negative Werte (8.24)', () => {
    const p = packet(1);
    new DataView(p.buffer).setInt32(5, -0x01800000, true);
    expect(decodeMeter(p)!.outLeft).toBe(-1.5);
  });
});
