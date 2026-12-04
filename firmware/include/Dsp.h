/****************************************************************************
 * Zugriff auf den DSP (ADAU1452) per SPI: Werte schreiben und lesen. Adressen: DspAddresses.h
 *
 * Author:  Luca Echterhof (Grundgerüst), erweitert im Projekt
 * License: GPL-3.0 License
 ****************************************************************************/

#ifndef DSP_H
#define DSP_H

#include <stdint.h>
#include "DspAddresses.h"

void dspInit(); // SPI einrichten, wartet auf den Self-Boot des DSP

// Schreibt 1 bis 5 aufeinanderfolgende Werte ab address. Der DSP übernimmt sie gemeinsam zwischen zwei Samples
// ("Safeload"). Einzeln geschrieben würde es knacken, weil z. B. ein Filter kurz mit halb neuen Koeffizienten liefe.
void dspSafeload(uint16_t address, const float *values, uint8_t count);
void dspSafeload(uint16_t address, float value);

void dspWrite(uint16_t address, float value); // direkt, ohne Safeload (nur für die Mute-Blöcke, sie blenden selbst weich)
float dspRead(uint16_t address);
int32_t dspReadRaw(uint16_t address); // Speicherwert unverändert (8.24 Festkomma)

float dbToLinear(float db); // dB -> Faktor: 10^(dB / 20). Beispiel: -6 dB -> 0,5. Grundlagen: web/js/logic/levels.js

#endif
