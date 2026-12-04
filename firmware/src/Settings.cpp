/****************************************************************************
 * Einstellungen speichern und laden, siehe Settings.h
 * License: GPL-3.0 License
 *
 * Gespeichert wird ein JSON-Text im NVS (Preferences). Das NVS liegt in einer eigenen
 * Flash-Partition und bleibt daher auch beim Flashen neuer Firmware erhalten.
 * Dasselbe JSON liefert der Befehl /settings an die Weboberfläche.
 ****************************************************************************/

#include <Arduino.h>
#include <Preferences.h>
#include "Settings.h"
#include "Sound.h"
#include "TestSignal.h"

static const char *PREFS_NAMESPACE = "dsp";
static const char *PREFS_KEY = "settings";

static const uint32_t SAVE_DELAY_MS = 2000;       // erst speichern, wenn 2 s lang nichts mehr geändert wurde
static const uint32_t BOOT_APPLY_DELAY_MS = 1000; // nach dem Start warten, bis der DSP aus dem EEPROM gebootet hat

static bool saveRequested = false;
static uint32_t lastChangeMs = 0;

static const char *const WEB_DATA_KEYS[] = {"calibration", "hearing"};
static JsonDocument webData;

// -------------------------------------
// Einstellungen <-> JSON
// -------------------------------------
void settingsToJson(JsonDocument &doc)
{
    doc["version"] = 1;
    doc["preGain"] = sound.preGainDb;
    doc["postGain"] = sound.postGainDb;
    doc["mute"] = sound.muted ? 0 : 1; // 1 = Ton an, 0 = stumm

    for (const Filter &filter : sound.filters)
    {
        JsonObject f = doc["filters"].add<JsonObject>();
        f["configured"] = filter.isConfigured();
        f["freq"] = filter.freq;
        f["gain"] = filter.gain;
        f["q"] = filter.q;
        f["bypass"] = filter.bypass ? 1 : 0;
    }

    doc["limiter"]["enabled"] = sound.limiterEnabled;
    doc["limiter"]["threshold"] = sound.limiterThresholdDb;

    doc["compressor"]["compEnabled"] = sound.compEnabled;
    doc["compressor"]["expEnabled"] = sound.expEnabled;
    for (const CompressorBand &band : sound.compBands)
    {
        JsonObject b = doc["compressor"]["bands"].add<JsonObject>();
        b["expThreshold"] = band.expThreshold;
        b["threshold"] = band.threshold;
        b["ratio"] = band.ratio;
    }

    for (const char *key : WEB_DATA_KEYS)
        if (!webData[key].isNull())
            doc[key] = webData[key];
}

// Fehlende Felder behalten ihren Startwert
static void settingsFromJson(const JsonDocument &doc)
{
    sound.preGainDb = doc["preGain"] | sound.preGainDb;
    sound.postGainDb = doc["postGain"] | sound.postGainDb;
    sound.muted = (doc["mute"] | 1) == 0;

    for (uint8_t i = 0; i < NUM_FILTERS; i++)
    {
        JsonVariantConst f = doc["filters"][i];
        sound.filters[i].freq = f["freq"] | 0.0f;
        sound.filters[i].gain = f["gain"] | 0.0f;
        sound.filters[i].q = f["q"] | 0.0f;
        sound.filters[i].bypass = (f["bypass"] | 0) == 1;
    }

    sound.limiterEnabled = doc["limiter"]["enabled"] | true;
    sound.setLimiterThreshold(doc["limiter"]["threshold"] | sound.limiterThresholdDb);

    sound.compEnabled = doc["compressor"]["compEnabled"] | true;
    sound.expEnabled = doc["compressor"]["expEnabled"] | true;
    for (uint8_t i = 0; i < NUM_COMP_BANDS; i++)
    {
        JsonVariantConst b = doc["compressor"]["bands"][i];
        CompressorBand band;
        band.expThreshold = b["expThreshold"] | band.expThreshold;
        band.threshold = b["threshold"] | band.threshold;
        band.ratio = b["ratio"] | band.ratio;
        sound.setCompBand(i, band);
    }

    for (const char *key : WEB_DATA_KEYS)
        webData[key] = doc[key];
}

void settingsStoreWebData(const char *key, JsonVariantConst value)
{
    JsonDocument updated; // neu aufbauen, damit der Speicher des alten Werts frei wird
    for (const char *other : WEB_DATA_KEYS)
        updated[other] = strcmp(other, key) == 0 ? value : webData[other].as<JsonVariantConst>();
    webData = updated;
    settingsMarkChanged();
}

// -------------------------------------
// Speichern und Laden
// -------------------------------------
void settingsLoad()
{
    Preferences prefs;
    String json;
    if (prefs.begin(PREFS_NAMESPACE, true)) // nur lesen
    {
        json = prefs.getString(PREFS_KEY, "");
        prefs.end();
    }

    JsonDocument doc;
    if (json.isEmpty() || deserializeJson(doc, json))
    {
        Serial.println("[Settings] Keine gültigen Einstellungen gespeichert -> Startwerte");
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
    const bool saved = prefs.begin(PREFS_NAMESPACE, false) && prefs.putString(PREFS_KEY, json) > 0;
    prefs.end();
    Serial.println((saved ? "[Settings] Gespeichert (" : "[Settings] FEHLER beim Speichern (") + String(json.length()) + " Bytes)");
}

void settingsMarkChanged()
{
    saveRequested = true;
    lastChangeMs = millis();
}

void settingsLoop()
{
    static bool bootApplyDone = false;
    if (!bootApplyDone && millis() > BOOT_APPLY_DELAY_MS)
    {
        bootApplyDone = true;
        settingsApplyAllToDsp();
    }

    // Nicht jede Änderung sofort speichern: Der Flash-Speicher verträgt nur begrenzt viele Schreibvorgänge
    if (saveRequested && millis() - lastChangeMs > SAVE_DELAY_MS)
    {
        saveRequested = false;
        settingsSave();
    }
}

// -------------------------------------
// Alles senden / zurücksetzen
// -------------------------------------
static void applyToDsp(bool withUnconfiguredFilters)
{
    testSignalReset(); // definierter Anfang: kein Testton, Musik an (sofern nicht stumm)
    writePreGain();
    writePostGain();
    writeLimiter();
    writeCompressor();
    for (uint8_t i = 0; i < NUM_FILTERS; i++)
        if (withUnconfiguredFilters || sound.filters[i].isConfigured())
            writeFilter(i);
}

// Nie eingestellte Filter behalten den Startwert aus dem DSP-Programm
void settingsApplyAllToDsp() { applyToDsp(false); }

void settingsReset()
{
    sound = Sound(); // Startwerte, der Limiter ist darin zum Schutz an
    sound.compEnabled = false;
    sound.expEnabled = false;
    for (Filter &filter : sound.filters)
        filter.bypass = true;
    diagBypass = DiagBypass();
    applyToDsp(true);
    settingsMarkChanged();
}
