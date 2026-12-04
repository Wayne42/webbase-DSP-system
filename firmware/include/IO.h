/****************************************************************************
 * Filename:    IO.h
 * Description: IO.h from webbase-DSP-system
 * Author:      Luca Echterhof
 * Year:        2025
 * License:     GPL-3.0 License
 ****************************************************************************/

#ifndef IO_H
#define IO_H

#include <Arduino.h>
#include <ArduinoJson.h>
#include <stdint.h>

#define DSP_SAMPLINGFREQ 48000 // muss zur Abtastrate im SigmaStudio-Projekt passen
#define DSP_SAMPLING_T 21      // µs, aufgerundete Dauer eines Samples (20,8 µs bei 48 kHz)

#define NUM_FILTERS 8           // Anzahl der Filter (muss zu FILTER_COUNT in web/js/config.js passen)
#define DSP_ADDR_UNASSIGNED 0   // Platzhalter für noch nicht vergebene DSP-Adressen (0 = Stack, wird nie beschrieben)
#define FILTER_PARAMETER_COUNT 5 // B2, B1, B0, A2, A1 liegen hintereinander im DSP-Speicher
#define NUM_RTA_BANDS 7          // Bänder der Diagnose-Pegel (Level Detector Designer), muss zu RTA_BAND_COUNT in web/js/config.js passen

// DSP-Adressen eines Filters (Stereo: Ch1 + Ch2)
// Es wird nur die Startadresse (B2) benötigt, B1, B0, A2, A1 folgen direkt danach
struct FilterDSPAddresses
{
    uint16_t b2Ch1;
    uint16_t slewModeCh1;
    uint16_t b2Ch2;
    uint16_t slewModeCh2;

    constexpr bool isAssigned() const
    {
        return b2Ch1 != DSP_ADDR_UNASSIGNED && b2Ch2 != DSP_ADDR_UNASSIGNED;
    }
};

class GlobalData
{
public:
    // Verschachtelte Klasse für Filterdaten
    class Filter
    {
    private:
        bool hasChanged;
        bool hasChangedBypass;
        uint8_t bypass = 0;
        double a1 = 0.0, a2 = 0.0, b0 = 1.0, b1 = 0.0, b2 = 0.0;
        float freq = 0.0f, gain = 0.0f, q = 0.0f, samplingFreq = DSP_SAMPLINGFREQ;
        uint16_t slewMode = 8330;
        FilterDSPAddresses dspAddresses = {DSP_ADDR_UNASSIGNED, DSP_ADDR_UNASSIGNED, DSP_ADDR_UNASSIGNED, DSP_ADDR_UNASSIGNED};

        // Schreibt 5 Koeffizienten per Safeload auf beide Kanäle
        void writeCoefficientsSafeload(double b2Value, double b1Value, double b0Value, double a2Value, double a1Value);

    public:
        // Standardkonstruktor, damit Filter als Array in GlobalData liegen können
        // Die DSP-Adressen werden im GlobalData-Konstruktor über setDSPAddresses() gesetzt
        Filter() : hasChanged(false), hasChangedBypass(false) {}

        void setDSPAddresses(const FilterDSPAddresses &addresses);
        const FilterDSPAddresses &getDSPAddresses() const;
        bool hasDSPAddresses() const; // false, wenn die Adressen noch Platzhalter sind

        // Getter und Setter für alle Werte
        bool getHasChanged() const;
        void setHasChanged(bool value);

        bool getHasChangedBypassed() const;
        void setHasChangedBypassed(bool value);

        uint8_t getBypass() const;
        void setBypass(uint8_t value);

        double getA1() const;
        void setA1(double value);

        double getA2() const;
        void setA2(double value);

        double getB0() const;
        void setB0(double value);

        double getB1() const;
        void setB1(double value);

        double getB2() const;
        void setB2(double value);

        float getFreq() const;
        void setFreq(float value);

