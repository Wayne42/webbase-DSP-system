// Testton aus dem DSP für die Kalibrierung (Befehl /testSignal über services/dsp-api.ts).
//
//   useTestTone({ type: 'sine', freq: 1000, level: -40 })   Ton läuft, solange die Komponente ihn will
//   useTestTone(null)                                        kein Ton
//
// Sicherheit: Der Ton wird mit kurzer Dauer (LEASE_MS) gestartet und regelmäßig erneuert. Bricht die
// Verbindung ab oder wird die App geschlossen, endet er von selbst nach spätestens LEASE_MS.
// hold = 1: Die Musik bleibt zwischen zwei Tönen stumm (Wechsel zum nächsten Schritt ohne Musik-Aufblitzen);
// "aus" wird deshalb kurz verzögert gesendet und entfällt, wenn sofort der nächste Ton startet.
// Ohne Verbindung passiert nichts.
import { useEffect } from 'react';

import { useBleStatus } from './ble';
import { sendTestSignal, stopTestSignal, type TestSignalType } from './dsp-api';

export interface Tone {
  type: TestSignalType;
  /** Hz (nicht bei noise) */
  freq?: number;
  /** dBFS */
  level: number;
}

const LEASE_MS = 3000;
const RENEW_MS = 2000;
const STOP_DELAY_MS = 400;

let stopTimer: ReturnType<typeof setTimeout> | undefined;

function start(tone: Tone): void {
  clearTimeout(stopTimer);
  void sendTestSignal({ ...tone, channel: 'LR', duration: LEASE_MS, hold: true }).catch(() => undefined);
}

function stopSoon(): void {
  clearTimeout(stopTimer);
  stopTimer = setTimeout(() => void stopTestSignal().catch(() => undefined), STOP_DELAY_MS);
}

export function useTestTone(tone: Tone | null): void {
  const connected = useBleStatus().state === 'connected';
  const type = tone?.type;
  const freq = tone?.freq;
  const level = tone?.level;

  useEffect(() => {
    if (!connected || type === undefined || level === undefined) return;
    const t: Tone = { type, freq, level };
    start(t); // neuer Pegel/Ton: sofort (die Warteschlange fasst schnelle Reglerbewegungen zusammen)
    const renew = setInterval(() => start(t), RENEW_MS);
    return () => {
      clearInterval(renew);
      stopSoon();
    };
  }, [connected, type, freq, level]);
}
