/****************************************************************************
 * Filename:    Api.h
 * Description: Befehle der Weboberfläche, unabhängig vom Übertragungsweg.
 *              WLAN (HTTP, Webserver.cpp) und Bluetooth (BLE, BleHandler.cpp)
 *              rufen dieselbe Funktion apiHandle() auf.
 * License:     GPL-3.0 License
 ****************************************************************************/

#ifndef API_H
#define API_H

#include <Arduino.h>
#include <ArduinoJson.h>

// Argumente eines Befehls (HTTP-Formularfelder oder JSON-Objekt aus BLE)
class ApiArgs
{
public:
    virtual ~ApiArgs() = default;
    virtual bool has(const String &key) const = 0;
    virtual String get(const String &key) const = 0; // Wert als Text ("" wenn nicht vorhanden)
};

// Argumente aus einem JSON-Objekt (BLE). Zahlen, Texte und true/false werden akzeptiert.
class JsonApiArgs : public ApiArgs
{
public:
    explicit JsonApiArgs(JsonObjectConst obj) : obj(obj) {}
    bool has(const String &key) const override;
    String get(const String &key) const override;

private:
    JsonObjectConst obj;
};

struct ApiResult
{
    int status;  // HTTP-Statuscode (200 ok, 400 Eingabefehler, 404 unbekannt, 500 intern)
    String body; // Antworttext bzw. JSON
    bool isJson; // true: body ist JSON (z. B. /settings)

    ApiResult(int status = 200, const String &body = "", bool isJson = false)
        : status(status), body(body), isJson(isJson) {}
};

// Liste aller Befehle (Pfad + HTTP-Methode) für die Registrierung im Webserver
struct ApiRoute
{
    String path;
    bool isGet; // true = GET, false = POST
};
size_t apiRoutes(ApiRoute *routes, size_t maxRoutes);

// Führt einen Befehl aus, z. B. path = "/filter3" mit freq3, gain3, q3
ApiResult apiHandle(const String &path, const ApiArgs &args);

#endif
