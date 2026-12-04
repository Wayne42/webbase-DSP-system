/****************************************************************************
 * Klang-Einstellungen in DSP-Werte umrechnen und schreiben, siehe Sound.h
 *
 * Author:  Luca Echterhof (Grundgerüst), erweitert im Projekt
 * License: GPL-3.0 License
 ****************************************************************************/

#include <Arduino.h>
#include "Sound.h"
#include "Dsp.h"

Sound sound;
DiagBypass diagBypass;

// -------------------------------------
// Gains und Mute
// -------------------------------------
void writePreGain()
{
    const float gain = diagBypass.pre ? 1.0f : dbToLinear(sound.preGainDb);
    dspSafeload(DSPAddresses::Ch1_PreGain, gain);
    dspSafeload(DSPAddresses::Ch2_PreGain, gain);
}

void writePostGain()
{
    const float gain = dbToLinear(sound.postGainDb);
    dspSafeload(DSPAddresses::Ch1_PostGain, gain);
    dspSafeload(DSPAddresses::Ch2_PostGain, gain);
}

static bool musicMutedForTest = false;

void writeMute()
{
    const float value = sound.muted || musicMutedForTest ? 0.0f : 1.0f; // 1 = Ton an
    dspWrite(DSPAddresses::Ch1_Mute, value);
    dspWrite(DSPAddresses::Ch2_Mute, value);
}

void setMusicMutedForTest(bool muted)
{
    musicMutedForTest = muted;
    writeMute();
}

// -------------------------------------
// EQ
// -------------------------------------

// Bell-Filter: Frequenz, Gain und Q -> 5 Koeffizienten in der Reihenfolge des DSP (B2, B1, B0, A2, A1)
// Quelle: https://webaudio.github.io/Audio-EQ-Cookbook/audio-eq-cookbook.html (peakingEQ)
//
// Ein Biquad rechnet für jedes Sample:  y0 = b0*x0 + b1*x1 + b2*x2 - a1*y1 - a2*y2
// (x = Eingang, y = Ausgang, 0 = jetzt, 1 und 2 = die beiden Samples davor). Die 5 Zahlen legen den Filter fest:
//   w     = 2π * freq / Abtastrate     Mittenfrequenz als Winkel
//   alpha = sin(w) / (2 * q)           Breite, großes q = schmaler
//   A     = 10^(gain / 40)             Wurzel aus der Verstärkung. In der Mitte des Filters bleibt von Zähler / Nenner nur
//                                      (alpha*A) / (alpha/A) = A² = 10^(gain / 20) übrig, also genau gain
//   b0 = 1 + alpha*A   b1 = -2cos(w)   b2 = 1 - alpha*A
//   a0 = 1 + alpha/A   a1 = -2cos(w)   a2 = 1 - alpha/A
// gain = 0 -> A = 1 -> Zähler = Nenner: Der Filter ändert nichts.
// Danach wird alles durch a0 geteilt, weil der DSP a0 = 1 voraussetzt. a1 und a2 bekommen das andere Vorzeichen,
// weil der DSP sie addiert statt abzuziehen.
// Gleiche Formel für die Anzeige: web/js/logic/eq-design.js (bellDb) -> beide Stellen zusammen ändern!
static void bellCoefficients(const Filter &filter, float coeffs[5])
{
    // Unter der halben Abtastrate bleiben, sonst wird der Filter instabil (laute Störgeräusche)
    const double freq = min(filter.freq, 0.45f * DSP_SAMPLINGFREQ);
    const double w = 2.0 * PI * freq / DSP_SAMPLINGFREQ;
    const double alpha = sin(w) / (2.0 * filter.q);
    const double A = pow(10.0, filter.gain / 40.0);
    const double a0 = 1.0 + alpha / A;
    coeffs[0] = (1.0 - alpha * A) / a0;  // B2
    coeffs[1] = -2.0 * cos(w) / a0;      // B1
    coeffs[2] = (1.0 + alpha * A) / a0;  // B0
    coeffs[3] = -(1.0 - alpha / A) / a0; // A2
    coeffs[4] = 2.0 * cos(w) / a0;       // A1
}

void writeFilter(uint8_t index)
{
    const Filter &filter = sound.filters[index];
    float coeffs[5] = {0.0f, 0.0f, 1.0f, 0.0f, 0.0f}; // neutral: nur B0 = 1, das Signal läuft unverändert durch
    if (filter.isConfigured() && !filter.bypass && !diagBypass.eq)
        bellCoefficients(filter, coeffs);
    dspSafeload(DSPAddresses::Filters[index].ch1, coeffs, 5);
    dspSafeload(DSPAddresses::Filters[index].ch2, coeffs, 5);
}

// -------------------------------------
// Kompressor + Expander
// -------------------------------------
static const float EXP_RATIO = 2.0f;       // Expansion 1:2, wie COMP_EXP_RATIO in web/js/config.js
static const float EXP_MAX_ATT_DB = 40.0f; // maximale Absenkung durch den Expander, wie COMP_EXP_MAX_ATT_DB

