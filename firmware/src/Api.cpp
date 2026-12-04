/****************************************************************************
 * Filename:    Api.cpp
 * Description: Befehle der Weboberfläche (Mute, Filter, Gains, Limiter, Kompressor,
 *              Einstellungen, Diagnose-Bypass). Sie kommen per Bluetooth an.
 *              Die Befehle setzen nur Werte und Änderungs-Flags; geschrieben wird der
 *              DSP in applyChangesToDsp() aus loop().
 * License:     GPL-3.0 License
 ****************************************************************************/

#include "Api.h"
#include "IO.h"
#include "DSPSignals.h"
#include "TestSignal.h"

// -------------------------------------
// Argumente (JSON-Objekt aus dem Bluetooth-Befehl)
// -------------------------------------
bool ApiArgs::has(const String &key) const
{
    return !obj[key].isNull();
}

String ApiArgs::get(const String &key) const
{
    JsonVariantConst value = obj[key];
    if (value.isNull())
        return "";
    if (value.is<bool>())
        return value.as<bool>() ? "1" : "0";
    if (value.is<const char *>())
        return value.as<const char *>();
    String text; // Zahl -> Text
    serializeJson(value, text);
    return text;
}

// -------------------------------------
// Hilfsfunktionen
// -------------------------------------
static ApiResult ok(const String &text) { return {200, text, false}; }
static ApiResult badRequest(const String &text) { return {400, "Fehler: " + text, false}; }

static String filterValuesText(const GlobalData::Filter &filter)
{
    return "Frequenz: " + String(filter.getFreq()) + " Gain: " + String(filter.getGain()) + " Q: " + String(filter.getQ());
}

// Nummer aus "/filter3" bzw. "/bypassFilter3" -> Index 2, sonst -1
static int filterIndexFromPath(const String &path, const String &prefix)
{
    if (!path.startsWith(prefix))
        return -1;
    const int number = path.substring(prefix.length()).toInt();
    return (number >= 1 && number <= NUM_FILTERS) ? number - 1 : -1;
}

// -------------------------------------
// Einzelne Befehle
// -------------------------------------
static ApiResult apiMute(const ApiArgs &args)
{
    if (!args.has("mute"))
        return badRequest("Argument mute fehlt");
    auto *mute = globalData->getMute1Ptr();
    mute->setMute(args.get("mute").toInt() == 0 ? 0 : 1); // 0 = stumm, 1 = Ton an
    mute->setHasChanged(true);
    if (mute->getMute() == 0)
        testSignalStop(); // stumm heißt auch: kein Testton
    settingsMarkChanged();
    return ok(mute->getMute() == 0 ? "Mute On" : "Mute Off");
}

static ApiResult apiFilter(uint8_t index, const ApiArgs &args)
{
    const String n = String(index + 1);
    if (!(args.has("freq" + n) && args.has("gain" + n) && args.has("q" + n)))
        return badRequest("Argumente für Filter" + n + " fehlen");

    auto *filter = globalData->getFilterPtr(index);
    filter->setFreq(args.get("freq" + n).toFloat());
    filter->setGain(args.get("gain" + n).toFloat());
    filter->setQ(args.get("q" + n).toFloat());
    filter->setBypass(0);        // neue Werte heben den Bypass auf (wie in der Weboberfläche)
    filter->setHasChanged(true);
    settingsMarkChanged();

    if (!filter->hasDSPAddresses())
        return ok(filterValuesText(*filter) + " (Filter" + n + " hat noch keine DSP-Adressen)");
    return ok(filterValuesText(*filter));
}

static ApiResult apiFilterBypass(uint8_t index, const ApiArgs &args)
{
    const String n = String(index + 1);
    if (!args.has("bypass" + n))
        return badRequest("Argument bypass" + n + " fehlt");

    auto *filter = globalData->getFilterPtr(index);
    filter->setBypass(args.get("bypass" + n).toInt() == 1 ? 1 : 0);
    filter->setHasChangedBypassed(true);
    settingsMarkChanged();
    return ok(filter->getBypass() == 1 ? "Filter Bypassed" : filterValuesText(*filter));
}