        float getGain() const;
        void setGain(float value);

        float getQ() const;
        void setQ(float value);

        float getSamplingFreq() const;
        void setSamplingFreq(float value);

        uint16_t getSlewMode() const;
        void setSlewMode(uint16_t value);

        uint8_t getParameterCount() const;

        void writeSafeloadRegister();

        void writeBypassedSafeloadRegister();

        // true, sobald Frequenz und Q gesetzt sind (vorher lassen sich keine Koeffizienten berechnen)
        bool isConfigured() const;
    };

    // Umrechnung der Bandpegel (Level Detector Designer) vom Speicherwert in dBFS. Das Format ist nicht dokumentiert,
    // deshalb misst die Weboberfläche es mit Tönen bekannter Lautstärke (Pegel-Abgleich, web/js/logic/level-fit.js).
    // Der ESP32 speichert die Umrechnung nur und schickt immer Rohwerte, gerechnet wird in der Weboberfläche.
    struct RtaScale
    {
        bool valid = false;      // false = noch nicht abgeglichen, die Werte sind dann nicht verlässlich
        uint8_t source = 0;      // 0 = _RTA_Out, 1 = RMS (rmshi), 2 = gehaltener Wert (held_db)
        bool logarithmic = true; // true: dB = roh * scale + offset, false: dB = scale * log10(roh) + offset
        float scale = 96.0f;
        float offsetDb = 0.0f;
    };

    // Verschachtelte Klasse für Oszillator
    class Meter
    {
    private:
        float MeterLdB = 0.0f;
        float MeterRdB = 0.0f;
        unsigned long lastSend = 0;
        uint16_t sendIntervall_ms = 0;
        // Addressen Channel L
        const uint16_t dspAdressMeterLCh1;
        // Addressen Channel R
        const uint16_t dspAdressMeterRCh2;

        // Diagnose: Mehrband-Pegel vorher (Eingang) / nachher (Ausgang), je L und R
        // Startadresse = Band 0, die weiteren Bänder liegen direkt dahinter
        const uint16_t dspAdressRtaPreL;
        const uint16_t dspAdressRtaPreR;
        const uint16_t dspAdressRtaPostL;
        const uint16_t dspAdressRtaPostR;
        RtaScale rtaScale;
        // Rohwerte aus dem DSP (8.24), unverändert: Ausgangspegel L, R (Leistung) und Bandpegel preL, preR, postL, postR
        int32_t meterRaw[2] = {};
        int32_t rtaRaw[4][NUM_RTA_BANDS] = {};

    public:
        Meter(
            uint16_t Ch1_MeterL, uint16_t Ch2_MeterR,
            uint16_t rtaPreL, uint16_t rtaPreR, uint16_t rtaPostL, uint16_t rtaPostR)
            : dspAdressMeterLCh1(Ch1_MeterL),
              dspAdressMeterRCh2(Ch2_MeterR),
              dspAdressRtaPreL(rtaPreL),
              dspAdressRtaPreR(rtaPreR),
              dspAdressRtaPostL(rtaPostL),
              dspAdressRtaPostR(rtaPostR)
        {
            sendIntervall_ms = 250;
        }
        long getLastSend();
        void setLastSend(long values);
        uint16_t getsendIntervall();
        void updateMeterValues();
        void updateRtaValues();
        const RtaScale &getRtaScale() const { return rtaScale; }
        void setRtaScale(const RtaScale &value) { rtaScale = value; }
        // Pegel-Abgleich: Speicherwert eines Bands am Ausgang, side 0 = links, 1 = rechts, source wie in RtaScale
        float readRawPost(uint8_t band, uint8_t side, uint8_t source);

        // Liest die Bandpass-Koeffizienten der 4 Diagnose-Blöcke aus dem DSP und berechnet die
        // Mittenfrequenzen in Hz (0 = nicht lesbar). Reihenfolge: preL, preR, postL, postR.
        void readRtaFrequencies(float freqs[4][NUM_RTA_BANDS]);
        float getLdB();
        float getRdB();

