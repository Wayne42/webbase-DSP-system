/****************************************************************************
 * Einstellungen dauerhaft auf dem ESP32 speichern und beim Start an den DSP senden
 * License: GPL-3.0 License
 ****************************************************************************/

#ifndef SETTINGS_H
#define SETTINGS_H

#include <ArduinoJson.h>

void settingsLoad();        // beim Start: gespeicherte Werte laden
void settingsLoop();        // in loop(): verzögertes Speichern; 1 s nach dem Start alles an den DSP senden
void settingsMarkChanged(); // nach jeder Änderung aufrufen

void settingsApplyAllToDsp(); // alle Werte (erneut) an den DSP senden
void settingsReset();         // Klang auf neutral: alles 0 dB bzw. aus, nur der Limiter bleibt an

void settingsToJson(JsonDocument &doc); // aktueller Stand für den Befehl /settings

// Daten, die der ESP32 nur für die Weboberfläche aufbewahrt: "calibration" (Einmessen) und "hearing" (Hörschwellen)
void settingsStoreWebData(const char *key, JsonVariantConst value);

#endif
