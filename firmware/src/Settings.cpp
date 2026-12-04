/****************************************************************************
 * Filename:    Settings.cpp
 * Description: Einstellungen dauerhaft auf dem ESP32 speichern und beim Start an den DSP senden
 * License:     GPL-3.0 License
 *
 * Gespeichert wird ein JSON-Text im NVS (Preferences). Das NVS liegt in einer eigenen
 * Flash-Partition und bleibt daher auch beim Flashen neuer Firmware erhalten.
 * Dasselbe JSON liefert der Befehl /settings an die Weboberfläche.
 ****************************************************************************/

#include <Preferences.h>
#include "IO.h"
#include "DSPSignals.h"
#include "TestSignal.h"

static const char *PREFS_NAMESPACE = "dsp";
static const char *PREFS_KEY = "settings";
static const uint16_t SETTINGS_VERSION = 1;

static const uint32_t SAVE_DELAY_MS = 2000;       // erst speichern, wenn 2 s lang nichts mehr geändert wurde
static const uint32_t BOOT_APPLY_DELAY_MS = 1000; // nach dem Start warten, bis der DSP aus dem EEPROM gebootet hat

static bool saveRequested = false;
static uint32_t lastChangeMs = 0;
static bool bootApplyDone = false;

// Zahlenreihe <-> JSON, für dB reicht eine Nachkommastelle
static void addNumbers(JsonArray array, const float *values, size_t count, uint8_t digits = 1)
{
    for (size_t i = 0; i < count; i++)
        array.add(serialized(String(values[i], (unsigned int)digits)));
}
static bool readNumbers(JsonArrayConst array, float *values, size_t count)
{
    if (array.size() != count)
        return false;
    for (size_t i = 0; i < count; i++)
        values[i] = array[i].as<float>();
    return true;
}

// -------------------------------------
// GlobalData -> JSON
// -------------------------------------
void settingsToJson(JsonDocument &doc)
{
    doc["version"] = SETTINGS_VERSION;

    doc["preGain"] = globalData->getGainPrePtr()->getGaindB();
    doc["postGain"] = globalData->getGainPostPtr()->getGaindB();
    doc["mute"] = globalData->getMute1Ptr()->getMute(); // 1 = Ton an, 0 = stumm

    JsonArray filters = doc["filters"].to<JsonArray>();
    for (uint8_t i = 0; i < NUM_FILTERS; i++)
    {
        const GlobalData::Filter *filter = globalData->getFilterPtr(i);
        JsonObject f = filters.add<JsonObject>();
        f["configured"] = filter->isConfigured();
        f["freq"] = filter->getFreq();
        f["gain"] = filter->getGain();
        f["q"] = filter->getQ();
        f["bypass"] = filter->getBypass();
    }

    const GlobalData::Limiter *limiter = globalData->getLimiterPtr();
    JsonObject lim = doc["limiter"].to<JsonObject>();
    lim["enabled"] = limiter->getEnabled();
    lim["threshold"] = limiter->getThresholdDb();

    const GlobalData::Compressor *comp = globalData->getCompressorPtr();
    JsonObject c = doc["compressor"].to<JsonObject>();
    c["compEnabled"] = comp->getCompEnabled();
    c["expEnabled"] = comp->getExpEnabled();
    JsonArray bands = c["bands"].to<JsonArray>();
    for (uint8_t b = 0; b < GlobalData::Compressor::NUM_BANDS; b++)
    {
        const GlobalData::Compressor::Band &band = comp->getBand(b);
        JsonObject o = bands.add<JsonObject>();
        o["expThreshold"] = band.expThreshold;
        o["threshold"] = band.threshold;
        o["ratio"] = band.ratio;
    }

    const GlobalData::RtaScale &rta = globalData->getMeterPtr()->getRtaScale();
    JsonObject rtaScale = doc["rtaScale"].to<JsonObject>();
    rtaScale["valid"] = rta.valid;
    rtaScale["source"] = rta.source;
    rtaScale["log"] = rta.logarithmic;
    rtaScale["scale"] = rta.scale;
    rtaScale["offset"] = rta.offsetDb;

    const GlobalData::Calibration &cal = globalData->getCalibration();
    JsonObject calibration = doc["calibration"].to<JsonObject>();
    calibration["valid"] = cal.valid;
    calibration["offset"] = cal.offsetDb; // dB SPL = Ausgangspegel dBFS + offset
    if (cal.valid && cal.hasTable)
    {
        calibration["level"] = serialized(String(cal.levelDb, 1));
        calibration["mic"] = serialized(String(cal.micDb, 1));
        calibration["micOffset"] = serialized(String(cal.micOffsetDb, 1));
        addNumbers(calibration["bandLevels"].to<JsonArray>(), cal.bandLevelsDb, NUM_RTA_BANDS);
        addNumbers(calibration["bandMics"].to<JsonArray>(), cal.bandMicsDb, NUM_RTA_BANDS);
        if (cal.hasRaws)
            addNumbers(calibration["bandRaws"].to<JsonArray>(), cal.bandRaws, NUM_RTA_BANDS, 8);
    }

    if (globalData->getHearing().valid)
    {
        addNumbers(doc["hearing"].to<JsonArray>(), globalData->getHearing().thresholdsSpl, NUM_RTA_BANDS);
    }
}