        // Messwerte einmal aus dem DSP lesen (danach getBinary() für Bluetooth)
        void refresh();
        // Kompaktes Binärformat für Bluetooth (BLE), 125 Bytes, little-endian:
        // [0] Version = 2, GainPre, GainPost (int16, 0,1 dB), dann Rohwerte des DSP (int32, 8.24 Festkomma):
        // Ausgangspegel L, R und je NUM_RTA_BANDS Werte preL, preR, postL, postR. Gibt die Länge zurück (0 = Puffer zu klein).
        static constexpr size_t BINARY_SIZE = 1 + 2 * 2 + 2 * 4 + 4 * NUM_RTA_BANDS * 4;
        size_t getBinary(uint8_t *buffer, size_t capacity);
    };

    // Verschachtelte Klasse für Mute
    class Mute
    {
    private:
        bool hasChanged = false;
        uint8_t mute = 1; // 1 = Ton an, 0 = stumm (Startwert wie im DSP)
        bool testSignalActive = false; // Musik während eines Testsignals stumm (wird nicht gespeichert)
        uint16_t slewMode = 8330;
        uint8_t parameterCount = 2;
        // Adresses
        const uint16_t dspAdressMuteCh1;
        const uint16_t dspAdressSlewMCh1;
        const uint16_t dspAdressMuteCh2;
        const uint16_t dspAdressSlewMCh2;

    public:
        Mute(
            uint16_t muteCh1, uint16_t slewModeCh1,
            uint16_t muteCh2, uint16_t slewModeCh2)
            : dspAdressMuteCh1(muteCh1),
              dspAdressSlewMCh1(slewModeCh1),
              dspAdressMuteCh2(muteCh2),
              dspAdressSlewMCh2(slewModeCh2)
        {
            hasChanged = false;
        }
        bool getHasChanged() const;
        void setHasChanged(bool value);

        uint8_t getMute() const;
        void setMute(uint8_t value);

        // Testsignal: schaltet die Musik stumm, ohne die Einstellung "mute" zu ändern
        void setTestSignalActive(bool value);

        uint16_t getSlewMode() const;
        void setSlewMode(uint16_t value);

        uint16_t getDSPAdressMuteCh1() const;

        uint16_t getDSPAdressSlewMCh1() const;

        uint16_t getDSPAdressMuteCh2() const;

        uint16_t getDSPAdressSlewMCh2() const;

        uint8_t getParameterCount() const;

        void writeRegister();
    };

    class Safeload
    {
    private:
        const uint16_t dspAdressSafeloadData0;  // Addresse für Data im Safeload
        const uint16_t dspAdressSafeloadData1;  // Addresse für Data im Safeload
        const uint16_t dspAdressSafeloadData2;  // Addresse für Data im Safeload
        const uint16_t dspAdressSafeloadData3;  // Addresse für Data im Safeload
        const uint16_t dspAdressSafeloadData4;  // Addresse für Data im Safeload
        const uint16_t dspAdressSafeloadAdress; // Addresse für Adresse des Ziels im Safeload
        const uint16_t dspAdressSafeloadNumber; // Number of Data + Trigger
        const unsigned long minAudioFrameDurationMicros = DSP_SAMPLING_T;
        unsigned long lastSafeloadMicros = 0;

    public:
        Safeload(
            uint16_t dspAdressSafeloadData0, uint16_t dspAdressSafeloadData1,
            uint16_t dspAdressSafeloadData2, uint16_t dspAdressSafeloadData3,
            uint16_t dspAdressSafeloadData4, uint16_t dspAdressSafeloadAdress,
            uint16_t dspAdressSafeloadNumber)
            : dspAdressSafeloadData0(dspAdressSafeloadData0),
              dspAdressSafeloadData1(dspAdressSafeloadData1),
              dspAdressSafeloadData2(dspAdressSafeloadData2),
              dspAdressSafeloadData3(dspAdressSafeloadData3),
              dspAdressSafeloadData4(dspAdressSafeloadData4),
              dspAdressSafeloadAdress(dspAdressSafeloadAdress),
              dspAdressSafeloadNumber(dspAdressSafeloadNumber)
        {
        }

