/****************************************************************************
 * Messwerte aus dem DSP: Ausgangspegel L/R und Bandpegel der Diagnose (vorher/nachher, je L und R).
 * Der ESP32 reicht die Rohwerte nur weiter, umgerechnet wird in web/js/logic/dsp-levels.js.
 * License: GPL-3.0 License
 ****************************************************************************/

#ifndef METER_H
#define METER_H

#include <stddef.h>
#include <stdint.h>
#include "DspAddresses.h"

// Messwerte lesen und als Binärpaket ablegen (Gegenstück: decodeMeter() in web/js/services/ble-protocol.js), little-endian:
// [0] Version = 2, PreGain, PostGain (int16, 0,1 dB), dann Rohwerte des DSP (int32, 8.24 Festkomma):
// Ausgangspegel L, R und je NUM_RTA_BANDS Werte preL, preR, postL, postR
static const size_t METER_BYTES = 1 + 2 * 2 + 2 * 4 + 4 * NUM_RTA_BANDS * 4;
void meterRead(uint8_t buffer[METER_BYTES]);

// Mittenfrequenzen der Diagnose-Bänder in Hz, aus den Filter-Koeffizienten im DSP berechnet (0 = nicht lesbar).
// Reihenfolge: preL, preR, postL, postR
void meterReadFrequencies(float freqs[4][NUM_RTA_BANDS]);

#endif
