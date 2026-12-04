/****************************************************************************
 * Filename:    IO.cpp
 * Description: IO.cpp from webbase-DSP-system
 * Author:      Luca Echterhof
 * Year:        2025
 * License:     GPL-3.0 License
 ****************************************************************************/

#include "IO.h"
#include "DSPSignals.h"

//  Filter-Methode Implementierungen
bool GlobalData::Filter::getHasChanged() const { return hasChanged; }
void GlobalData::Filter::setHasChanged(bool value) { hasChanged = value; }

bool GlobalData::Filter::getHasChangedBypassed() const { return hasChangedBypass; }
void GlobalData::Filter::setHasChangedBypassed(bool value) { hasChangedBypass = value; }

uint8_t GlobalData::Filter::getBypass() const { return bypass; };
void GlobalData::Filter::setBypass(uint8_t value) { bypass = value; }

double GlobalData::Filter::getA1() const { return a1; }
void GlobalData::Filter::setA1(double value) { a1 = value; }

double GlobalData::Filter::getA2() const { return a2; }
void GlobalData::Filter::setA2(double value) { a2 = value; }

double GlobalData::Filter::getB0() const { return b0; }
void GlobalData::Filter::setB0(double value) { b0 = value; }

double GlobalData::Filter::getB1() const { return b1; }
void GlobalData::Filter::setB1(double value) { b1 = value; }

double GlobalData::Filter::getB2() const { return b2; }
void GlobalData::Filter::setB2(double value) { b2 = value; }

float GlobalData::Filter::getFreq() const { return freq; }
void GlobalData::Filter::setFreq(float value) { freq = value; }

float GlobalData::Filter::getGain() const { return gain; }
void GlobalData::Filter::setGain(float value) { gain = value; }

float GlobalData::Filter::getQ() const { return q; }
void GlobalData::Filter::setQ(float value) { q = value; }

float GlobalData::Filter::getSamplingFreq() const { return samplingFreq; }
void GlobalData::Filter::setSamplingFreq(float value) { samplingFreq = value; }

uint16_t GlobalData::Filter::getSlewMode() const { return slewMode; }
void GlobalData::Filter::setSlewMode(uint16_t value) { slewMode = value; }

void GlobalData::Filter::setDSPAddresses(const FilterDSPAddresses &addresses) { dspAddresses = addresses; }
const FilterDSPAddresses &GlobalData::Filter::getDSPAddresses() const { return dspAddresses; }
bool GlobalData::Filter::hasDSPAddresses() const { return dspAddresses.isAssigned(); }

uint8_t GlobalData::Filter::getParameterCount() const { return FILTER_PARAMETER_COUNT; }

// Schreibt die übergebenen Koeffizienten per Safeload nacheinander auf Ch1 und Ch2
void GlobalData::Filter::writeCoefficientsSafeload(double b2Value, double b1Value, double b0Value, double a2Value, double a1Value)
{
    if (!hasDSPAddresses())
    {
        Serial.println("Filter hat keine DSP-Adressen (DSP_ADDR_UNASSIGNED) -> nichts geschrieben");
        return;
    }

    auto *safeload = globalData->getSafeloadPtr();

    if (safeload == nullptr)
    {
        Serial.println("Safeloadptr is Null GlobalData::Filter::writeCoefficientsSafeload()");
        return;
    }

    const uint16_t startAddresses[] = {dspAddresses.b2Ch1, dspAddresses.b2Ch2}; // Ch1, Ch2

    for (uint16_t startAddress : startAddresses)
    {
        while (!safeload->checkSafeloadAudioFrameOver())
        {
            // bad praticese // Wait until the current audio frame is complete before writing to safeload
            delayMicroseconds(1);
        }

        //  Daten schreiben in die Safeload Register spätere Adressen für Data aufsteigend
        dspWriteRegister_8_24(safeload->getDSPAdressSafeloadData0(), static_cast<float>(b2Value));
        dspWriteRegister_8_24(safeload->getDSPAdressSafeloadData1(), static_cast<float>(b1Value));
        dspWriteRegister_8_24(safeload->getDSPAdressSafeloadData2(), static_cast<float>(b0Value));
        dspWriteRegister_8_24(safeload->getDSPAdressSafeloadData3(), static_cast<float>(a2Value));
        dspWriteRegister_8_24(safeload->getDSPAdressSafeloadData4(), static_cast<float>(a1Value));

        // Erste Adresse übergeben wird dann intern hochgezählt bis a1 liegen hintereinander die Adressen
        dspWriteSafeloadAdressRegister(startAddress);
        // Write Number Register With Anzahl der geschrieben Daten
        dspWriteRegisterFixPoint(safeload->getDSPAdressSafeloadNumber(), FILTER_PARAMETER_COUNT);
    }
}

