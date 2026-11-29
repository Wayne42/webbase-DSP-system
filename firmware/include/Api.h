/****************************************************************************
 * Filename:    Api.h
 * Description: Befehle der Weboberfläche (z. B. "/filter3", "/limiter").
 *              Sie kommen per Bluetooth (BleHandler.cpp) als JSON an und werden
 *              hier ausgeführt. Neue Befehle nur in Api.cpp ergänzen.
 * License:     GPL-3.0 License
 ****************************************************************************/

#ifndef API_H
#define API_H

#include <Arduino.h>
#include <ArduinoJson.h>

// Argumente eines Befehls, z. B. {"freq3": 1000, "gain3": 6, "q3": 1.4}.
// Zahlen, Texte und true/false werden akzeptiert und als Text geliefert.
class ApiArgs
{
public:
    explicit ApiArgs(JsonObjectConst obj) : obj(obj) {}
    bool has(const String &key) const;
    String get(const String &key) const; // "" wenn nicht vorhanden

private:
    JsonObjectConst obj;
};

// Ergebnis eines Befehls: Status wie bei HTTP (200 ok, 400 Eingabefehler, 404 unbekannt)
struct ApiResult
{
    int status;
    String body; // Antworttext bzw. JSON
    bool isJson; // true: body ist JSON (z. B. /settings)

    ApiResult(int status = 200, const String &body = "", bool isJson = false)
        : status(status), body(body), isJson(isJson) {}
};

// Führt einen Befehl aus, z. B. path = "/filter3" mit freq3, gain3, q3.
// Setzt nur Werte und Änderungs-Flags; geschrieben wird der DSP in applyChangesToDsp().
ApiResult apiHandle(const String &path, const ApiArgs &args);

#endif
