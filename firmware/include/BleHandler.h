/****************************************************************************
 * Filename:    BleHandler.h
 * Description: Steuerung per Bluetooth Low Energy (BLE, NimBLE).
 *              Gleiche Befehle wie per WLAN (apiHandle() in Api.cpp).
 * License:     GPL-3.0 License
 *
 * GATT-Service (UUIDs müssen zu data/transport.js passen):
 *   Befehl   (write, verschlüsselt): JSON {"id": 7, "path": "/filter3", "args": {"freq3": 1000, ...}}
 *                                    max. 512 Bytes, lange Writes werden vom BLE-Stack zusammengesetzt
 *   Antwort  (notify):  JSON {"id": 7, "status": 200, "text": "..."} bzw. {"id": 7, "status": 200, "json": {...}}
 *   Messwerte (notify): Binärformat aus Meter::getBinary(), alle 250 ms, solange abonniert
 *
 * Notifications sind auf (MTU - 3) Bytes begrenzt, deshalb wird jede Nachricht in Stücke geteilt:
 *   Byte 0: Bit 7 = letztes Stück, Bit 6 = erstes Stück, Bit 0...5 = laufende Nummer (0...63, läuft über);
 *   danach die Nutzdaten. Fehlt ein Stück (Nummer springt), verwirft der Empfänger die Nachricht.
 ****************************************************************************/

#ifndef BLEHANDLER_H
#define BLEHANDLER_H

#include <Arduino.h>

#define BLE_DEVICE_NAME "DSP-Hoergeraet"
#define BLE_SERVICE_UUID "a8c1e000-7d4e-4b3a-9f2a-5c6e8d1b2f30"
#define BLE_CMD_UUID "a8c1e001-7d4e-4b3a-9f2a-5c6e8d1b2f30"
#define BLE_RESP_UUID "a8c1e002-7d4e-4b3a-9f2a-5c6e8d1b2f30"
#define BLE_METER_UUID "a8c1e003-7d4e-4b3a-9f2a-5c6e8d1b2f30"

// Kopplung mit PIN, damit niemand in Reichweite z. B. den Limiter abschalten kann.
// PIN ändern: hier oder per build_flags = -DBLE_PASSKEY=123456 in platformio.ini.
// BLE_REQUIRE_PAIRING 0 schaltet die Kopplung ab (nur zum Testen!).
#ifndef BLE_PASSKEY
#define BLE_PASSKEY 246813
#endif
#ifndef BLE_REQUIRE_PAIRING
#define BLE_REQUIRE_PAIRING 1
#endif

void setupBle();                 // in setup() aufrufen
void bleLoop();                  // in loop() aufrufen: Befehle abarbeiten
bool bleMeterSubscribed();       // true, wenn ein Gerät die Messwerte abonniert hat
void bleSendMeter(const uint8_t *data, size_t length);

#endif