bool GlobalData::Filter::isConfigured() const { return freq > 0.0f && q > 0.0f; }

// Schreibt die berechneten Koeffizienten
void GlobalData::Filter::writeSafeloadRegister()
{
    writeCoefficientsSafeload(b2, b1, b0, a2, a1);
}

// Bypass: alle Koeffizienten 0 außer B0 = 1 (Durchgang)
void GlobalData::Filter::writeBypassedSafeloadRegister()
{
    writeCoefficientsSafeload(0.0, 0.0, 1.0, 0.0, 0.0);
}

// Meter Implementierungen

long GlobalData::Meter::getLastSend() { return lastSend; }
void GlobalData::Meter::setLastSend(long value) { lastSend = value; }
uint16_t GlobalData::Meter::getsendIntervall() { return sendIntervall_ms; }

void GlobalData::Meter::updateMeterValues()
{
    MeterLdB = floatTodB(sqrt(dspReadRegister(dspAdressMeterLCh1)));
    // Serial.println("Meter L:" + String(MeterLdB));
    MeterRdB = floatTodB(sqrt(dspReadRegister(dspAdressMeterRCh2)));
    // Serial.println("Meter R:" + String(MeterRdB));
}

// Bandpegel der 4 Diagnose-Blöcke lesen und in dBFS umrechnen.
// Der DSP rechnet Pegel in Einheiten von 96 dB: Laut Export ist der Parameter DECAY genau "dB/s / (96 * Abtastrate)"
// (Diagnose 100 dB/s, Limiter 50 dB/s). _RTA_Out_n liegt danach zwischen etwa -1,5 und +0,2 und wird mit 96 multipliziert.
// Dass _RTA_Out_n diese Einheit hat, ist auf der Hardware noch nicht bestätigt. Deshalb entscheidet der Wertebereich
// aller 28 Werte: -96-dB-Einheiten werden nie kleiner als -3, direkte dB-Werte fast immer, lineare Leistungen nie negativ.
enum class RtaFormat : uint8_t
{
    Unknown,
    Db96,  // dB / 96
    Db,    // dB
    Linear // Leistung (1.0 = 0 dBFS)
};

static RtaFormat detectRtaFormat(const float *raw, size_t count)
{
    float lowest = 0.0f;
    for (size_t i = 0; i < count; i++)
    {
        if (isfinite(raw[i]))
            lowest = min(lowest, raw[i]);
    }
    if (lowest < -3.0f)
        return RtaFormat::Db;
    return lowest < 0.0f ? RtaFormat::Db96 : RtaFormat::Linear;
}

static float rtaToDb(float raw, RtaFormat format)
{
    float db = raw;
    if (format == RtaFormat::Db96)
        db = raw * 96.0f;
    else if (format == RtaFormat::Linear)
        db = raw > 0.0f ? 10.0f * log10f(raw) : RTA_DB_MIN;
    return isfinite(db) ? constrain(db, RTA_DB_MIN, RTA_DB_MAX) : RTA_DB_MIN;
}

