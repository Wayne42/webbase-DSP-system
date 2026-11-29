/****************************************************************************
 * Filename:    DSPSignals.h
 * Description: DSPSignals.h from webbase-DSP-system
 * Author:      Luca Echterhof
 * Year:        2025
 * License:     GPL-3.0 License
 ****************************************************************************/

#ifndef DSPSIGNALS_H
#define DSPSIGNALS_H

#include <stdint.h> // Bib für Datentypen
#include <Arduino.h>
#include <SPI.h>
#include <math.h>
#include "IO.h" // Include the My IO library to handle gloabl data

#define TWO_POW_24 16777216 // 2^24 = 16777216 für 8.24 Umwandlung

typedef int32_t fixed_8_24; // Datentyp für fixpointwerte

extern SPISettings spiSettings;

//=================
// DSP SetUp

#define SPI_CS_PIN 5    // Chip Select Pin
#define SPI_CLK_PIN 18  // Clock Pin (HSPI)
#define SPI_MISO_PIN 19 // MISO Pin
#define SPI_MOSI_PIN 23 // MOSI Pin
#define DSP_BYTES_ADDR 2
#define DSP_BYTES_DATA 4
#define DSP_ADDR_READ 1
#define DSP_ADDR_WRITE 0
#define DSP_NYQUIST_LIMIT 48000

// DSP Adressen

namespace DSPAddresses
{
    // ACHTUNG: Alle Adressen stammen aus ../dsp/ParamAddress.dat (SigmaStudio-Export).
    // Jede Änderung in SigmaStudio kann ALLE Adressen verschieben (auch Safeload) -> nach jedem Export abgleichen.

    // Safeload (__SafeLoad_Module__)
    const uint16_t Safeload_Data0 = 96;   // Addresse für Data im Safeload
    const uint16_t Safeload_Data1 = 97;   // Addresse für Data im Safeload
    const uint16_t Safeload_Data2 = 98;   // Addresse für Data im Safeload
    const uint16_t Safeload_Data3 = 99;   // Addresse für Data im safeload
    const uint16_t Safeload_Data4 = 100;  // Addresse für Data im safeload
    const uint16_t Safeload_Adress = 101; // Adresse für ZielAdresse im Safeload
    const uint16_t Safeload_Number = 102; // Adresse für Number und Trigger register

    // Filter (Parametric EQ, EQS300MultiDPHWSlewP1)
    // Pro Filter und Kanal wird nur die Adresse von B2 benötigt: B1, B0, A2, A1 liegen direkt dahinter (B2+1 ... B2+4).
    // Quelle: Sigma Studio Export ../dsp/ParamAddress.dat (Targ_B2_1 und _slewmode).
    // Für einen Filter ohne DSP-Block DSP_ADDR_UNASSIGNED eintragen, dann wird für ihn nichts zum DSP geschrieben.
    constexpr FilterDSPAddresses Filters[NUM_FILTERS] = {
        // B2 Ch1, Slew Ch1, B2 Ch2, Slew Ch2
        {25276, 727, 25281, 733}, // Filter 1 (Ch1 Alg3  / Ch2 Alg5)
        {25286, 739, 25291, 745}, // Filter 2 (Ch1 Alg1  / Ch2 Alg6)
        {25296, 751, 25301, 757}, // Filter 3 (Ch1 Alg2  / Ch2 Alg7)
        {25306, 763, 25311, 769}, // Filter 4 (Ch1 Alg4  / Ch2 Alg8)
        {25321, 781, 25316, 775}, // Filter 5 (Ch1 Alg13 / Ch2 Alg9)
        {25331, 793, 25326, 787}, // Filter 6 (Ch1 Alg16 / Ch2 Alg10)
        {25341, 805, 25336, 799}, // Filter 7 (Ch1 Alg15 / Ch2 Alg11)
        {25351, 817, 25346, 811}, // Filter 8 (Ch1 Alg14 / Ch2 Alg12)
    };

