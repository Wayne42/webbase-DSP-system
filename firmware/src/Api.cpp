/****************************************************************************
 * Befehle der Weboberfläche ausführen, siehe Api.h
 * Jeder Befehl: Argumente prüfen, Wert merken, in den DSP schreiben, Speichern anmelden.
 * License: GPL-3.0 License
 ****************************************************************************/

#include <initializer_list>
#include "Api.h"
#include "Meter.h"
#include "Settings.h"
#include "Sound.h"
#include "TestSignal.h"

// -------------------------------------
// Hilfsfunktionen
// -------------------------------------
static ApiResult ok(const String &text) { return {200, text}; }
static ApiResult badRequest(const String &text) { return {400, "Fehler: " + text}; }

static bool hasAll(JsonObjectConst args, std::initializer_list<String> keys)
{
    for (const String &key : keys)
        if (args[key].isNull())
            return false;
    return true;
}
static float number(JsonObjectConst args, const String &key) { return args[key].as<float>(); }
static bool isOn(JsonObjectConst args, const String &key) { return args[key].as<int>() == 1; }

// Nummer aus "/filter3" bzw. "/bypassFilter3", 0 = passt nicht
static uint8_t filterNumber(const String &path, const String &prefix)
{
    const long n = path.startsWith(prefix) ? path.substring(prefix.length()).toInt() : 0;
    return n >= 1 && n <= NUM_FILTERS ? n : 0;
}

// -------------------------------------
// Klang
// -------------------------------------
static ApiResult apiMute(JsonObjectConst args) // mute: 0 = stumm, 1 = Ton an
{
    if (!hasAll(args, {"mute"}))
        return badRequest("Argument mute fehlt");
    sound.muted = args["mute"].as<int>() == 0;
    writeMute();
    if (sound.muted)
        testSignalStop(); // stumm heißt auch: kein Testton
    settingsMarkChanged();
    return ok(sound.muted ? "Mute On" : "Mute Off");
}

static ApiResult apiGain(JsonObjectConst args, const char *key, const char *label, float &gainDb, void (*write)())
{
    if (!hasAll(args, {key}))
        return badRequest(String("Argument ") + key + " fehlt");
    gainDb = number(args, key);
    write();
    settingsMarkChanged();
    return ok(String(label) + ": " + String(gainDb) + "dB");
}

static String filterText(const Filter &filter)
{
    return "Frequenz: " + String(filter.freq) + " Gain: " + String(filter.gain) + " Q: " + String(filter.q);
}

static ApiResult apiFilter(JsonObjectConst args, uint8_t number1) // freqN, gainN, qN
{
    const String n = String(number1);
    if (!hasAll(args, {"freq" + n, "gain" + n, "q" + n}))
        return badRequest("Argumente für Filter" + n + " fehlen");
    Filter &filter = sound.filters[number1 - 1];
    filter.freq = number(args, "freq" + n);
    filter.gain = number(args, "gain" + n);
    filter.q = number(args, "q" + n);
    filter.bypass = false; // neue Werte heben den Bypass auf
    writeFilter(number1 - 1);
    settingsMarkChanged();
    return ok(filterText(filter));
}

static ApiResult apiFilterBypass(JsonObjectConst args, uint8_t number1) // bypassN (0/1)
{
    const String n = String(number1);
    if (!hasAll(args, {"bypass" + n}))
        return badRequest("Argument bypass" + n + " fehlt");
    Filter &filter = sound.filters[number1 - 1];
    filter.bypass = isOn(args, "bypass" + n);
    writeFilter(number1 - 1);
    settingsMarkChanged();
    return ok(filter.bypass ? "Filter Bypassed" : filterText(filter));
}

static ApiResult apiLimiter(JsonObjectConst args) // enabled (0/1), threshold (dBFS)
{
    if (!hasAll(args, {"enabled", "threshold"}))
        return badRequest("Argument enabled oder threshold fehlt");
    sound.limiterEnabled = isOn(args, "enabled");
    sound.setLimiterThreshold(number(args, "threshold"));
    writeLimiter();
    settingsMarkChanged();
    return ok(sound.limiterEnabled ? "Limiter an, Grenze: " + String(sound.limiterThresholdDb, 1) + " dBFS" : String("Limiter aus"));
}

