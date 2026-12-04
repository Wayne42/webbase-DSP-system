/****************************************************************************
 * Adressen im DSP. Alle stammen aus ../dsp/ParamAddress.dat (SigmaStudio-Export).
 *
 * ACHTUNG: Jede Änderung in SigmaStudio kann ALLE Adressen verschieben (auch Safeload)
 * -> nach jedem Export diese Datei abgleichen.
 *
 * Author:  Luca Echterhof (Grundgerüst), erweitert im Projekt
 * License: GPL-3.0 License
 ****************************************************************************/

#ifndef DSP_ADDRESSES_H
#define DSP_ADDRESSES_H

#include <stdint.h>

#define DSP_SAMPLINGFREQ 48000 // muss zur Abtastrate im SigmaStudio-Projekt und zu SAMPLE_RATE in web/js/config.js passen
#define NUM_FILTERS 8          // EQ-Filter je Kanal, wie FILTER_COUNT in web/js/config.js
#define NUM_COMP_BANDS 4       // Bänder des Kompressors
#define NUM_RTA_BANDS 7        // Bänder der Diagnose, wie RTA_BAND_COUNT in web/js/config.js

namespace DSPAddresses
{
    // Safeload (__SafeLoad_Module__): 5 Datenwerte hintereinander, dann Zieladresse, dann Anzahl (löst die Übernahme aus)
    constexpr uint16_t Safeload_Data0 = 96;
    constexpr uint16_t Safeload_Adress = 101;
    constexpr uint16_t Safeload_Number = 102;

    // EQ-Filter (EQS300MultiDPHWSlewP1): Adresse von B2 (Targ_B2_1). B1, B0, A2, A1 liegen direkt dahinter.
    struct FilterAddresses
    {
        uint16_t ch1;
        uint16_t ch2;
    };
    constexpr FilterAddresses Filters[NUM_FILTERS] = {
        {25276, 25271}, // Filter 1 (Ch1 Alg3  / Ch2 Alg5)
        {25281, 25286}, // Filter 2 (Ch1 Alg1  / Ch2 Alg6)
        {25291, 25296}, // Filter 3 (Ch1 Alg2  / Ch2 Alg7)
        {25301, 25306}, // Filter 4 (Ch1 Alg4  / Ch2 Alg8)
        {25316, 25311}, // Filter 5 (Ch1 Alg13 / Ch2 Alg9)
        {25326, 25321}, // Filter 6 (Ch1 Alg16 / Ch2 Alg10)
        {25336, 25331}, // Filter 7 (Ch1 Alg15 / Ch2 Alg11)
        {25346, 25341}, // Filter 8 (Ch1 Alg14 / Ch2 Alg12)
    };

    constexpr uint16_t Ch1_Mute = 921;     // MuteHWSlewAlgADAU145X1.mute, 1 = Ton an
    constexpr uint16_t Ch2_Mute = 924;     // MuteHWSlewAlgADAU145X2.mute
    constexpr uint16_t Ch1_PreGain = 256;  // HWGainADAU145XAlg2.target, linear
    constexpr uint16_t Ch2_PreGain = 259;  // HWGainADAU145XAlg3.target
    constexpr uint16_t Ch1_PostGain = 849; // HWGainADAU145XAlg1.target
    constexpr uint16_t Ch2_PostGain = 846; // HWGainADAU145XAlg4.target
    constexpr uint16_t Limiter_Pre = 852;  // HWGainADAU145XAlg5.target, ein Block für beide Kanäle
    constexpr uint16_t Limiter_Post = 917; // HWGainADAU145XAlg6.target, ein Block für beide Kanäle

    // Mehrband-Kompressor (RMS4BandCompS300Alg1.points): 4 Bänder x 54 Werte, Band b beginnt bei Comp_Points + 54 * b
    constexpr uint16_t Comp_Points = 311;

    // Ausgangspegel (SingleBandLevelDetS3001 / S3002, Wert X)
    constexpr uint16_t Ch1_MeterL = 1075;
    constexpr uint16_t Ch2_MeterR = 1061;

    // Diagnose-Blöcke (Level Detector Designer): Adresse von _RTA_Out_0, die weiteren Bänder liegen direkt dahinter.
    // Direkt davor liegen die Bandpass-Koeffizienten: Band n = B2, B1, B0, A2, A1 ab (_RTA_Out_0 - 5 * NUM_RTA_BANDS + 5 * n).
    constexpr uint16_t Rta_PreL = 148;   // "Ch1_Before" (LevelDetGrowS3004), direkt nach dem Eingang L
    constexpr uint16_t Rta_PreR = 211;   // "Ch2_Before" (LevelDetGrowS3002), direkt nach dem Eingang R
    constexpr uint16_t Rta_PostL = 1023; // "Ch1_After"  (LevelDetGrowS3005), nach Sum_L (Musik + Testsignal)
    constexpr uint16_t Rta_PostR = 960;  // "Ch2_After"  (LevelDetGrowS3003), nach Sum_R (Musik + Testsignal)

    // Testsignal (Ablauf siehe TestSignal.h)
    constexpr uint16_t Test_Sine_Gain = 103;       // SinePhaseGainAlgS3001.gain_0, linear, 0 = aus
    constexpr uint16_t Test_Sine_Increment = 108;  // SinePhaseGainAlgS3001.inc = 2 * Frequenz / Abtastrate
    constexpr uint16_t Test_Noise_Enable = 1079;   // WhiteNAlgS3001.enable, 1 = an
    constexpr uint16_t Test_Pink_OutputGain = 240; // PinkFAlgS3001.output_gain, linear
    constexpr uint16_t Test_Band = 261;            // EQGenFilterDPS300Alg1.B2_1: 2 Filter x 5 Werte (B2, B1, B0, A2, A1)
    constexpr uint16_t Test_Gain = 753;            // HWGainADAU145XAlg7.target, linear
    constexpr uint16_t Test_Mute_L = 784;          // MuteHWSlewAlgADAU145X4.mute, 1 = Ton an
    constexpr uint16_t Test_Mute_R = 781;          // MuteHWSlewAlgADAU145X3.mute, 1 = Ton an
}

#endif