    // Mute Ch1 (MuteHWSlewAlgADAU145X1)
    constexpr uint16_t Ch1_Mute = 894;
    constexpr uint16_t Ch1_Mute_SlewMode = 893;
    // Mute Ch2 (MuteHWSlewAlgADAU145X2)
    constexpr uint16_t Ch2_Mute = 897;
    constexpr uint16_t Ch2_Mute_SlewMode = 896;
    // Pre Gain Ch1 (HWGainADAU145XAlg2)
    constexpr uint16_t Ch1_PreGain = 248;
    constexpr uint16_t Ch1_PreGain_SlewMode = 249;
    // Pre Gain Ch2 (HWGainADAU145XAlg3)
    constexpr uint16_t Ch2_PreGain = 251;
    constexpr uint16_t Ch2_PreGain_SlewMode = 252;
    // Post Gain Ch1 (HWGainADAU145XAlg1)
    constexpr uint16_t Ch1_PostGain = 822;
    constexpr uint16_t Ch1_PostGain_SlewMode = 823;
    // Post Gain Ch2 (HWGainADAU145XAlg4)
    constexpr uint16_t Ch2_PostGain = 819;
    constexpr uint16_t Ch2_PostGain_SlewMode = 820;
    // Meter am Ausgang (SingleBandLevelDetS3001 / S3002, Wert X)
    constexpr uint16_t Ch1_MeterL = 1052;
    constexpr uint16_t Ch2_MeterR = 1066;
    // Limiter (ChX_Limiter_Pre / ChX_Limiter_Post, je ein Gain-Block für beide Kanäle)
    // Pre hebt um X dB an, Post senkt um X dB ab -> Grenze des Limiter_Main (-3 dBFS) verschiebt sich auf -3 - X dBFS
    constexpr uint16_t Limiter_Pre = 825;           // HWGainADAU145XAlg5.target
    constexpr uint16_t Limiter_Pre_SlewMode = 826;  // HWGainADAU145XAlg5.slew_mode
    constexpr uint16_t Limiter_Post = 890;          // HWGainADAU145XAlg6.target
    constexpr uint16_t Limiter_Post_SlewMode = 891; // HWGainADAU145XAlg6.slew_mode

    // Mehrband-Kompressor "ChX_Multiband_Compressor" (RMS4BandCompS300Alg1.points)
    // 4 Bänder x 54 Werte, Band b beginnt bei Comp_Points + 54 * b (Format: siehe GlobalData::Compressor)
    constexpr uint16_t Comp_Points = 293;

    // Diagnose: Mehrband-Pegel (Level Detector Designer, 8 Bandpässe, Frequenzen in SigmaStudio einstellbar)
    // Adresse von _RTA_Out_0, die Bänder 1...7 liegen direkt dahinter (+1 ... +7).
    // Die Bandpass-Koeffizienten liegen direkt davor: Band n = B2, B1, B0, A2, A1 ab (_RTA_Out_0 - 40 + 5 * n).
    // Daraus berechnet die Firmware die Mittenfrequenzen (Befehl /settings -> "rtaFreqs").
    constexpr uint16_t Rta_PreL = 143;   // "Left_Before"  (LevelDetGrowS3004), direkt nach dem Eingang L
    constexpr uint16_t Rta_PreR = 215;   // "Right_Before" (LevelDetGrowS3005), direkt nach dem Eingang R
    constexpr uint16_t Rta_PostL = 938;  // "Left_After"   (LevelDetGrowS3001), nach Ch1_Mute
    constexpr uint16_t Rta_PostR = 1010; // "Right_After"  (LevelDetGrowS3006), nach Ch2_Mute

}

// Schreibt alle geänderten Werte (Flags hasChanged) in den DSP. Aus loop() aufrufen.
void applyChangesToDsp();
void handleFilterUpdate(GlobalData::Filter &filter, uint8_t filterNumber);
void calculateFilterCoefficients(GlobalData::Filter &filter);
void dspWriteRegister_8_24(uint16_t const address, float const data);
void dspWriteRegisterFixPoint(uint16_t const address, uint32_t const data);
void dspWriteSafeloadAdressRegister(uint16_t addressRegister);
void dspInitForSPI();
float dspReadRegister(uint16_t const address);
fixed_8_24 floatToFixed8_24(float value);
float fixed8_24ToFloat(fixed_8_24 num);
float mapFrequenz(float freq);
float unmapFrequenz(float num);
float dBToFloat(float dB);
float floatTodB(float num);

#endif