void GlobalData::Meter::updateRtaValues()
{
    const uint16_t addresses[4] = {dspAdressRtaPreL, dspAdressRtaPreR, dspAdressRtaPostL, dspAdressRtaPostR};
    float *targets[4] = {rtaPreL, rtaPreR, rtaPostL, rtaPostR};
    float raw[4 * NUM_RTA_BANDS];
    for (uint8_t i = 0; i < 4 * NUM_RTA_BANDS; i++)
    {
        raw[i] = dspReadRegister(addresses[i / NUM_RTA_BANDS] + i % NUM_RTA_BANDS);
    }

    const RtaFormat format = detectRtaFormat(raw, 4 * NUM_RTA_BANDS);
    static RtaFormat lastFormat = RtaFormat::Unknown;
    if (format != lastFormat)
    {
        lastFormat = format;
        Serial.printf("[Diagnose] Format der Bandpegel: %s (Band 1 links vorher: roh %.4f = %.1f dBFS)\n",
                      format == RtaFormat::Db96 ? "dB/96" : (format == RtaFormat::Db ? "dB" : "linear"),
                      raw[0], rtaToDb(raw[0], format));
    }
    for (uint8_t i = 0; i < 4 * NUM_RTA_BANDS; i++)
    {
        targets[i / NUM_RTA_BANDS][i % NUM_RTA_BANDS] = rtaToDb(raw[i], format);
    }
}

// Mittenfrequenz eines Bandpasses aus seinen Koeffizienten (SigmaDSP speichert A1/A2 mit invertiertem Vorzeichen).
// Bandpass (RBJ): a2 = (1 - alpha) / (1 + alpha), a1 = -2 cos(w) / (1 + alpha)
static float bandpassCenterHz(float storedA1, float storedA2)
{
    const float a2 = -storedA2;
    if (!isfinite(storedA1) || !isfinite(a2) || a2 <= -1.0f || a2 >= 1.0f)
    {
        return 0.0f;
    }
    const float alpha = (1.0f - a2) / (1.0f + a2);
    const float cosW = constrain(storedA1 * (1.0f + alpha) / 2.0f, -1.0f, 1.0f);
    return acosf(cosW) * DSP_SAMPLINGFREQ / (2.0f * PI);
}

void GlobalData::Meter::readRtaFrequencies(float freqs[4][NUM_RTA_BANDS])
{
    const uint16_t outAddresses[4] = {dspAdressRtaPreL, dspAdressRtaPreR, dspAdressRtaPostL, dspAdressRtaPostR};
    for (uint8_t block = 0; block < 4; block++)
    {
        const uint16_t coeffStart = outAddresses[block] - NUM_RTA_BANDS * 5; // Koeffizienten liegen vor _RTA_Out_0
        for (uint8_t band = 0; band < NUM_RTA_BANDS; band++)
        {
            const uint16_t base = coeffStart + band * 5; // B2, B1, B0, A2, A1
            freqs[block][band] = bandpassCenterHz(dspReadRegister(base + 4), dspReadRegister(base + 3));
        }
    }
}

float GlobalData::Meter::getLdB()
{
    return MeterLdB;
};
float GlobalData::Meter::getRdB()
{

    return MeterRdB;
};

void GlobalData::Meter::refresh()
{
    updateMeterValues();
    updateRtaValues();
}

// Wert in 0,1 dB als int16 little-endian; nicht endlich -> -32768 (kein Wert)
static void putDb10(uint8_t *&p, float db)
{
    int16_t value = -32768;
    if (isfinite(db))
    {
        value = (int16_t)constrain(lroundf(db * 10.0f), -32767L, 32767L);
    }
    *p++ = (uint8_t)(value & 0xFF);
    *p++ = (uint8_t)((value >> 8) & 0xFF);
}

size_t GlobalData::Meter::getBinary(uint8_t *buffer, size_t capacity)
{
    if (capacity < BINARY_SIZE)
    {
        return 0;
    }
    uint8_t *p = buffer;
    *p++ = 1; // Version
    putDb10(p, MeterLdB);
    putDb10(p, MeterRdB);
    putDb10(p, globalData->getGainPrePtr()->getGaindB());
    putDb10(p, globalData->getGainPostPtr()->getGaindB());
    const float *blocks[4] = {rtaPreL, rtaPreR, rtaPostL, rtaPostR};
    for (const float *block : blocks)
    {
        for (uint8_t band = 0; band < NUM_RTA_BANDS; band++)
        {
            putDb10(p, block[band]);
        }
    }
    return p - buffer;
}

