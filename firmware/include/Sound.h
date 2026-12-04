/****************************************************************************
 * Klang-Einstellungen: was eingestellt ist (sound) und wie es in den DSP kommt (write...).
 *
 * Reihenfolge im DSP:
 *   Eingang -> PreGain -> Kompressor + Expander (4 Bänder) -> EQ (8 Filter) -> PostGain -> Limiter -> Mute -> Ausgang
 *
 * Wer etwas ändert: Wert in "sound" setzen, die passende write-Funktion aufrufen, settingsMarkChanged() (Settings.h).
 *
 * Author:  Luca Echterhof (Grundgerüst), erweitert im Projekt
 * License: GPL-3.0 License
 ****************************************************************************/

#ifndef SOUND_H
#define SOUND_H

#include <stdint.h>
#include "DspAddresses.h"

struct Filter
{
    float freq = 0.0f; // Hz, 0 = noch nie eingestellt
    float gain = 0.0f; // dB
    float q = 0.0f;
    bool bypass = false;

    bool isConfigured() const { return freq > 0.0f && q > 0.0f; }
};

struct CompressorBand
{
    float expThreshold = -60.0f; // dBFS, darunter senkt der Expander ab (1:2)
    float threshold = -40.0f;    // dBFS, darüber bremst der Kompressor
    float ratio = 2.0f;          // x:1
};

struct Sound
{
    float preGainDb = 0.0f;
    float postGainDb = 0.0f;
    bool muted = false;
    Filter filters[NUM_FILTERS];
    bool compEnabled = true;
    bool expEnabled = true;
    CompressorBand compBands[NUM_COMP_BANDS];
    bool limiterEnabled = true;
    float limiterThresholdDb = -3.0f; // dBFS

    void setCompBand(uint8_t index, CompressorBand band); // begrenzt; die Expander-Schwelle liegt nie über der Kompressor-Schwelle
    void setLimiterThreshold(float db);                   // begrenzt auf -24 ... -3 dBFS
};

// Vorübergehend umgehen (Diagnose, Vergleich im Hörtest), ohne die Einstellungen zu ändern. Wird nicht gespeichert.
struct DiagBypass
{
    bool pre = false;
    bool eq = false;
    bool comp = false;
    bool exp = false;
    bool limiter = false;
};

extern Sound sound;
extern DiagBypass diagBypass;

// Aktuellen Stand in den DSP schreiben
void writePreGain();
void writePostGain();
void writeMute();
void writeFilter(uint8_t index); // 0 ... NUM_FILTERS-1
void writeCompressor();          // Kompressor und Expander teilen sich eine Kennlinie
void writeLimiter();

// Musik während eines Testtons stumm schalten, unabhängig von sound.muted
void setMusicMutedForTest(bool muted);

#endif
