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
 *   2. SPI zum DSP einrichten                                             -> DSPSignals.cpp
 *   3. Bluetooth starten                                                   -> BleHandler.cpp
 *   4. In loop():
 *      - Bluetooth-Befehle ausführen (setzen Werte + Änderungs-Flags)      -> Api.cpp
 *      - Testtöne für Hörtest und Kalibrierung steuern                   -> TestSignal.cpp
 *      - geänderte Werte in den DSP schreiben                              -> DSPSignals.cpp
 *      - Einstellungen nach Änderungen speichern, beim Start an DSP senden -> Settings.cpp
 *      - Messwerte (Pegel, Diagnose) per Bluetooth senden                  -> BleHandler.cpp
 ****************************************************************************/

#include <Arduino.h>
#include "IO.h"         // GlobalData: alle Werte (Filter, Gains, Limiter, Kompressor, ...)
#include "DSPSignals.h" // SPI-Kommunikation mit dem DSP, DSP-Adressen
#include "BleHandler.h" // Bluetooth Low Energy
#include "TestSignal.h" // Testtöne aus dem DSP (Hörtest, Kalibrierung)

#define BAUDRATE 9600 // serieller Monitor: pio device monitor -b 9600

GlobalData *globalData; // zentrale Datenhaltung (Singleton), siehe IO.h

void setup()
{
    Serial.begin(BAUDRATE);
    globalData = GlobalData::getInstance();

    settingsLoad();  // gespeicherte Einstellungen laden (gehen kurz nach dem Start an den DSP)
    dspInitForSPI(); // SPI zum DSP einrichten
    setupBle();      // Bluetooth starten, Gerät "DSP-Hoergeraet"
}

void loop()
{
    bleLoop();           // Bluetooth-Befehle ausführen, Messwerte senden
    testSignalLoop();    // Testtöne ein-/ausblenden und nach Ablauf beenden
    applyChangesToDsp(); // geänderte Werte in den DSP schreiben
    settingsLoop();      // Einstellungen speichern; 1 s nach dem Start alles an den DSP senden
}