// -------------------------------------
// JSON -> GlobalData (fehlende Felder behalten ihren Startwert)
// -------------------------------------
static void settingsFromJson(const JsonDocument &doc)
{
    if (doc["preGain"].is<float>())
        globalData->getGainPrePtr()->setGaindB(doc["preGain"].as<float>());
    if (doc["postGain"].is<float>())
        globalData->getGainPostPtr()->setGaindB(doc["postGain"].as<float>());
    if (doc["mute"].is<int>())
        globalData->getMute1Ptr()->setMute(doc["mute"].as<int>() == 0 ? 0 : 1);

    JsonArrayConst filters = doc["filters"].as<JsonArrayConst>();
    for (uint8_t i = 0; i < NUM_FILTERS && i < filters.size(); i++)
    {
        JsonObjectConst f = filters[i];
        GlobalData::Filter *filter = globalData->getFilterPtr(i);
        filter->setFreq(f["freq"] | 0.0f);
        filter->setGain(f["gain"] | 0.0f);
        filter->setQ(f["q"] | 0.0f);
        filter->setBypass((f["bypass"] | 0) == 1 ? 1 : 0);
    }

    JsonObjectConst lim = doc["limiter"];
    if (!lim.isNull())
    {
        GlobalData::Limiter *limiter = globalData->getLimiterPtr();
        limiter->setEnabled(lim["enabled"] | true);
        const float defaultThreshold = GlobalData::Limiter::MAIN_THRESHOLD_DB; // Kopie: static constexpr nicht per Referenz übergeben
        limiter->setThresholdDb(lim["threshold"] | defaultThreshold);
    }

    JsonObjectConst c = doc["compressor"];
    if (!c.isNull())
    {
        GlobalData::Compressor *comp = globalData->getCompressorPtr();
        comp->setCompEnabled(c["compEnabled"] | true);
        comp->setExpEnabled(c["expEnabled"] | true);
        JsonArrayConst bands = c["bands"].as<JsonArrayConst>();
        for (uint8_t b = 0; b < GlobalData::Compressor::NUM_BANDS && b < bands.size(); b++)
        {
            const GlobalData::Compressor::Band &current = comp->getBand(b);
            comp->setBand(b,
                          bands[b]["expThreshold"] | current.expThreshold,
                          bands[b]["threshold"] | current.threshold,
                          bands[b]["ratio"] | current.ratio);
        }
    }

    JsonObjectConst rtaScale = doc["rtaScale"];
    if (rtaScale["valid"] | false)
    {
        GlobalData::RtaScale rta;
        rta.valid = true;
        rta.source = min<int>(rtaScale["source"] | 0, 2);
        rta.logarithmic = rtaScale["log"] | true;
        rta.scale = rtaScale["scale"] | 96.0f;
        rta.offsetDb = rtaScale["offset"] | 0.0f;
        globalData->getMeterPtr()->setRtaScale(rta);
    }

    JsonObjectConst calibration = doc["calibration"];
    if (!calibration.isNull())
    {
        GlobalData::Calibration cal;
        cal.valid = calibration["valid"] | false;
        cal.offsetDb = calibration["offset"] | 0.0f;
        cal.levelDb = calibration["level"] | 0.0f;
        cal.micDb = calibration["mic"] | 0.0f;
        cal.micOffsetDb = calibration["micOffset"] | 0.0f;
        cal.hasTable = readNumbers(calibration["bandLevels"], cal.bandLevelsDb, NUM_RTA_BANDS) &&
                       readNumbers(calibration["bandMics"], cal.bandMicsDb, NUM_RTA_BANDS);
        cal.hasRaws = readNumbers(calibration["bandRaws"], cal.bandRaws, NUM_RTA_BANDS);
        globalData->setCalibration(cal);
    }

    GlobalData::Hearing hearing;
    hearing.valid = readNumbers(doc["hearing"], hearing.thresholdsSpl, NUM_RTA_BANDS);
    globalData->setHearing(hearing);
}

