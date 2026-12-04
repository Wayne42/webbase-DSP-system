/****************************************************************************
 * Filename:    TestSignal.h
 * Description: Testtöne, die der DSP selbst erzeugt (Hörtest: schmale Rauschbänder, Einmessen: rosa Rauschen).
 *              So kommt der Ton aus den Lautsprechern am DSP und nicht aus dem Handy.
 * License:     GPL-3.0 License
 *
 * Aufbau im DSP (SigmaStudio):
 *   Test_Sinus ─────────────────────────────┐
 *   Test_White_Noise → Pink Flt1 → Test_Band ┴→ Test_Gain ─┬→ Test_Mute_L → Sum_L → Ausgang L
 *                                                          └→ Test_Mute_R → Sum_R → Ausgang R
 * Test_Band ist für "Noise" neutral und für "Band" ein schmaler Bandpass (2 Filter hintereinander).
 * Das Testsignal kommt HINTER Limiter und Ch1_Mute/Ch2_Mute dazu. Der Limiter schützt hier also
 * nicht, deshalb ist der Pegel unten fest begrenzt. Die Musik wird währenddessen stumm geschaltet.
 *
 * Ablauf: Musik und Testsignal ausblenden -> Quelle/Frequenz umstellen -> Testsignal einblenden.
 * Während eines Hörtests (hold) bleibt die Musik zwischen den Tönen stumm, höchstens TEST_HOLD_MS lang.
 * Das Testsignal endet von selbst: nach Ablauf der Dauer, bei Bluetooth-Trennung und bei Mute.
 ****************************************************************************/

#ifndef TESTSIGNAL_H
#define TESTSIGNAL_H

#include <stdint.h>

enum class TestSignalType : uint8_t
{
    Sine, // Pegel = Spitzenwert in dBFS (der Ausgangspegel zeigt RMS, also 3 dB weniger)
    Noise, // rosa Rauschen, Pegel = ungefährer RMS-Wert in dBFS
    Band   // Rauschband um freqHz (ca. 1/4 Oktave), Pegel = ungefährer RMS-Wert in dBFS
};

struct TestSignal
{
    TestSignalType type = TestSignalType::Sine;
    float freqHz = 1000.0f; // nur Sinus und Band
    float levelDb = -60.0f;
    bool left = true;
    bool right = true;
    uint32_t durationMs = 1000;
    bool hold = false; // danach Musik stumm lassen, weil gleich der nächste Ton kommt
};

// Grenzen (Api.cpp lehnt Werte außerhalb ab)
#define TEST_SINE_MAX_DB -10.0f
#define TEST_NOISE_MAX_DB -20.0f
#define TEST_BAND_MAX_DB -15.0f // Spitzen liegen etwa 12 dB höher, also noch unter 0 dBFS
#define TEST_LEVEL_MIN_DB -100.0f
#define TEST_FREQ_MIN_HZ 20.0f
#define TEST_FREQ_MAX_HZ 20000.0f
#define TEST_DURATION_MIN_MS 100
#define TEST_DURATION_MAX_MS 60000
#define TEST_HOLD_MS 15000

float testSignalMaxDb(TestSignalType type); // höchster erlaubter Pegel

// Nur aus loop() heraus aufrufen (schreibt per SPI)
void testSignalStart(const TestSignal &signal); // läuft schon dasselbe Signal: nur Pegel, Seite und Dauer ändern
void testSignalSilence(uint32_t durationMs);    // Stille: Musik stumm, kein Ton (z. B. Raumgeräusch messen)
void testSignalStop();                          // weich ausblenden, danach Musik wieder an
void testSignalReset();                         // sofort alles aus (nach dem Start des ESP32)
// Debug: alles aus, beide Testkanäle stumm, Test_Band neutral; liest die Werte danach aus dem DSP zurück.
// Liefert nullptr, wenn alles stimmt, sonst den Namen des ersten Blocks mit falschem Wert.
const char *testSignalResetAndCheck();
void testSignalLoop();

#endif