static ApiResult apiGain(GlobalData::Gain *gain, const char *key, const char *label, const ApiArgs &args)
{
    if (!args.has(key))
        return badRequest(String("Argument ") + key + " fehlt");
    gain->setGaindB(args.get(key).toFloat());
    gain->setHasChanged(true);
    settingsMarkChanged();
    return ok(String(label) + ": " + String(gain->getGaindB()) + "dB");
}

static ApiResult apiLimiter(const ApiArgs &args)
{
    if (!(args.has("enabled") && args.has("threshold")))
        return badRequest("Argument enabled oder threshold fehlt");

    auto *limiter = globalData->getLimiterPtr();
    limiter->setEnabled(args.get("enabled").toInt() == 1);
    limiter->setThresholdDb(args.get("threshold").toFloat()); // wird auf -24 ... -3 dBFS begrenzt
    limiter->setHasChanged(true);
    settingsMarkChanged();

    if (limiter->getEnabled())
        return ok("Limiter an, Grenze: " + String(limiter->getThresholdDb(), 1) + " dBFS");
    return ok("Limiter aus");
}

// compEnabled, expEnabled (0/1) und pro Band N = 1...4: expN, thrN (dBFS), ratioN (x:1)
static ApiResult apiCompressor(const ApiArgs &args)
{
    for (uint8_t b = 0; b < GlobalData::Compressor::NUM_BANDS; b++)
    {
        const String n = String(b + 1);
        if (!(args.has("exp" + n) && args.has("thr" + n) && args.has("ratio" + n)))
            return badRequest("Werte für Band " + n + " fehlen");
    }
    if (!(args.has("compEnabled") && args.has("expEnabled")))
        return badRequest("Argument compEnabled oder expEnabled fehlt");

    auto *comp = globalData->getCompressorPtr();
    comp->setCompEnabled(args.get("compEnabled").toInt() == 1);
    comp->setExpEnabled(args.get("expEnabled").toInt() == 1);
    for (uint8_t b = 0; b < GlobalData::Compressor::NUM_BANDS; b++)
    {
        const String n = String(b + 1);
        comp->setBand(b, args.get("exp" + n).toFloat(), args.get("thr" + n).toFloat(),
                      args.get("ratio" + n).toFloat()); // Werte werden begrenzt
    }
    comp->setHasChanged(true);
    settingsMarkChanged();

    return ok(String("Kompressor ") + (comp->getCompEnabled() ? "an" : "aus") +
              ", Expander " + (comp->getExpEnabled() ? "an" : "aus"));
}

// Gespeicherter Stand + Diagnose-Bypass + Bandfrequenzen der Diagnose als JSON
static ApiResult apiGetSettings()
{
    JsonDocument doc;
    settingsToJson(doc);

    // Diagnose-Bypass mitschicken (gehört nicht zu den gespeicherten Einstellungen)
    JsonObject diag = doc["diagBypass"].to<JsonObject>();
    diag["pre"] = globalData->getGainPrePtr()->getDiagBypass();
    diag["eq"] = globalData->getEqDiagBypass();
    diag["comp"] = globalData->getCompressorPtr()->getDiagBypassComp();
    diag["exp"] = globalData->getCompressorPtr()->getDiagBypassExp();
    diag["limiter"] = globalData->getLimiterPtr()->getDiagBypass();

    // Mittenfrequenzen der Diagnose-Bänder, direkt aus dem DSP gelesen (zeigt auch, ob das Lesen per SPI klappt)
    float freqs[4][NUM_RTA_BANDS];
    globalData->getMeterPtr()->readRtaFrequencies(freqs);
    const char *blockNames[4] = {"preL", "preR", "postL", "postR"};
    JsonObject rtaFreqs = doc["rtaFreqs"].to<JsonObject>();
    for (uint8_t block = 0; block < 4; block++)
    {
        JsonArray arr = rtaFreqs[blockNames[block]].to<JsonArray>();
        for (uint8_t band = 0; band < NUM_RTA_BANDS; band++)
        {
            arr.add(roundf(freqs[block][band]));
        }
    }

    ApiResult result;
    serializeJson(doc, result.body);
    result.isJson = true;
    return result;
}

