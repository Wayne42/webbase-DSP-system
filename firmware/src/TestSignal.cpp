/****************************************************************************
 * Filename:    TestSignal.cpp
 * Description: Testtöne im DSP steuern, Aufbau und Ablauf siehe TestSignal.h
 * License:     GPL-3.0 License
 ****************************************************************************/

#include <Arduino.h>
#include "TestSignal.h"
#include "Dsp.h"
#include "Sound.h"

static const uint32_t FADE_MS = 100; // Wartezeit, bis die Gain-/Mute-Blöcke (HW slew) ausgeblendet haben

// Ausgang des Rosa-Filters so, dass Test_Gain = 0 dB etwa TEST_NOISE_MAX_DB (RMS) ergibt.
// Berechnet für gleichverteiltes weißes Rauschen ±1 und Input = -10 dB (SigmaStudio). Der genaue Wert ist
// unkritisch: Die Kalibrierung misst den tatsächlichen Ausgangspegel.
static const float PINK_OUTPUT_DB = -14.9f;
// Dasselbe für die Rauschbänder: ergibt bei allen Bändern etwa TEST_BAND_MAX_DB (RMS)
static const float BAND_OUTPUT_DB = 7.0f;
// Je Filter, zwei hintereinander: eine Oktave daneben ca. -31 dB. Rechnung für einen Bandpass, doppelte Frequenz (v = 2):
//   Dämpfung = 10 * log10(1 + Q² * (v - 1/v)²) = 10 * log10(1 + 16 * 2,25) = 15,7 dB, mit zwei Filtern 31,4 dB
// So testet der Hörtest wirklich nur das eine Band. Breite zusammen etwa 1/4 Oktave.
static const float BAND_Q = 4.0f;

enum class State : uint8_t
{
    Idle,    // Musik läuft normal
    FadeOut, // Musik und altes Testsignal blenden aus, danach startet "current"
    Playing,
    Silent,  // kein Ton, Musik bleibt stumm (Pause im Hörtest, Raumgeräusch messen)
    Release  // Testsignal blendet aus, danach kommt die Musik zurück
};

static State state = State::Idle;
static TestSignal current;
static uint32_t stateSinceMs = 0;
static uint32_t silentMs = 0;
static bool sourceLoaded = false; // loaded läuft gerade im DSP (Test_Gain kann trotzdem 0 sein)
static TestSignal loaded;

static void setState(State newState)
{
    state = newState;
    stateSinceMs = millis();
}

// Bandpass (RBJ, 0 dB in der Mitte) in beide Filter von Test_Band schreiben; freqHz = 0: neutral
static void writeBandFilter(float freqHz)
{
    float coeffs[5] = {0.0f, 0.0f, 1.0f, 0.0f, 0.0f}; // B2, B1, B0, A2, A1
    if (freqHz > 0.0f)
    {
        const float w = 2.0f * (float)M_PI * freqHz / DSP_SAMPLINGFREQ;
        const float alpha = sinf(w) / (2.0f * BAND_Q);
        const float a0 = 1.0f + alpha;
        coeffs[0] = -alpha / a0;
        coeffs[1] = 0.0f;
        coeffs[2] = alpha / a0;
        coeffs[3] = -(1.0f - alpha) / a0;  // A2 und A1 speichert der DSP mit umgekehrtem Vorzeichen
        coeffs[4] = 2.0f * cosf(w) / a0;
    }
    dspSafeload(DSPAddresses::Test_Band, coeffs, 5);
    dspSafeload(DSPAddresses::Test_Band + 5, coeffs, 5);
}

static void writeSourcesOff()
{
    sourceLoaded = false;
    dspSafeload(DSPAddresses::Test_Sine_Gain, 0.0f);
    dspSafeload(DSPAddresses::Test_Noise_Enable, 0.0f);
}

static void writeSource()
{
    writeSourcesOff();
    switch (current.type)
    {
    case TestSignalType::Sine:
        // Schrittweite des Sinus-Blocks: 1,0 = halbe Abtastrate, also freq / (Abtastrate / 2) (aus dem Export nachgerechnet)
        dspSafeload(DSPAddresses::Test_Sine_Increment, 2.0f * current.freqHz / DSP_SAMPLINGFREQ);
        dspSafeload(DSPAddresses::Test_Sine_Gain, dbToLinear(TEST_SINE_MAX_DB));
        break;
    case TestSignalType::Noise:
        writeBandFilter(0.0f);
        dspSafeload(DSPAddresses::Test_Pink_OutputGain, dbToLinear(PINK_OUTPUT_DB));
        dspSafeload(DSPAddresses::Test_Noise_Enable, 1.0f);
        break;
    case TestSignalType::Band:
        writeBandFilter(current.freqHz);
        dspSafeload(DSPAddresses::Test_Pink_OutputGain, dbToLinear(BAND_OUTPUT_DB));
        dspSafeload(DSPAddresses::Test_Noise_Enable, 1.0f);
        break;
    }
    loaded = current;
    sourceLoaded = true;
}

float testSignalMaxDb(TestSignalType type)
{
    switch (type)
    {
    case TestSignalType::Sine:
        return TEST_SINE_MAX_DB;
    case TestSignalType::Noise:
        return TEST_NOISE_MAX_DB;
    default:
        return TEST_BAND_MAX_DB;
    }
}