// Mute Methoden Implementierungen
bool GlobalData::Mute::getHasChanged() const { return hasChanged; }
void GlobalData::Mute::setHasChanged(bool value) { hasChanged = value; }

uint8_t GlobalData::Mute::getMute() const { return mute; }
void GlobalData::Mute::setMute(uint8_t value) { mute = value; }
void GlobalData::Mute::setTestSignalActive(bool value) { testSignalActive = value; }

uint16_t GlobalData::Mute::getSlewMode() const { return slewMode; }
void GlobalData::Mute::setSlewMode(uint16_t value) { slewMode = value; }

uint16_t GlobalData::Mute::getDSPAdressMuteCh1() const { return dspAdressMuteCh1; }
uint16_t GlobalData::Mute::getDSPAdressSlewMCh1() const { return dspAdressSlewMCh1; }
uint16_t GlobalData::Mute::getDSPAdressMuteCh2() const { return dspAdressMuteCh2; }
uint16_t GlobalData::Mute::getDSPAdressSlewMCh2() const { return dspAdressSlewMCh2; }
uint8_t GlobalData::Mute::getParameterCount() const { return parameterCount; }

void GlobalData::Mute::writeRegister()
{
    const float value = testSignalActive ? 0.0f : mute;

    // Write Ch1 Mute  and Slew
    dspWriteRegister_8_24(dspAdressMuteCh1, value);
    // dspWriteRegisterFixPoint(dspAdressSlewMCh1, static_cast<uint32_t>(slewMode));

    // Write Ch2 Mute and Slew
    dspWriteRegister_8_24(dspAdressMuteCh2, value);
    // dspWriteRegisterFixPoint(dspAdressSlewMCh2, static_cast<uint32_t>(slewMode));
}

// Safeload Methoden Implemtierung
uint16_t GlobalData::Safeload::getDSPAdressSafeloadData0() const { return dspAdressSafeloadData0; }
uint16_t GlobalData::Safeload::getDSPAdressSafeloadData1() const { return dspAdressSafeloadData1; }
uint16_t GlobalData::Safeload::getDSPAdressSafeloadData2() const { return dspAdressSafeloadData2; }
uint16_t GlobalData::Safeload::getDSPAdressSafeloadData3() const { return dspAdressSafeloadData3; }
uint16_t GlobalData::Safeload::getDSPAdressSafeloadData4() const { return dspAdressSafeloadData4; }
uint16_t GlobalData::Safeload::getDSPAdressSafeloadAdress() const { return dspAdressSafeloadAdress; }
uint16_t GlobalData::Safeload::getDSPAdressSafeloadNumber() const { return dspAdressSafeloadNumber; }

bool GlobalData::Safeload::checkSafeloadAudioFrameOver()
{

    if ((micros() - lastSafeloadMicros) >= minAudioFrameDurationMicros)
    {
        lastSafeloadMicros = micros();
        return true;
    }
    else
        return false;
}

void GlobalData::Safeload::write(uint16_t targetAddress, const float *values, uint8_t count)
{
    if (count == 0 || count > 5)
    {
        return;
    }
    const uint16_t dataAddresses[] = {dspAdressSafeloadData0, dspAdressSafeloadData1, dspAdressSafeloadData2,
                                      dspAdressSafeloadData3, dspAdressSafeloadData4};
    while (!checkSafeloadAudioFrameOver())
    {
        // Wait until the current audio frame is complete before writing to safeload
        delayMicroseconds(1);
    }
    for (uint8_t i = 0; i < count; i++)
    {
        dspWriteRegister_8_24(dataAddresses[i], values[i]);
    }
    dspWriteSafeloadAdressRegister(targetAddress);
    dspWriteRegisterFixPoint(dspAdressSafeloadNumber, count);
}

// Gain Methoden Implementierung
bool GlobalData::Gain::getHasChanged() const { return hasChanged; }
void GlobalData::Gain::setHasChanged(bool value) { hasChanged = value; }