// "-30.1,-28.5,..." -> genau count Zahlen im erlaubten Bereich
static bool parseNumbers(const String &text, float *values, size_t count, float min, float max)
{
    const char *p = text.c_str();
    for (size_t i = 0; i < count; i++)
    {
        char *end = nullptr;
        values[i] = strtof(p, &end);
        if (end == p || !(values[i] >= min && values[i] <= max))
            return false;
        if (*end != (i + 1 < count ? ',' : '\0'))
            return false;
        p = end + 1;
    }
    return true;
}

// valid (0/1), offset (dB): Kalibrierung aus der Mikrofon-Messung speichern bzw. löschen (valid = 0).
// dB SPL am Hörplatz = Ausgangspegel in dBFS + offset
// Optional die Messtabelle: level, mic, micOffset und je Band bandLevels, bandMics, bandRaws (Zahlen mit Komma getrennt)
static ApiResult apiCalibration(const ApiArgs &args)
{
    if (!args.has("valid"))
        return badRequest("Argument valid fehlt");
    GlobalData::Calibration cal;
    cal.valid = args.get("valid").toInt() == 1;
    if (cal.valid)
    {
        if (!args.has("offset"))
            return badRequest("Argument offset fehlt");
        cal.offsetDb = args.get("offset").toFloat();
        if (isnan(cal.offsetDb) || cal.offsetDb < 20.0f || cal.offsetDb > 200.0f)
            return badRequest("Versatz unplausibel (erwartet 20 … 200 dB)");
        if (args.has("bandLevels"))
        {
            if (!parseNumbers(args.get("level"), &cal.levelDb, 1, -150, 20) ||
                !parseNumbers(args.get("mic"), &cal.micDb, 1, -150, 20) ||
                !parseNumbers(args.get("micOffset"), &cal.micOffsetDb, 1, 0, 200) ||
                !parseNumbers(args.get("bandLevels"), cal.bandLevelsDb, NUM_RTA_BANDS, -150, 20) ||
                !parseNumbers(args.get("bandMics"), cal.bandMicsDb, NUM_RTA_BANDS, -150, 20))
                return badRequest("Messtabelle ungültig");
            cal.hasTable = true;
            cal.hasRaws = args.has("bandRaws") && parseNumbers(args.get("bandRaws"), cal.bandRaws, NUM_RTA_BANDS, -128, 128);
        }
    }
    globalData->setCalibration(cal);
    settingsMarkChanged();
    if (!cal.valid)
        return ok("Kalibrierung gelöscht");
    return ok("Kalibrierung gespeichert: 0 dBFS = " + String(cal.offsetDb, 1) + " dB SPL");
}

// Pegel-Abgleich der Diagnose, Schritt 1: Speicherwerte eines Bands am Ausgang (band 0 ... NUM_RTA_BANDS-1),
// dazu der Ausgangspegel. Je Wert [links, rechts]: out = _RTA_Out, rms = rmshi, held = held_db
static ApiResult apiRtaRaw(const ApiArgs &args)
{
    const long band = args.get("band").toInt();
    if (band < 0 || band >= NUM_RTA_BANDS)
        return badRequest("band ungültig");
    auto *meter = globalData->getMeterPtr();
    meter->updateMeterValues();

    JsonDocument doc;
    // ohne Signal ist der Pegel -unendlich, das gibt es in JSON nicht
    doc["meterL"] = isfinite(meter->getLdB()) ? meter->getLdB() : -150.0f;
    doc["meterR"] = isfinite(meter->getRdB()) ? meter->getRdB() : -150.0f;
    const char *names[3] = {"out", "rms", "held"};
    for (uint8_t source = 0; source < 3; source++)
    {
        JsonArray values = doc[names[source]].to<JsonArray>();
        for (uint8_t side = 0; side < 2; side++)
            values.add(serialized(String(meter->readRawPost(band, side, source), 8)));
    }
    ApiResult result;
    serializeJson(doc, result.body);
    result.isJson = true;
    return result;
}

