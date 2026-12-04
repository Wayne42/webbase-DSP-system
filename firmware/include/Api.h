/****************************************************************************
 * Befehle der Weboberfläche (z. B. "/filter3", "/limiter"). Sie kommen per Bluetooth
 * (BleHandler.cpp) als JSON an. Neue Befehle nur in Api.cpp ergänzen,
 * das Gegenstück in der Weboberfläche ist web/js/services/dsp-api.js.
 * License: GPL-3.0 License
 ****************************************************************************/

#ifndef API_H
#define API_H

#include <Arduino.h>
#include <ArduinoJson.h>

// Ergebnis eines Befehls: Status wie bei HTTP (200 ok, 400 Eingabefehler, 404 unbekannt, 500 Fehler im DSP)
struct ApiResult
{
    int status;
    String body; // Antworttext bzw. JSON
    bool isJson; // true: body ist JSON (nur /settings)

    ApiResult(int status, const String &body, bool isJson = false) : status(status), body(body), isJson(isJson) {}
};

// Führt einen Befehl aus, z. B. path = "/filter3", args = {"freq3": 1000, "gain3": 6, "q3": 1.4}
ApiResult apiHandle(const String &path, JsonObjectConst args);

#endif