float GlobalData::Gain::getGainLinear() const { return gainLinear; }
void GlobalData::Gain::setGainLinear(float value)
{
    // ist das schlau das an der stelle zu machen?
    gainLinear = value;
    gaindB = floatTodB(value);
}

float GlobalData::Gain::getGaindB() const { return gaindB; }
void GlobalData::Gain::setGaindB(float value)
{
    // ist das schlau das an der stelle zu machen?
    gaindB = value;
    gainLinear = dBToFloat(value);
}

uint16_t GlobalData::Gain::getSlewMode() const { return slewMode; }
void GlobalData::Gain::setSlewMode(uint16_t value) { slewMode = value; }

uint16_t GlobalData::Gain::getDSPAdressGainCh1() const { return dspAdressGainCh1; }

uint16_t GlobalData::Gain::getDSPAdressGainCh2() const { return dspAdressGainCh2; }

uint16_t GlobalData::Gain::getDSPAdressSlewMCh1() const { return dspAdressSlewMCh1; }

uint16_t GlobalData::Gain::getDSPAdressSlewMCh2() const { return dspAdressSlewMCh2; }

uint8_t GlobalData::Gain::getParameterCount() const { return parameterCount; }

void GlobalData::Gain::writeSafeloadRegister()
{
    const float value = diagBypass ? 1.0f : gainLinear;
    auto *safeload = globalData->getSafeloadPtr();

    if (safeload == nullptr)
    {
        Serial.println("Safeloadptr is Null GlobalData::Gain::writeSafeLoadRegister()");
        return;
    }

    while (!safeload->checkSafeloadAudioFrameOver())
    {
        // bad praticese // Wait until the current audio frame is complete before writing to safeload
        delayMicroseconds(1);
    }
    // Write Filter Ch1

    //  Daten schreiben in die Safeload Register spätere Adressen für Data aufsteigend
    dspWriteRegister_8_24(safeload->getDSPAdressSafeloadData0(), value);

    // Erste Adresse übergeben wird dann intern hochgezählt bis a2 liegen hintereinander die Adressen
    dspWriteSafeloadAdressRegister(dspAdressGainCh1);
    // Write Number Register With Anzahl der geschrieben Daten
    dspWriteRegisterFixPoint(safeload->getDSPAdressSafeloadNumber(), parameterCount);

    while (!safeload->checkSafeloadAudioFrameOver())
    {
        // bad praticese // Wait until the current audio frame is complete before writing to safeload
        delayMicroseconds(1);
    }

    // Write Filter Ch2

    //  Daten schreiben in die Safeload Register spätere Adressen für Data aufsteigend
    dspWriteRegister_8_24(safeload->getDSPAdressSafeloadData0(), value);

    // Erste Adresse übergeben wird dann intern hochgezählt bis a2 liegen hintereinander die Adressen
    dspWriteSafeloadAdressRegister(dspAdressGainCh2);
    // Write Number Register With Anzahl der geschrieben Daten
    dspWriteRegisterFixPoint(safeload->getDSPAdressSafeloadNumber(), parameterCount);
}

// Limiter Methoden Implementierung
bool GlobalData::Limiter::getHasChanged() const { return hasChanged; }
void GlobalData::Limiter::setHasChanged(bool value) { hasChanged = value; }

bool GlobalData::Limiter::getEnabled() const { return enabled; }
void GlobalData::Limiter::setEnabled(bool value) { enabled = value; }

float GlobalData::Limiter::getThresholdDb() const { return thresholdDb; }
void GlobalData::Limiter::setThresholdDb(float value)
{
    if (isnan(value))
    {
        return;
    }
    thresholdDb = constrain(value, MIN_THRESHOLD_DB, MAIN_THRESHOLD_DB);
}

float GlobalData::Limiter::getOffsetDb() const
{
    return (enabled && !diagBypass) ? (MAIN_THRESHOLD_DB - thresholdDb) : OFF_OFFSET_DB;
}

bool GlobalData::Limiter::getDiagBypass() const { return diagBypass; }
void GlobalData::Limiter::setDiagBypass(bool value) { diagBypass = value; }

