// Zahlen deutsch anzeigen (Komma statt Punkt)
export const num = (v: number, decimals = 0) =>
  v.toLocaleString('de-DE', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });

export const signedDb = (v: number, decimals = 1) => `${v > 0 ? '+' : ''}${num(v, decimals)} dB`;
export const dbfs = (v: number, decimals = 0) => `${num(v, decimals)} dBFS`;
export const hz = (v: number) => (v >= 1000 ? `${num(v / 1000, v % 1000 === 0 ? 0 : 2)} kHz` : `${num(v)} Hz`);
