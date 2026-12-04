/****************************************************************************
 * Filename:    main.cpp
 * Description: ESP32 steuert den ADAU1452-DSP. Bedienung per Bluetooth (BLE)
 *              über die Weboberfläche auf GitHub Pages (Ordner web/).
 * Author:      Luca Echterhof (Grundgerüst), erweitert im Projekt
 * Year:        2025
 * License:     GPL-3.0 License
 *
 * Ablauf:
 *   1. Gespeicherte Einstellungen aus dem internen Speicher (NVS) laden   -> Settings.cpp
 *   2. SPI zum DSP einrichten                                             -> Dsp.cpp
 *   3. Bluetooth starten                                                   -> BleHandler.cpp
 *   4. In loop():
 *      - Bluetooth-Befehle ausführen                                       -> BleHandler.cpp, Api.cpp
 *          Klang ändern: Wert merken, umrechnen, in den DSP schreiben        -> Sound.cpp
 *      - Messwerte (Pegel, Diagnose) per Bluetooth senden                  -> Meter.cpp
 *      - Testtöne für Hörtest und Kalibrierung ein- und ausblenden         -> TestSignal.cpp
 *      - Einstellungen nach Änderungen speichern, beim Start an DSP senden -> Settings.cpp
 ****************************************************************************/

#include <Arduino.h>
#include "BleHandler.h"
#include "Dsp.h"
#include "Settings.h"
#include "TestSignal.h"

#define BAUDRATE 9600 // serieller Monitor: pio device monitor -b 9600

void setup()
{
    Serial.begin(BAUDRATE);
    settingsLoad(); // gespeicherte Einstellungen laden (gehen kurz nach dem Start an den DSP)
    dspInit();      // SPI zum DSP einrichten
    setupBle();     // Bluetooth starten, Gerät "DSP-Hoergeraet"
}

void loop()
{
    bleLoop();        // Bluetooth-Befehle ausführen, Messwerte senden
    testSignalLoop(); // Testtöne ein-/ausblenden und nach Ablauf beenden
    settingsLoop();   // Einstellungen speichern; 1 s nach dem Start alles an den DSP senden
}