// compEnabled, expEnabled (0/1) und pro Band N = 1...4: expN, thrN (dBFS), ratioN (x:1)
static ApiResult apiCompressor(JsonObjectConst args)
{
    if (!hasAll(args, {"compEnabled", "expEnabled"}))
        return badRequest("Argument compEnabled oder expEnabled fehlt");
    for (uint8_t b = 1; b <= NUM_COMP_BANDS; b++)
    {
        const String n = String(b);
        if (!hasAll(args, {"exp" + n, "thr" + n, "ratio" + n}))
            return badRequest("Werte für Band " + n + " fehlen");
    }

    sound.compEnabled = isOn(args, "compEnabled");
    sound.expEnabled = isOn(args, "expEnabled");
    for (uint8_t b = 1; b <= NUM_COMP_BANDS; b++)
    {
        const String n = String(b);
        CompressorBand band;
        band.expThreshold = number(args, "exp" + n);
        band.threshold = number(args, "thr" + n);
        band.ratio = number(args, "ratio" + n);
        sound.setCompBand(b - 1, band);
    }
    writeCompressor();
    settingsMarkChanged();
    return ok(String("Kompressor ") + (sound.compEnabled ? "an" : "aus") + ", Expander " + (sound.expEnabled ? "an" : "aus"));
}

// eq, comp, exp, limiter und optional pre (0/1): vorübergehend umgehen. Wird NICHT gespeichert.
static ApiResult apiDiagBypass(JsonObjectConst args)
{
    if (!hasAll(args, {"eq", "comp", "exp", "limiter"}))
        return badRequest("Argumente eq, comp, exp, limiter fehlen");

    const DiagBypass old = diagBypass;
    diagBypass.pre = isOn(args, "pre");
    diagBypass.eq = isOn(args, "eq");
    diagBypass.comp = isOn(args, "comp");
    diagBypass.exp = isOn(args, "exp");
    diagBypass.limiter = isOn(args, "limiter");

    // Nur schreiben, was sich geändert hat
    if (diagBypass.pre != old.pre)
        writePreGain();
    if (diagBypass.comp != old.comp || diagBypass.exp != old.exp)
        writeCompressor();
    if (diagBypass.eq != old.eq)
        for (uint8_t i = 0; i < NUM_FILTERS; i++)
            writeFilter(i);
    if (diagBypass.limiter != old.limiter)
        writeLimiter();

    String bypassed;
    if (diagBypass.pre) bypassed += ", PreGain";
    if (diagBypass.eq) bypassed += ", EQ";
    if (diagBypass.comp) bypassed += ", Kompressor";
    if (diagBypass.exp) bypassed += ", Expander";
    if (diagBypass.limiter) bypassed += ", Limiter";
    return ok(bypassed.isEmpty() ? String("Alles aktiv") : "Umgangen: " + bypassed.substring(2));
}

// -------------------------------------
// Einstellungen und Testton
// -------------------------------------

// Gespeicherter Stand + Diagnose-Bypass + Bandfrequenzen der Diagnose als JSON
static ApiResult apiSettings()
{
    JsonDocument doc;
    settingsToJson(doc);

    doc["diagBypass"]["pre"] = diagBypass.pre;
    doc["diagBypass"]["eq"] = diagBypass.eq;
    doc["diagBypass"]["comp"] = diagBypass.comp;
    doc["diagBypass"]["exp"] = diagBypass.exp;
    doc["diagBypass"]["limiter"] = diagBypass.limiter;

    // Direkt aus dem DSP gelesen (zeigt auch, ob das Lesen per SPI klappt)
    float freqs[4][NUM_RTA_BANDS];
    meterReadFrequencies(freqs);
    const char *const names[4] = {"preL", "preR", "postL", "postR"};
    for (uint8_t block = 0; block < 4; block++)
        for (const float freq : freqs[block])
            doc["rtaFreqs"][names[block]].add(roundf(freq));

    String json;
    serializeJson(doc, json);
    return {200, json, true};
}