// Schreibt einen einzelnen 8.24-Wert per Safeload an die Zieladresse
static void writeSingleSafeload(GlobalData::Safeload *safeload, uint16_t targetAddress, float value)
{
    safeload->write(targetAddress, &value, 1);
}

void GlobalData::Limiter::writeSafeloadRegister()
{
    auto *safeload = globalData->getSafeloadPtr();

    if (safeload == nullptr)
    {
        Serial.println("Safeloadptr is Null GlobalData::Limiter::writeSafeloadRegister()");
        return;
    }

    const float offsetDb = getOffsetDb();
    const float preLinear = dBToFloat(offsetDb);   // Pre:  +X dB
    const float postLinear = dBToFloat(-offsetDb); // Post: -X dB

    // Zuerst den Block schreiben, der leiser macht, damit zwischen den beiden Safeloads
    // nie kurzzeitig mehr Pegel am Ausgang ankommt als vorher oder nachher.
    if (offsetDb > writtenOffsetDb)
    {
        writeSingleSafeload(safeload, dspAdressPost, postLinear);
        writeSingleSafeload(safeload, dspAdressPre, preLinear);
    }
    else
    {
        writeSingleSafeload(safeload, dspAdressPre, preLinear);
        writeSingleSafeload(safeload, dspAdressPost, postLinear);
    }
    writtenOffsetDb = offsetDb;
}

// Compressor Methoden Implementierung
bool GlobalData::Compressor::getHasChanged() const { return hasChanged; }
void GlobalData::Compressor::setHasChanged(bool value) { hasChanged = value; }

bool GlobalData::Compressor::getCompEnabled() const { return compEnabled; }
void GlobalData::Compressor::setCompEnabled(bool value) { compEnabled = value; }
bool GlobalData::Compressor::getExpEnabled() const { return expEnabled; }
void GlobalData::Compressor::setExpEnabled(bool value) { expEnabled = value; }

bool GlobalData::Compressor::getDiagBypassComp() const { return diagBypassComp; }
void GlobalData::Compressor::setDiagBypassComp(bool value) { diagBypassComp = value; }
bool GlobalData::Compressor::getDiagBypassExp() const { return diagBypassExp; }
void GlobalData::Compressor::setDiagBypassExp(bool value) { diagBypassExp = value; }

const GlobalData::Compressor::Band &GlobalData::Compressor::getBand(uint8_t index) const
{
    return bands[index < NUM_BANDS ? index : 0];
}

void GlobalData::Compressor::setBand(uint8_t index, float expThreshold, float threshold, float ratio)
{
    if (index >= NUM_BANDS || isnan(expThreshold) || isnan(threshold) || isnan(ratio))
    {
        return;
    }
    Band &band = bands[index];
    band.threshold = constrain(threshold, THRESHOLD_MIN_DB, THRESHOLD_MAX_DB);
    band.expThreshold = constrain(expThreshold, EXP_THRESHOLD_MIN_DB, band.threshold);
    band.ratio = constrain(ratio, RATIO_MIN, RATIO_MAX);
}

float GlobalData::Compressor::gainDb(uint8_t index, float inputDb) const
{
    const Band &band = getBand(index);
    float gain = 0.0f;
    if (compEnabled && !diagBypassComp && inputDb > band.threshold)
    {
        // Ausgang = Schwelle + (Eingang - Schwelle) / Ratio
        gain -= (inputDb - band.threshold) * (1.0f - 1.0f / band.ratio);
    }
    if (expEnabled && !diagBypassExp && inputDb < band.expThreshold)
    {
        // Expansion 1:2: pro dB unter der Schwelle 1 dB zusätzliche Absenkung (begrenzt)
        const float maxAttenuation = EXP_MAX_ATT_DB; // Kopie: static constexpr nicht per Referenz an min() übergeben
        gain -= min((band.expThreshold - inputDb) * (EXP_RATIO - 1.0f), maxAttenuation);
    }
    return gain;
}

