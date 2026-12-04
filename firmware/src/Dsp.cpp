/****************************************************************************
 * Zugriff auf den DSP per SPI, siehe Dsp.h
 *
 * Author:  Luca Echterhof (Grundgerüst), erweitert im Projekt
 * License: GPL-3.0 License
 ****************************************************************************/

#include <Arduino.h>
#include <SPI.h>
#include "Dsp.h"

static const uint8_t PIN_CS = 5;
static const uint8_t PIN_CLK = 18;
static const uint8_t PIN_MISO = 19;
static const uint8_t PIN_MOSI = 23;
static const SPISettings SPI_SETTINGS(2000000, MSBFIRST, SPI_MODE3);

static const uint8_t MODE_WRITE = 0;
static const uint8_t MODE_READ = 1;

// 8.24 Festkomma: 8 Bit vor und 24 Bit nach dem Komma, gespeichert als ganze Zahl = Wert * 2^24.
//   Beispiel: 1,0 -> 16777216 = 0x01000000;  0,5 (-6 dB) -> 0x00800000
//   Bereich -128 ... 127,99, kleinster Schritt 1 / 2^24 = 0,00000006
static const float FIXED_ONE = 16777216.0f;

void dspInit()
{
    // Die Leitungen freigeben, solange der DSP aus dem EEPROM bootet
    for (const uint8_t pin : {PIN_CLK, PIN_MISO, PIN_MOSI, PIN_CS})
        pinMode(pin, INPUT);
    delay(500);

    // Laut Datenblatt schaltet der DSP erst nach drei Impulsen auf CS auf SPI um
    pinMode(PIN_CS, OUTPUT);
    for (uint8_t i = 0; i < 3; i++)
    {
        digitalWrite(PIN_CS, LOW);
        delayMicroseconds(1);
        digitalWrite(PIN_CS, HIGH);
        delayMicroseconds(1);
    }
    SPI.begin(PIN_CLK, PIN_MISO, PIN_MOSI, PIN_CS);
    pinMode(PIN_CS, OUTPUT);
}

// Eine Übertragung: 1 Byte Richtung, 2 Byte Adresse, 4 Byte Daten (höchstes Byte zuerst). Beim Lesen kommen die Daten zurück.
static uint32_t transfer(uint8_t mode, uint16_t address, uint32_t data)
{
    digitalWrite(PIN_CS, LOW);
    SPI.beginTransaction(SPI_SETTINGS);
    SPI.transfer(mode);
    SPI.transfer(address >> 8);
    SPI.transfer(address & 0xFF);
    uint32_t received = 0;
    for (int8_t shift = 24; shift >= 0; shift -= 8)
        received = (received << 8) | SPI.transfer((data >> shift) & 0xFF);
    digitalWrite(PIN_CS, HIGH);
    SPI.endTransaction();
    return received;
}

void dspWrite(uint16_t address, float value)
{
    const float limited = constrain(value, -128.0f, 127.99999f);
    transfer(MODE_WRITE, address, (uint32_t)(int32_t)(limited * FIXED_ONE));
}

int32_t dspReadRaw(uint16_t address) { return (int32_t)transfer(MODE_READ, address, 0); }
float dspRead(uint16_t address) { return dspReadRaw(address) / FIXED_ONE; }

void dspSafeload(uint16_t address, const float *values, uint8_t count)
{
    // Der DSP übernimmt die Werte erst mit dem nächsten Sample, vorher dürfen keine neuen kommen
    static const uint32_t SAMPLE_US = 1000000 / DSP_SAMPLINGFREQ + 1;
    static uint32_t lastUs = 0;
    while (micros() - lastUs < SAMPLE_US)
        delayMicroseconds(1);
    lastUs = micros();

    for (uint8_t i = 0; i < count; i++)
        dspWrite(DSPAddresses::Safeload_Data0 + i, values[i]);
    transfer(MODE_WRITE, DSPAddresses::Safeload_Adress, address);
    transfer(MODE_WRITE, DSPAddresses::Safeload_Number, count); // löst die Übernahme aus
}

void dspSafeload(uint16_t address, float value) { dspSafeload(address, &value, 1); }

float dbToLinear(float db) { return powf(10.0f, db / 20.0f); }