        uint16_t getDSPAdressSafeloadData0() const;

        uint16_t getDSPAdressSafeloadData1() const;

        uint16_t getDSPAdressSafeloadData2() const;

        uint16_t getDSPAdressSafeloadData3() const;

        uint16_t getDSPAdressSafeloadData4() const;

        uint16_t getDSPAdressSafeloadAdress() const;

        uint16_t getDSPAdressSafeloadNumber() const;

        bool checkSafeloadAudioFrameOver();

        // Schreibt bis zu 5 aufeinanderfolgende 8.24-Werte ab targetAddress per Safeload
        void write(uint16_t targetAddress, const float *values, uint8_t count);
    };

    class Gain
    {
    private:
        bool hasChanged;
        float gainLinear;
        float gaindB;
        bool diagBypass = false;
        uint16_t slewMode = 8330;
        uint8_t parameterCount = 1;
        // Adresses
        const uint16_t dspAdressGainCh1;
        const uint16_t dspAdressSlewMCh1;
        const uint16_t dspAdressGainCh2;
        const uint16_t dspAdressSlewMCh2;

    public:
        Gain(
            uint16_t gainCh1, uint16_t slewModeCh1,
            uint16_t gainCh2, uint16_t slewModeCh2)
            : dspAdressGainCh1(gainCh1),
              dspAdressSlewMCh1(slewModeCh1),
              dspAdressGainCh2(gainCh2),
              dspAdressSlewMCh2(slewModeCh2)
        {
            hasChanged = false;
            gainLinear = 0;
            gaindB = 0;
        }
        bool getHasChanged() const;
        void setHasChanged(bool value);

        float getGainLinear() const;
        void setGainLinear(float value);

        float getGaindB() const;
        void setGaindB(float value);

        // Vorübergehend 0 dB schreiben, ohne die Einstellung zu ändern (Vergleich ohne/mit Anpassung)
        bool getDiagBypass() const { return diagBypass; }
        void setDiagBypass(bool value) { diagBypass = value; }

        uint16_t getSlewMode() const;
        void setSlewMode(uint16_t value);

        uint16_t getDSPAdressGainCh1() const;

        uint16_t getDSPAdressSlewMCh1() const;

        uint16_t getDSPAdressGainCh2() const;

        uint16_t getDSPAdressSlewMCh2() const;

        uint8_t getParameterCount() const;

        void writeSafeloadRegister();
    };

    // Limiter: Die Kurve von ChX_Limiter_Main ist fest auf -3 dBFS eingestellt.
    // Die Grenze wird über die gegenläufigen Gains ChX_Limiter_Pre (+X dB) und ChX_Limiter_Post (-X dB) verschoben:
    // Grenze = -3 dBFS - X. "Aus" = Pre -30 dB / Post +30 dB -> Grenze bei +27 dBFS, greift nie.
    // Mehrband-Kompressor inkl. Expander (ChX_Multiband_Compressor, 4 Bänder, gilt für L und R)
    // Kennlinie pro Band: Expansion 1:2 unter expThreshold, linear dazwischen,
    // Kompression mit ratio über threshold. Der Kompressor senkt nur ab, er hebt nie an.
    // DSP-Format: pro Band 54 lineare Verstärkungsfaktoren für Eingangspegel -135, -132 ... +21 dBFS,
    // Eintrag 53 (+24 dBFS) = Eintrag 52 / sqrt(2) (Ausgang ab +21 dBFS flach).
    class Compressor
    {
    public:
        static constexpr uint8_t NUM_BANDS = 4;
        static constexpr uint8_t POINTS_PER_BAND = 54;
        static constexpr float TABLE_START_DB = -135.0f;
        static constexpr float TABLE_STEP_DB = 3.0f;
        static constexpr float EXP_RATIO = 2.0f;         // Expansion 1:2
        static constexpr float EXP_MAX_ATT_DB = 40.0f;   // maximale Absenkung durch den Expander
        static constexpr float THRESHOLD_MIN_DB = -90.0f;
        static constexpr float THRESHOLD_MAX_DB = 0.0f;
        static constexpr float EXP_THRESHOLD_MIN_DB = -100.0f;
        static constexpr float RATIO_MIN = 1.0f;
        static constexpr float RATIO_MAX = 10.0f;