void Sound::setCompBand(uint8_t index, CompressorBand band)
{
    band.threshold = constrain(band.threshold, -90.0f, 0.0f);
    band.expThreshold = constrain(band.expThreshold, -100.0f, band.threshold);
    band.ratio = constrain(band.ratio, 1.0f, 10.0f);
    compBands[index] = band;
}

// Verstärkung in dB für einen Eingangspegel (dBFS), immer <= 0. Herleitung mit Beispielen: web/js/logic/compressor.js.
// Gleiche Formel wie dort (gainDb) -> beide Stellen zusammen ändern!
static float compressorGainDb(const CompressorBand &band, float inputDb)
{
    float gain = 0.0f;
    if (sound.compEnabled && !diagBypass.comp && inputDb > band.threshold)
        gain -= (inputDb - band.threshold) * (1.0f - 1.0f / band.ratio);
    if (sound.expEnabled && !diagBypass.exp && inputDb < band.expThreshold)
        gain -= min((band.expThreshold - inputDb) * (EXP_RATIO - 1.0f), EXP_MAX_ATT_DB);
    return gain;
}

// Der DSP rechnet die Kennlinie nicht selbst, er schlägt in einer Tabelle nach: je Band 54 Verstärkungsfaktoren (8.24),
// einer für jeden Eingangspegel x_i = -135 + 3 * i dBFS, also alle 3 dB von -135 bis +24 dBFS.
//   Tabelle[i] = 10^(gainDb(x_i) / 20)        linearer Faktor, kein dB. Beispiel: -10 dB -> 0,316; neutral = 1,0
// Zwischen zwei Pegeln liegen 3 dB, Schwellen wirken deshalb leicht abgerundet.
// Das Format ist nicht dokumentiert, es wurde aus Test-Exporten von SigmaStudio entschlüsselt (siehe CLAUDE.MD, [B]).
void writeCompressor()
{
    static const uint8_t POINTS = 54;
    float table[POINTS];
    for (uint8_t b = 0; b < NUM_COMP_BANDS; b++)
    {
        for (uint8_t i = 0; i < POINTS - 1; i++)
            table[i] = dbToLinear(compressorGainDb(sound.compBands[b], -135.0f + 3.0f * i));
        // Letzter Eintrag (+24 dBFS): Der Ausgang bleibt auf dem Wert von +21 dBFS. Eingang 3 dB mehr, also Faktor 3 dB weniger:
        // 10^(-3/20) = 0,708, SigmaStudio nimmt genau 1/√2 = 0,7071
        table[POINTS - 1] = table[POINTS - 2] * (float)M_SQRT1_2;

        for (uint8_t i = 0; i < POINTS; i += 5) // Safeload nimmt höchstens 5 Werte auf einmal
            dspSafeload(DSPAddresses::Comp_Points + b * POINTS + i, &table[i], min(5, POINTS - i));
    }
}

// -------------------------------------
// Limiter
// -------------------------------------
static const float LIMITER_BLOCK_DB = -3.0f; // feste Grenze des Limiter-Blocks (Kurve in SigmaStudio)
static const float LIMITER_MIN_DB = -24.0f;  // tiefste einstellbare Grenze

void Sound::setLimiterThreshold(float db)
{
    limiterThresholdDb = constrain(db, LIMITER_MIN_DB, LIMITER_BLOCK_DB);
}

// Der Limiter-Block im DSP hat eine feste Grenze von -3 dBFS. Verstellt wird sie mit zwei Gains drumherum:
//   vorher +X dB, nachher -X dB. Leise Töne bleiben gleich (+X - X = 0), laute stoßen aber früher an die Grenze.
//   wirksame Grenze = -3 - X      umgestellt:  X = -3 - gewünschte Grenze
//   Beispiel: Grenze -12 dBFS -> X = +9 dB vorher, -9 dB nachher
//   Aus: X = -30 dB -> Grenze +27 dBFS, die erreicht kein Signal
void writeLimiter()
{
    static float writtenDb = 0.0f; // zuletzt geschriebenes X (der DSP startet mit 0 dB)
    const bool active = sound.limiterEnabled && !diagBypass.limiter;
    const float x = active ? LIMITER_BLOCK_DB - sound.limiterThresholdDb : -30.0f;

    // Zuerst den Block schreiben, der leiser macht. Sonst wäre es zwischen den beiden Schritten kurz zu laut.
    if (x > writtenDb)
    {
        dspSafeload(DSPAddresses::Limiter_Post, dbToLinear(-x));
        dspSafeload(DSPAddresses::Limiter_Pre, dbToLinear(x));
    }
    else
    {
        dspSafeload(DSPAddresses::Limiter_Pre, dbToLinear(x));
        dspSafeload(DSPAddresses::Limiter_Post, dbToLinear(-x));
    }
    writtenDb = x;
}
