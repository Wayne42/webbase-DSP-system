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

// valid (0/1), offset (dB): Kalibrierung aus der Mikrofon-Messung speichern bzw. löschen (valid = 0).
// dB SPL am Hörplatz = Ausgangspegel in dBFS + offset
static ApiResult apiCalibration(const ApiArgs &args)
{
    if (!args.has("valid"))
        return badRequest("Argument valid fehlt");
    const bool valid = args.get("valid").toInt() == 1;
    float offset = 0.0f;
    if (valid)
    {
        if (!args.has("offset"))
            return badRequest("Argument offset fehlt");
        offset = args.get("offset").toFloat();
        if (isnan(offset) || offset < 20.0f || offset > 200.0f)
            return badRequest("Versatz unplausibel (erwartet 20 … 200 dB)");
    }
    globalData->setCalibration(valid, offset);
    settingsMarkChanged();
    if (!valid)
        return ok("Kalibrierung gelöscht");
    return ok("Kalibrierung gespeichert: 0 dBFS = " + String(offset, 1) + " dB SPL");
}

// eq, comp, exp, limiter (0/1): Komponenten vorübergehend umgehen. Wird NICHT gespeichert.
static ApiResult apiDiagBypass(const ApiArgs &args)
{
    if (!(args.has("eq") && args.has("comp") && args.has("exp") && args.has("limiter")))
        return badRequest("Argumente eq, comp, exp, limiter fehlen");

    const bool eq = args.get("eq").toInt() == 1;
    const bool comp = args.get("comp").toInt() == 1;
    const bool exp = args.get("exp").toInt() == 1;
    const bool lim = args.get("limiter").toInt() == 1;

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
    if (eq) bypassed += "EQ, ";
    if (comp) bypassed += "Kompressor, ";
    if (exp) bypassed += "Expander, ";
    if (lim) bypassed += "Limiter, ";
    if (bypassed.isEmpty())
        return ok("Alles aktiv");
    bypassed.remove(bypassed.length() - 2);
    return ok("Umgangen: " + bypassed);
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
    if (path == "/calibration")
        return apiCalibration(args);
    if (path == "/diagBypass")
        return apiDiagBypass(args);

    int index = filterIndexFromPath(path, "/bypassFilter");
    if (index >= 0)
        return apiFilterBypass(index, args);
    index = filterIndexFromPath(path, "/filter");
    if (index >= 0)
        return apiFilter(index, args);

    return {404, "Unbekannter Befehl: " + path, false};
}