void settingsLoad()
{
    Preferences prefs;
    if (!prefs.begin(PREFS_NAMESPACE, true)) // nur lesen
    {
        Serial.println("[Settings] Noch keine gespeicherten Einstellungen -> Startwerte");
        return;
    }
    String json = prefs.getString(PREFS_KEY, "");
    prefs.end();

    if (json.isEmpty())
    {
        Serial.println("[Settings] Noch keine gespeicherten Einstellungen -> Startwerte");
        return;
    }

    JsonDocument doc;
    DeserializationError error = deserializeJson(doc, json);
    if (error)
    {
        Serial.println("[Settings] Gespeicherte Einstellungen ungültig (" + String(error.c_str()) + ") -> Startwerte");
        return;
    }
    settingsFromJson(doc);
    Serial.println("[Settings] Einstellungen geladen (" + String(json.length()) + " Bytes)");
}

static void settingsSave()
{
    JsonDocument doc;
    settingsToJson(doc);
    String json;
    serializeJson(doc, json);

    Preferences prefs;
    if (!prefs.begin(PREFS_NAMESPACE, false))
    {
        Serial.println("[Settings] Fehler: NVS konnte nicht geöffnet werden");
        return;
    }
    const size_t written = prefs.putString(PREFS_KEY, json);
    prefs.end();

    if (written == 0)
    {
        Serial.println("[Settings] Fehler beim Speichern");
        return;
    }
    Serial.println("[Settings] Gespeichert (" + String(json.length()) + " Bytes)");
}

void settingsMarkChanged()
{
    saveRequested = true;
    lastChangeMs = millis();
}

// Setzt die Änderungs-Flags aller Komponenten -> applyChangesToDsp() schreibt sie in den DSP
void settingsApplyAllToDsp()
{
    testSignalReset(); // definierter Anfang: kein Testton, Musik an (sofern nicht stumm)
    globalData->getGainPrePtr()->setHasChanged(true);
    globalData->getGainPostPtr()->setHasChanged(true);
    globalData->getMute1Ptr()->setHasChanged(true);
    globalData->getLimiterPtr()->setHasChanged(true);
    globalData->getCompressorPtr()->setHasChanged(true);

    for (uint8_t i = 0; i < NUM_FILTERS; i++)
    {
        GlobalData::Filter *filter = globalData->getFilterPtr(i);
        if (!filter->isConfigured())
        {
            continue; // nie eingestellt -> DSP-Startwert behalten
        }
        // Koeffizienten immer berechnen, damit ein späteres Aufheben des Bypass die richtigen Werte schreibt
        calculateFilterCoefficients(*filter);
        if (filter->getBypass() == 1)
        {
            filter->setHasChangedBypassed(true); // schreibt neutrale Koeffizienten
        }
        else
        {
            filter->setHasChanged(true);
        }
    }
    Serial.println("[Settings] Alle Einstellungen werden an den DSP übertragen");
}

void settingsReset()
{
    globalData->getGainPrePtr()->setGaindB(0.0f);
    globalData->getGainPrePtr()->setDiagBypass(false);
    globalData->getGainPostPtr()->setGaindB(0.0f);
    globalData->getMute1Ptr()->setMute(1); // Ton an

    globalData->setEqDiagBypass(false);
    for (uint8_t i = 0; i < NUM_FILTERS; i++)
    {
        GlobalData::Filter *filter = globalData->getFilterPtr(i);
        filter->setFreq(0.0f); // 0 = nicht eingestellt
        filter->setGain(0.0f);
        filter->setQ(0.0f);
        filter->setB0(1.0);
        filter->setB1(0.0);
        filter->setB2(0.0);
        filter->setA1(0.0);
        filter->setA2(0.0);
        filter->setBypass(1);
        filter->setHasChanged(false);
        filter->setHasChangedBypassed(true); // schreibt neutrale Koeffizienten
    }

    GlobalData::Compressor *comp = globalData->getCompressorPtr();
    comp->setCompEnabled(false);
    comp->setExpEnabled(false);
    comp->setDiagBypassComp(false);
    comp->setDiagBypassExp(false);
    for (uint8_t b = 0; b < GlobalData::Compressor::NUM_BANDS; b++)
    {
        comp->setBand(b, -60.0f, -40.0f, 2.0f); // Startwerte, wirken erst nach dem Einschalten
    }

    GlobalData::Limiter *limiter = globalData->getLimiterPtr(); // bleibt an: Schutz
    const float defaultThreshold = GlobalData::Limiter::MAIN_THRESHOLD_DB;
    limiter->setEnabled(true);
    limiter->setDiagBypass(false);
    limiter->setThresholdDb(defaultThreshold);

    settingsApplyAllToDsp();
    settingsMarkChanged();
}

void settingsLoop()
{
    if (!bootApplyDone && millis() > BOOT_APPLY_DELAY_MS)
    {
        bootApplyDone = true;
        settingsApplyAllToDsp();
    }

    if (saveRequested && millis() - lastChangeMs > SAVE_DELAY_MS)
    {
        saveRequested = false;
        settingsSave();
    }
}