// Testton aus dem DSP. Wird NICHT gespeichert und endet spätestens nach duration.
//   type = "off"
//   type = "reset": Debug, alle Testkanäle stumm und Testfilter neutral, mit Kontrolle im DSP
//   type = "silence": Musik stumm, kein Ton; duration (ms)
//   type = "sine" | "noise" | "band": level (dBFS), channel = "L" | "R" | "LR", duration (ms),
//          freq (Hz, nicht bei noise), hold = 1: Musik danach stumm lassen (nächster Ton folgt)
static ApiResult apiTestSignal(JsonObjectConst args)
{
    const String type = args["type"] | "";
    if (type == "off")
    {
        testSignalStop();
        return ok("Testton aus");
    }
    if (type == "reset")
    {
        const char *wrong = testSignalResetAndCheck();
        if (wrong != nullptr)
            return {500, String("Fehler: ") + wrong + " hat im DSP nicht den erwarteten Wert. Passen Firmware und DSP-Programm zusammen?"};
        return ok("Testkanäle L und R stumm, Testtöne aus, Testfilter neutral (im DSP nachgelesen)");
    }

    TestSignal signal;
    const long duration = args["duration"].as<long>();
    if (duration < TEST_DURATION_MIN_MS || duration > TEST_DURATION_MAX_MS)
        return badRequest("duration muss zwischen " + String(TEST_DURATION_MIN_MS) + " und " + String(TEST_DURATION_MAX_MS) + " ms liegen");
    signal.durationMs = duration;

    if (type == "silence")
    {
        testSignalSilence(signal.durationMs);
        return ok("Stille");
    }

    if (type == "sine")
        signal.type = TestSignalType::Sine;
    else if (type == "noise")
        signal.type = TestSignalType::Noise;
    else if (type == "band")
        signal.type = TestSignalType::Band;
    else
        return badRequest("type muss off, reset, silence, sine, noise oder band sein");

    if (!hasAll(args, {"level", "channel"}))
        return badRequest("Argument level oder channel fehlt");

    // Zu laute Werte ablehnen statt begrenzen: ungültiger Text ergibt 0 und wäre sonst der lauteste Ton
    signal.levelDb = number(args, "level");
    const float maxDb = testSignalMaxDb(signal.type);
    if (!(signal.levelDb >= TEST_LEVEL_MIN_DB && signal.levelDb <= maxDb))
        return badRequest("level muss zwischen " + String(TEST_LEVEL_MIN_DB, 0) + " und " + String(maxDb, 0) + " dBFS liegen");

    const String channel = args["channel"] | "";
    if (channel != "L" && channel != "R" && channel != "LR")
        return badRequest("channel muss L, R oder LR sein");
    signal.left = channel != "R";
    signal.right = channel != "L";
    signal.hold = isOn(args, "hold");

    if (signal.type != TestSignalType::Noise)
    {
        signal.freqHz = number(args, "freq");
        if (!(signal.freqHz >= TEST_FREQ_MIN_HZ && signal.freqHz <= TEST_FREQ_MAX_HZ))
            return badRequest("freq muss zwischen " + String(TEST_FREQ_MIN_HZ, 0) + " und " + String(TEST_FREQ_MAX_HZ, 0) + " Hz liegen");
    }

    testSignalStart(signal);
    return ok(type + " " + (signal.type == TestSignalType::Noise ? String("") : String(signal.freqHz, 0) + " Hz, ") +
              String(signal.levelDb, 1) + " dBFS, " + channel);
}

// -------------------------------------
// Verteiler
// -------------------------------------
ApiResult apiHandle(const String &path, JsonObjectConst args)
{
    if (path == "/settings")
        return apiSettings();
    if (path == "/mute")
        return apiMute(args);
    if (path == "/preGain")
        return apiGain(args, "preGain", "Pre Gain", sound.preGainDb, writePreGain);
    if (path == "/postGain")
        return apiGain(args, "postGain", "Post Gain", sound.postGainDb, writePostGain);
    if (path == "/limiter")
        return apiLimiter(args);
    if (path == "/compressor")
        return apiCompressor(args);
    if (path == "/diagBypass")
        return apiDiagBypass(args);
    if (path == "/testSignal")
        return apiTestSignal(args);
    if (path == "/applyAll")
    {
        settingsApplyAllToDsp();
        return ok("Alle Einstellungen an den DSP übertragen");
    }
    if (path == "/reset")
    {
        settingsReset();
        return ok("Alles zurückgesetzt");
    }
    // Der ESP32 bewahrt diese Daten nur auf, die Bedeutung kennt allein die Weboberfläche (web/js/logic/calibration.js)
    if (path == "/calibration")
    {
        settingsStoreWebData("calibration", args);
        return ok("Kalibrierung gespeichert");
    }
    if (path == "/hearing")
    {
        settingsStoreWebData("hearing", args["thresholds"]);
        return ok("Hörschwellen gespeichert");
    }

    if (const uint8_t n = filterNumber(path, "/bypassFilter"))
        return apiFilterBypass(args, n);
    if (const uint8_t n = filterNumber(path, "/filter"))
        return apiFilter(args, n);
    return {404, "Unbekannter Befehl: " + path};
}