// Die Quelle läuft immer mit ihrem Höchstpegel, Test_Gain senkt nur ab (nie über 0 dB):
//   Test_Gain = gewünschter Pegel - Höchstpegel. Beispiel Rauschband: -60 - (-15) = -45 dB -> Faktor 0,0056
static void writeLevelAndSide()
{
    dspSafeload(DSPAddresses::Test_Mute_L, current.left ? 1.0f : 0.0f); // 1 = Ton an, 0 = stumm
    dspSafeload(DSPAddresses::Test_Mute_R, current.right ? 1.0f : 0.0f);
    dspSafeload(DSPAddresses::Test_Gain, dbToLinear(min(current.levelDb - testSignalMaxDb(current.type), 0.0f)));
}

void testSignalStart(const TestSignal &signal)
{
    current = signal;
    const bool sameSource = sourceLoaded && signal.type == loaded.type &&
                            (signal.type == TestSignalType::Noise || signal.freqHz == loaded.freqHz);

    // Quelle läuft schon und die Musik ist stumm: nur Pegel und Seite ändern, die Dauer beginnt neu
    if (sameSource && (state == State::Playing || state == State::Silent))
    {
        writeLevelAndSide();
        setState(State::Playing);
        return;
    }
    if (state == State::FadeOut)
    {
        return; // blendet schon aus, danach startet das neue Signal
    }
    setMusicMutedForTest(true);
    dspSafeload(DSPAddresses::Test_Gain, 0.0f);
    setState(State::FadeOut);
}

void testSignalSilence(uint32_t durationMs)
{
    setMusicMutedForTest(true);
    dspSafeload(DSPAddresses::Test_Gain, 0.0f);
    silentMs = durationMs;
    setState(State::Silent);
}

void testSignalStop()
{
    if (state == State::Idle || state == State::Release)
    {
        return;
    }
    dspSafeload(DSPAddresses::Test_Gain, 0.0f);
    setState(State::Release);
}

void testSignalReset()
{
    dspSafeload(DSPAddresses::Test_Gain, 0.0f);
    dspSafeload(DSPAddresses::Test_Mute_L, 0.0f);
    dspSafeload(DSPAddresses::Test_Mute_R, 0.0f);
    writeSourcesOff();
    setMusicMutedForTest(false);
    setState(State::Idle);
}

const char *testSignalResetAndCheck()
{
    testSignalReset();
    writeBandFilter(0.0f); // neutral
    dspSafeload(DSPAddresses::Test_Pink_OutputGain, dbToLinear(PINK_OUTPUT_DB));
    delay(5); // der DSP übernimmt Safeload-Werte erst mit dem nächsten Sample

    const struct
    {
        const char *name;
        uint16_t address;
        float expected;
    } checks[] = {
        {"Test_Gain", DSPAddresses::Test_Gain, 0.0f},
        {"Test_Mute_L", DSPAddresses::Test_Mute_L, 0.0f},
        {"Test_Mute_R", DSPAddresses::Test_Mute_R, 0.0f},
        {"Test_Sinus", DSPAddresses::Test_Sine_Gain, 0.0f},
        {"Test_White_Noise", DSPAddresses::Test_Noise_Enable, 0.0f},
        {"Pink Flt1", DSPAddresses::Test_Pink_OutputGain, dbToLinear(PINK_OUTPUT_DB)},
    };
    const char *wrong = nullptr;
    for (const auto &check : checks)
    {
        const float value = dspRead(check.address);
        const bool same = fabsf(value - check.expected) < 0.001f;
        Serial.printf("[Testsignal] %s (Adresse %u): %.4f, erwartet %.4f%s\n", check.name, check.address, value, check.expected, same ? "" : "  <- FALSCH");
        if (!same && wrong == nullptr)
            wrong = check.name;
    }
    for (uint8_t i = 0; i < 10; i++) // 2 Filter x (B2, B1, B0, A2, A1), neutral: nur B0 = 1
    {
        const float value = dspRead(DSPAddresses::Test_Band + i);
        if (!(fabsf(value - (i % 5 == 2 ? 1.0f : 0.0f)) < 0.001f))
        {
            Serial.printf("[Testsignal] Test_Band (Adresse %u): %.4f  <- FALSCH\n", DSPAddresses::Test_Band + i, value);
            if (wrong == nullptr)
                wrong = "Test_Band";
        }
    }
    return wrong;
}

void testSignalLoop()
{
    const uint32_t elapsed = millis() - stateSinceMs;
    switch (state)
    {
    case State::Idle:
        break;
    case State::FadeOut:
        if (elapsed >= FADE_MS)
        {
            writeSource();
            writeLevelAndSide();
            setState(State::Playing);
        }
        break;
    case State::Playing:
        if (elapsed >= current.durationMs)
        {
            if (current.hold)
            {
                testSignalSilence(TEST_HOLD_MS);
            }
            else
            {
                testSignalStop();
            }
        }
        break;
    case State::Silent:
        if (elapsed >= silentMs)
        {
            testSignalStop();
        }
        break;
    case State::Release:
        if (elapsed >= FADE_MS)
        {
            testSignalReset();
        }
        break;
    }
}