        struct Band
        {
            float expThreshold; // dBFS, darunter Expansion
            float threshold;    // dBFS, darüber Kompression
            float ratio;        // x:1
        };

    private:
        bool hasChanged = false;
        bool compEnabled = true;
        bool expEnabled = true;
        bool diagBypassComp = false; // Diagnose: vorübergehend umgehen (wird nicht gespeichert)
        bool diagBypassExp = false;
        Band bands[NUM_BANDS] = {
            {-60.0f, -40.0f, 2.0f},
            {-60.0f, -40.0f, 2.0f},
            {-60.0f, -40.0f, 2.0f},
            {-60.0f, -40.0f, 2.0f}};
        const uint16_t dspAdressPoints;

    public:
        explicit Compressor(uint16_t points) : dspAdressPoints(points) {}

        bool getHasChanged() const;
        void setHasChanged(bool value);

        bool getCompEnabled() const;
        void setCompEnabled(bool value);
        bool getExpEnabled() const;
        void setExpEnabled(bool value);

        // Diagnose-Bypass: überschreibt compEnabled/expEnabled beim Schreiben, ohne sie zu ändern
        bool getDiagBypassComp() const;
        void setDiagBypassComp(bool value);
        bool getDiagBypassExp() const;
        void setDiagBypassExp(bool value);

        const Band &getBand(uint8_t index) const;
        // Werte werden begrenzt; expThreshold liegt immer unter threshold
        void setBand(uint8_t index, float expThreshold, float threshold, float ratio);

        float gainDb(uint8_t band, float inputDb) const; // Verstärkung der Kennlinie bei inputDb
        void writeTables();                              // alle 4 Tabellen per Safeload in den DSP
    };

    class Limiter
    {
    public:
        static constexpr float MAIN_THRESHOLD_DB = -3.0f; // fest eingestellte Grenze im Limiter_Main (SigmaStudio)
        static constexpr float MIN_THRESHOLD_DB = -24.0f; // tiefste einstellbare Grenze
        static constexpr float OFF_OFFSET_DB = -30.0f;    // Pre-Gain im Zustand "Aus"

    private:
        bool hasChanged = false;
        bool enabled = true;                       // Startzustand entspricht dem DSP nach dem Booten (Pre = Post = 0 dB)
        bool diagBypass = false;                   // Diagnose: vorübergehend umgehen (wird nicht gespeichert)
        float thresholdDb = MAIN_THRESHOLD_DB;     // gewünschte Grenze in dBFS
        float writtenOffsetDb = 0.0f;              // zuletzt geschriebener Pre-Gain X in dB
        const uint16_t dspAdressPre;
        const uint16_t dspAdressPost;

    public:
        Limiter(uint16_t pre, uint16_t post) : dspAdressPre(pre), dspAdressPost(post) {}

        bool getHasChanged() const;
        void setHasChanged(bool value);

        bool getEnabled() const;
        void setEnabled(bool value);

        float getThresholdDb() const;
        void setThresholdDb(float value); // wird auf MIN_THRESHOLD_DB ... MAIN_THRESHOLD_DB begrenzt

        float getOffsetDb() const; // Pre-Gain X in dB für den aktuellen Zustand