// Schritt 2: Umrechnung speichern. source 0 ... 2, log 0/1, scale, offset (siehe GlobalData::RtaScale)
static ApiResult apiRtaScale(const ApiArgs &args)
{
    GlobalData::RtaScale rta;
    const long source = args.get("source").toInt();
    rta.source = source;
    rta.logarithmic = args.get("log").toInt() == 1;
    if (!args.has("source") || source < 0 || source > 2 ||
        !parseNumbers(args.get("scale"), &rta.scale, 1, -100000, 100000) || rta.scale == 0.0f ||
        !parseNumbers(args.get("offset"), &rta.offsetDb, 1, -1000, 1000))
        return badRequest("Umrechnung ungültig");
    rta.valid = true;

    // Andere Umrechnung als bisher: Die Bandpegel in der Messtabelle vom Einmessen sind dann falsch
    const GlobalData::RtaScale &old = globalData->getMeterPtr()->getRtaScale();
    const bool same = old.valid && old.source == rta.source && old.logarithmic == rta.logarithmic &&
                      fabsf(old.scale - rta.scale) < 0.05f * fabsf(old.scale) && fabsf(old.offsetDb - rta.offsetDb) < 2.0f;
    if (!same)
    {
        GlobalData::Calibration cal = globalData->getCalibration();
        cal.hasTable = false;
        globalData->setCalibration(cal);
    }
    globalData->getMeterPtr()->setRtaScale(rta);
    settingsMarkChanged();
    return ok("Pegel der Diagnose abgeglichen");
}

// thresholds: Hörschwelle je Band der Diagnose in dB SPL (Zahlen mit Komma getrennt), nur für die Anzeige
static ApiResult apiHearing(const ApiArgs &args)
{
    GlobalData::Hearing hearing;
    hearing.valid = parseNumbers(args.get("thresholds"), hearing.thresholdsSpl, NUM_RTA_BANDS, -50, 200);
    if (!hearing.valid)
        return badRequest("thresholds ungültig");
    globalData->setHearing(hearing);
    settingsMarkChanged();
    return ok("Hörschwellen gespeichert");
}

// eq, comp, exp, limiter und optional pre (0/1): Komponenten vorübergehend umgehen. Wird NICHT gespeichert.
static ApiResult apiDiagBypass(const ApiArgs &args)
{
    if (!(args.has("eq") && args.has("comp") && args.has("exp") && args.has("limiter")))
        return badRequest("Argumente eq, comp, exp, limiter fehlen");

    const bool eq = args.get("eq").toInt() == 1;
    const bool comp = args.get("comp").toInt() == 1;
    const bool exp = args.get("exp").toInt() == 1;
    const bool lim = args.get("limiter").toInt() == 1;
    const bool pre = args.get("pre").toInt() == 1;

    auto *preGain = globalData->getGainPrePtr();
    if (pre != preGain->getDiagBypass())
    {
        preGain->setDiagBypass(pre);
        preGain->setHasChanged(true);
    }

    if (eq != globalData->getEqDiagBypass())
    {
        globalData->setEqDiagBypass(eq);
        for (uint8_t i = 0; i < NUM_FILTERS; i++)
        {
            globalData->getFilterPtr(i)->setHasChangedBypassed(true); // schreibt neutral bzw. die echten Werte
        }
    }

    auto *compressor = globalData->getCompressorPtr();
    if (comp != compressor->getDiagBypassComp() || exp != compressor->getDiagBypassExp())
    {
        compressor->setDiagBypassComp(comp);
        compressor->setDiagBypassExp(exp);
        compressor->setHasChanged(true);
    }

    auto *limiter = globalData->getLimiterPtr();
    if (lim != limiter->getDiagBypass())
    {
        limiter->setDiagBypass(lim);
        limiter->setHasChanged(true);
    }

    String bypassed;
    if (pre) bypassed += "PreGain, ";
    if (eq) bypassed += "EQ, ";
    if (comp) bypassed += "Kompressor, ";
    if (exp) bypassed += "Expander, ";
    if (lim) bypassed += "Limiter, ";
    if (bypassed.isEmpty())
        return ok("Alles aktiv");
    bypassed.remove(bypassed.length() - 2);
    return ok("Umgangen: " + bypassed);
}

