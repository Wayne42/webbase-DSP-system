/****************************************************************************
 * Messwerte aus dem DSP lesen, siehe Meter.h
 * License: GPL-3.0 License
 ****************************************************************************/

#include <Arduino.h>
#include "Meter.h"
#include "Dsp.h"
#include "Sound.h"

static const uint16_t RTA_BLOCKS[4] = {DSPAddresses::Rta_PreL, DSPAddresses::Rta_PreR, DSPAddresses::Rta_PostL, DSPAddresses::Rta_PostR};

// Ganzzahl little-endian anhängen
static void putInt(uint8_t *&p, int32_t value, uint8_t bytes)
{
    for (uint8_t i = 0; i < bytes; i++)
        *p++ = (uint8_t)((uint32_t)value >> (8 * i));
}

void meterRead(uint8_t buffer[METER_BYTES])
{
    uint8_t *p = buffer;
    *p++ = 2; // Version
    putInt(p, lroundf(sound.preGainDb * 10.0f), 2);
    putInt(p, lroundf(sound.postGainDb * 10.0f), 2);
    putInt(p, dspReadRaw(DSPAddresses::Ch1_MeterL), 4);
    putInt(p, dspReadRaw(DSPAddresses::Ch2_MeterR), 4);
    for (const uint16_t block : RTA_BLOCKS)
        for (uint8_t band = 0; band < NUM_RTA_BANDS; band++)
            putInt(p, dspReadRaw(block + band), 4);
}

// Mittenfrequenz eines Bandpasses aus A1 und A2 (der DSP speichert beide mit umgekehrtem Vorzeichen).
// Bandpass (Audio EQ Cookbook): a2 = (1 - alpha) / (1 + alpha), a1 = -2 cos(w) / (1 + alpha)  -> nach alpha und w umgestellt
static float bandpassCenterHz(float storedA1, float storedA2)
{
    const float a2 = -storedA2;
    if (a2 <= -1.0f || a2 >= 1.0f)
        return 0.0f;
    const float alpha = (1.0f - a2) / (1.0f + a2);
    const float cosW = constrain(storedA1 * (1.0f + alpha) / 2.0f, -1.0f, 1.0f);
    return acosf(cosW) * DSP_SAMPLINGFREQ / (2.0f * PI);
}

void meterReadFrequencies(float freqs[4][NUM_RTA_BANDS])
{
    for (uint8_t block = 0; block < 4; block++)
    {
        for (uint8_t band = 0; band < NUM_RTA_BANDS; band++)
        {
            // Die Koeffizienten liegen vor den Bandpegeln: je Band B2, B1, B0, A2, A1
            const uint16_t base = RTA_BLOCKS[block] - 5 * NUM_RTA_BANDS + 5 * band;
            freqs[block][band] = bandpassCenterHz(dspRead(base + 4), dspRead(base + 3));
        }
    }
}