        bool getDiagBypass() const;
        void setDiagBypass(bool value);

        void writeSafeloadRegister();
    };

    // Singleton-Zugriff
    static GlobalData *getInstance();

    // Zugriff auf die Objekte
    Filter *getFilterPtr(uint8_t index); // index 0 ... NUM_FILTERS-1, nullptr bei ungültigem Index
    Meter *getMeterPtr();
    Mute *getMute1Ptr();
    Safeload *getSafeloadPtr();
    Gain *getGainPrePtr();
    Gain *getGainPostPtr();
    Limiter *getLimiterPtr();
    Compressor *getCompressorPtr();

    // Diagnose: alle EQ-Filter vorübergehend neutral (wird nicht gespeichert)
    bool getEqDiagBypass() const { return eqDiagBypass; }
    void setEqDiagBypass(bool value) { eqDiagBypass = value; }

    // Kalibrierung (Messung per Handy-Mikrofon in der Weboberfläche):
    // Schallpegel am Hörplatz in dB SPL = Ausgangspegel in dBFS (RMS, L und R zusammen) + offsetDb.
    // Gilt nur, solange Verstärker-Lautstärke und Hörplatz gleich bleiben.
    struct Calibration
    {
        bool valid = false;   // false = noch nicht kalibriert
        float offsetDb = 0.0f;

        // Messtabelle: was der DSP ausgab und was das Mikrofon dabei maß (dB SPL = Mikrofon dBFS + micOffsetDb)
        bool hasTable = false;
        float levelDb = 0.0f; // Ausgangspegel L+R beim rosa Rauschen in dBFS
        float micDb = 0.0f;   // dabei am Mikrofon in dBFS
        float micOffsetDb = 0.0f;
        float bandLevelsDb[NUM_RTA_BANDS] = {}; // je Band: Pegel der Diagnose "nachher" (Mittel aus L und R) in dBFS
        float bandMicsDb[NUM_RTA_BANDS] = {};   // je Band: Mikrofon in dBFS
        bool hasRaws = false;
        float bandRaws[NUM_RTA_BANDS] = {};     // je Band: Rohwert der Diagnose "nachher" (Mittel aus L und R), nur zur Anzeige
    };
    const Calibration &getCalibration() const { return calibration; }
    void setCalibration(const Calibration &value) { calibration = value; }

    // Hörschwelle je Band der Diagnose in dB SPL (aus dem Hörtest, nur für die Anzeige)
    struct Hearing
    {
        bool valid = false;
        float thresholdsSpl[NUM_RTA_BANDS] = {};
    };
    const Hearing &getHearing() const { return hearing; }
    void setHearing(const Hearing &value) { hearing = value; }

private:
    bool eqDiagBypass = false;
    Calibration calibration;
    Hearing hearing;
    GlobalData(); // Konstruktor privat

    // Instanzen der verschachtelten Klassen
    Safeload safeload;
    Filter filters[NUM_FILTERS];
    Meter meter;
    Mute mute1;
    Gain gainPost;
    Gain gainPre;
    Limiter limiter;
    Compressor compressor;
};

// Einstellungen dauerhaft auf dem ESP32 speichern (NVS = interner Speicher, bleibt beim Flashen erhalten)
void settingsLoad();                       // beim Start: gespeicherte Werte in GlobalData laden
void settingsMarkChanged();                // nach jeder Änderung aufrufen (speichert verzögert)
void settingsLoop();                       // in loop(): verzögertes Speichern + Übertragung nach dem Start
void settingsApplyAllToDsp();              // alle Werte (erneut) an den DSP senden
void settingsReset();                      // Klang auf neutral: alles 0 dB bzw. aus, nur der Limiter bleibt an
void settingsToJson(JsonDocument &doc);    // aktueller Stand für den Befehl /settings

extern GlobalData *globalData; // Declare a pointer to the GlobalData class to access global data


#endif