// Testton aus dem DSP. Wird NICHT gespeichert und endet spätestens nach duration.
//   type = "off"
//   type = "reset": Debug, alle Testkanäle stumm und Testfilter neutral, mit Kontrolle im DSP
//   type = "silence": Musik stumm, kein Ton; duration (ms)
//   type = "sine" | "noise" | "band": level (dBFS), channel = "L" | "R" | "LR", duration (ms),
//          freq (Hz, nicht bei noise), hold = 1: Musik danach stumm lassen (nächster Ton folgt)
static ApiResult apiTestSignal(const ApiArgs &args)
{
    const String type = args.get("type");
    if (type == "off")
    {
        testSignalStop();
        return ok("Testton aus");
    }

    if (type == "reset")
    {
        const char *wrong = testSignalResetAndCheck();
        if (wrong != nullptr)
            return {500, String("Fehler: ") + wrong + " hat im DSP nicht den erwarteten Wert. Passen Firmware und DSP-Programm zusammen?", false};
        return ok("Testkanäle L und R stumm, Testtöne aus, Testfilter neutral (im DSP nachgelesen)");
    }

    TestSignal signal;
    const long duration = args.get("duration").toInt();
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

    if (!(args.has("level") && args.has("channel")))
        return badRequest("Argument level oder channel fehlt");

    // Zu laute Werte ablehnen statt begrenzen: ungültiger Text ergibt 0 und wäre sonst der lauteste Ton
    signal.levelDb = args.get("level").toFloat();
    const float maxDb = testSignalMaxDb(signal.type);
    if (!(signal.levelDb >= TEST_LEVEL_MIN_DB && signal.levelDb <= maxDb))
        return badRequest("level muss zwischen " + String(TEST_LEVEL_MIN_DB, 0) + " und " + String(maxDb, 0) + " dBFS liegen");

    const String channel = args.get("channel");
    if (channel != "L" && channel != "R" && channel != "LR")
        return badRequest("channel muss L, R oder LR sein");
    signal.left = channel != "R";
    signal.right = channel != "L";
    signal.hold = args.get("hold").toInt() == 1;

    if (signal.type != TestSignalType::Noise)
    {
        signal.freqHz = args.get("freq").toFloat();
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
ApiResult apiHandle(const String &path, const ApiArgs &args)
{
    if (path == "/mute")
        return apiMute(args);
    if (path == "/preGain")
        return apiGain(globalData->getGainPrePtr(), "preGain", "Pre Gain", args);
    if (path == "/postGain")
        return apiGain(globalData->getGainPostPtr(), "postGain", "Post Gain", args);
    if (path == "/limiter")
        return apiLimiter(args);
    if (path == "/compressor")
        return apiCompressor(args);
    if (path == "/settings")
        return apiGetSettings();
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
    if (path == "/calibration")
        return apiCalibration(args);
    if (path == "/rtaRaw")
        return apiRtaRaw(args);
    if (path == "/rtaScale")
        return apiRtaScale(args);
    if (path == "/hearing")
        return apiHearing(args);
    if (path == "/diagBypass")
        return apiDiagBypass(args);
    if (path == "/testSignal")
        return apiTestSignal(args);

    int index = filterIndexFromPath(path, "/bypassFilter");
    if (index >= 0)
        return apiFilterBypass(index, args);
    index = filterIndexFromPath(path, "/filter");
    if (index >= 0)
        return apiFilter(index, args);

    return {404, "Unbekannter Befehl: " + path, false};
}