void GlobalData::Compressor::writeTables()
{
    auto *safeload = globalData->getSafeloadPtr();
    if (safeload == nullptr)
    {
        Serial.println("Safeloadptr is Null GlobalData::Compressor::writeTables()");
        return;
    }

    float table[POINTS_PER_BAND];
    for (uint8_t band = 0; band < NUM_BANDS; band++)
    {
        for (uint8_t i = 0; i < POINTS_PER_BAND - 1; i++)
        {
            table[i] = dBToFloat(gainDb(band, TABLE_START_DB + TABLE_STEP_DB * i));
        }
        // letzter Eintrag (+24 dBFS): Ausgang bleibt auf dem Wert von +21 dBFS
        table[POINTS_PER_BAND - 1] = table[POINTS_PER_BAND - 2] * M_SQRT1_2;

        // in Blöcken zu 5 Werten per Safeload schreiben
        const uint16_t bandAddress = dspAdressPoints + band * POINTS_PER_BAND;
        for (uint8_t offset = 0; offset < POINTS_PER_BAND; offset += 5)
        {
            const uint8_t count = min<uint8_t>(5, POINTS_PER_BAND - offset);
            safeload->write(bandAddress + offset, &table[offset], count);
        }
    }
}

// Konstruktor Implementierung
GlobalData::GlobalData()
    : mute1(
          DSPAddresses::Ch1_Mute,
          DSPAddresses::Ch1_Mute_SlewMode,
          DSPAddresses::Ch2_Mute,
          DSPAddresses::Ch2_Mute_SlewMode),
      safeload(
          DSPAddresses::Safeload_Data0,
          DSPAddresses::Safeload_Data1,
          DSPAddresses::Safeload_Data2,
          DSPAddresses::Safeload_Data3,
          DSPAddresses::Safeload_Data4,
          DSPAddresses::Safeload_Adress,
          DSPAddresses::Safeload_Number),
      gainPre(
          DSPAddresses::Ch1_PreGain,
          DSPAddresses::Ch1_PreGain_SlewMode,
          DSPAddresses::Ch2_PreGain,
          DSPAddresses::Ch2_PreGain_SlewMode),
      gainPost(
          DSPAddresses::Ch1_PostGain,
          DSPAddresses::Ch1_PostGain_SlewMode,
          DSPAddresses::Ch2_PostGain,
          DSPAddresses::Ch2_PostGain_SlewMode),
      meter(
          DSPAddresses::Ch1_MeterL,
          DSPAddresses::Ch2_MeterR,
          DSPAddresses::Rta_PreL,
          DSPAddresses::Rta_PreR,
          DSPAddresses::Rta_PostL,
          DSPAddresses::Rta_PostR),
      limiter(
          DSPAddresses::Limiter_Pre,
          DSPAddresses::Limiter_Post),
      compressor(DSPAddresses::Comp_Points)
{
    // DSP-Adressen aus der Tabelle in DSPSignals.h den Filtern zuweisen
    for (uint8_t i = 0; i < NUM_FILTERS; i++)
    {
        filters[i].setDSPAddresses(DSPAddresses::Filters[i]);
    }
}

// Singleton und Objektzugriff Implementierungen
GlobalData *GlobalData::getInstance()
{
    static GlobalData instance; // Es wird nur eine Instanz des Singletons erzeugt --> instance wird nur einmal erstellt und bleibt während der gesamten Programmausführung bestehen
    return &instance;
}

GlobalData::Filter *GlobalData::getFilterPtr(uint8_t index)
{
    if (index >= NUM_FILTERS)
    {
        return nullptr;
    }
    return &filters[index];
}

GlobalData::Meter *GlobalData::getMeterPtr()
{
    return &meter;
}

GlobalData::Mute *GlobalData::getMute1Ptr()
{
    return &mute1;
}

GlobalData::Safeload *GlobalData::getSafeloadPtr()
{
    return &safeload;
}

GlobalData::Gain *GlobalData::getGainPrePtr()
{
    return &gainPre;
}

GlobalData::Gain *GlobalData::getGainPostPtr()
{
    return &gainPost;
}

GlobalData::Limiter *GlobalData::getLimiterPtr()
{
    return &limiter;
}

GlobalData::Compressor *GlobalData::getCompressorPtr()
{
    return &compressor;
}
