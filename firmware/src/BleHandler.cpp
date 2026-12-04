/****************************************************************************
 * Filename:    BleHandler.cpp
 * Description: Steuerung per Bluetooth Low Energy (NimBLE), Protokoll siehe BleHandler.h
 * License:     GPL-3.0 License
 *
 * Die NimBLE-Callbacks laufen in einem eigenen Task. Damit nicht zwei Tasks gleichzeitig
 * per SPI auf den DSP zugreifen, legen sie Befehle nur in eine Warteschlange;
 * ausgeführt werden sie in bleLoop() aus loop().
 ****************************************************************************/

#include "BleHandler.h"
#include <NimBLEDevice.h>
#include <ArduinoJson.h>
#include "Api.h"
#include "IO.h"
#include "TestSignal.h"

static const size_t MAX_COMMAND_LENGTH = 512;
static const uint8_t COMMAND_QUEUE_LENGTH = 4;

struct BleCommand
{
    uint16_t length;
    char data[MAX_COMMAND_LENGTH + 1];
};

static NimBLEServer *bleServer = nullptr;
static NimBLECharacteristic *cmdCharacteristic = nullptr;
static NimBLECharacteristic *respCharacteristic = nullptr;
static NimBLECharacteristic *meterCharacteristic = nullptr;
static QueueHandle_t commandQueue = nullptr;
static volatile bool deviceDisconnected = false; // in bleLoop() auswerten (hier kein SPI!)
static volatile uint16_t currentMtu = 23; // Standard-MTU, wird beim Verbinden meist erhöht

// -------------------------------------
// Callbacks (laufen im NimBLE-Task)
// -------------------------------------
class ServerCallbacks : public NimBLEServerCallbacks
{
    void onConnect(NimBLEServer *server, ble_gap_conn_desc *desc) override
    {
        currentMtu = 23;
        Serial.printf("[BLE] Gerät verbunden (%u verbunden)\n", server->getConnectedCount());
        // Weiter sichtbar bleiben, damit sich weitere Geräte verbinden können (z. B. wenn ein
        // gekoppeltes Handy die Verbindung im Hintergrund hält). NimBLE erlaubt bis zu 3.
        NimBLEDevice::startAdvertising();
    }

    void onDisconnect(NimBLEServer *server) override
    {
        currentMtu = 23;
        deviceDisconnected = true;
        Serial.println("[BLE] Gerät getrennt, wieder sichtbar");
        NimBLEDevice::startAdvertising();
    }

    void onMTUChange(uint16_t mtu, ble_gap_conn_desc *desc) override
    {
        currentMtu = mtu;
        Serial.printf("[BLE] MTU %u\n", mtu);
    }

    uint32_t onPassKeyRequest() override
    {
        return BLE_PASSKEY;
    }

    void onAuthenticationComplete(ble_gap_conn_desc *desc) override
    {
        if (!desc->sec_state.encrypted)
        {
            Serial.println("[BLE] Kopplung fehlgeschlagen, Verbindung wird getrennt");
            NimBLEDevice::getServer()->disconnect(desc->conn_handle);
            return;
        }
        Serial.println("[BLE] Gekoppelt");
    }
};

class CommandCallbacks : public NimBLECharacteristicCallbacks
{
    void onWrite(NimBLECharacteristic *characteristic) override
    {
        static BleCommand command; // statisch: nicht auf dem kleinen Stack des NimBLE-Tasks
        const std::string value = characteristic->getValue();
        if (value.empty() || value.size() > MAX_COMMAND_LENGTH)
        {
            Serial.println("[BLE] Befehl leer oder zu lang (max. 512 Bytes)");
            return;
        }
        command.length = value.size();
        memcpy(command.data, value.data(), value.size());
        command.data[value.size()] = '\0';
        if (xQueueSend(commandQueue, &command, 0) != pdTRUE)
        {
            Serial.println("[BLE] Warteschlange voll, Befehl verworfen");
        }
    }
};

// -------------------------------------
// Senden in Stücken (Notification <= MTU - 3 Bytes, 1 Byte Kopf)
// -------------------------------------
static void notifyChunked(NimBLECharacteristic *characteristic, const uint8_t *data, size_t length)
{
    const size_t payloadPerChunk = max<int>(20, (int)currentMtu - 3 - 1);
    static uint8_t chunk[512];
    const size_t chunkPayload = min(payloadPerChunk, sizeof(chunk) - 1);

    size_t offset = 0;
    uint8_t sequence = 0;
    do
    {
        const size_t count = min(chunkPayload, length - offset);
        const bool first = offset == 0;
        const bool last = offset + count >= length;
        chunk[0] = (sequence & 0x3F) | (first ? 0x40 : 0x00) | (last ? 0x80 : 0x00);
        memcpy(chunk + 1, data + offset, count);
        characteristic->setValue(chunk, count + 1);
        characteristic->notify();
        offset += count;
        sequence++;
        if (!last)
        {
            delay(4); // dem BLE-Stack Zeit lassen, sonst gehen bei vielen Stücken Puffer aus
        }
    } while (offset < length);
}

static void sendResponse(int id, const ApiResult &result)
{
    String message;
    if (result.isJson)
    {
        // body ist bereits gültiges JSON -> direkt einbetten
        message = "{\"id\":" + String(id) + ",\"status\":" + String(result.status) + ",\"json\":" + result.body + "}";
    }
    else
    {
        JsonDocument doc;
        doc["id"] = id;
        doc["status"] = result.status;
        doc["text"] = result.body;
        serializeJson(doc, message);
    }
    notifyChunked(respCharacteristic, reinterpret_cast<const uint8_t *>(message.c_str()), message.length());
}

// Messwerte (Pegel + Diagnose) alle 250 ms senden, aber nur, wenn ein Gerät sie abonniert hat.
// Ohne Abo wird der DSP gar nicht abgefragt.
static void bleMeterLoop()
{
    auto *meter = globalData->getMeterPtr();
    if (millis() - meter->getLastSend() < meter->getsendIntervall())
    {
        return;
    }
    meter->setLastSend(millis());

    if (meterCharacteristic == nullptr || meterCharacteristic->getSubscribedCount() == 0)
    {
        return;
    }
    meter->refresh(); // einmal aus dem DSP lesen
    uint8_t binary[GlobalData::Meter::BINARY_SIZE];
    const size_t length = meter->getBinary(binary, sizeof(binary));
    notifyChunked(meterCharacteristic, binary, length);
}

// -------------------------------------
// Öffentliche Funktionen
// -------------------------------------
void setupBle()
{
    commandQueue = xQueueCreate(COMMAND_QUEUE_LENGTH, sizeof(BleCommand));

    NimBLEDevice::init(BLE_DEVICE_NAME);
    NimBLEDevice::setMTU(247); // größere Stücke, falls das Handy mitmacht

#if BLE_REQUIRE_PAIRING
    NimBLEDevice::setSecurityAuth(true, true, true); // Bonding, Schutz gegen Mithören (MITM), Secure Connections
    NimBLEDevice::setSecurityPasskey(BLE_PASSKEY);
    NimBLEDevice::setSecurityIOCap(BLE_HS_IO_DISPLAY_ONLY); // ESP "zeigt" die feste PIN, das Handy fragt sie ab
    const uint32_t commandProperties = NIMBLE_PROPERTY::WRITE | NIMBLE_PROPERTY::WRITE_ENC | NIMBLE_PROPERTY::WRITE_AUTHEN;
#else
    const uint32_t commandProperties = NIMBLE_PROPERTY::WRITE;
#endif

    bleServer = NimBLEDevice::createServer();
    bleServer->setCallbacks(new ServerCallbacks());

    NimBLEService *service = bleServer->createService(BLE_SERVICE_UUID);
    cmdCharacteristic = service->createCharacteristic(BLE_CMD_UUID, commandProperties, MAX_COMMAND_LENGTH);
    cmdCharacteristic->setCallbacks(new CommandCallbacks());
    respCharacteristic = service->createCharacteristic(BLE_RESP_UUID, NIMBLE_PROPERTY::NOTIFY);
    meterCharacteristic = service->createCharacteristic(BLE_METER_UUID, NIMBLE_PROPERTY::NOTIFY);
    service->start();

    NimBLEAdvertising *advertising = NimBLEDevice::getAdvertising();
    advertising->addServiceUUID(BLE_SERVICE_UUID);
    advertising->setScanResponse(true); // Name im Scan-Response, Service-UUID im Advertising
    advertising->start();

    Serial.printf("[BLE] Bereit als \"%s\"%s\n", BLE_DEVICE_NAME,
                  BLE_REQUIRE_PAIRING ? " (Kopplung mit PIN)" : " (ohne Kopplung!)");
}

void bleLoop()
{
    if (deviceDisconnected)
    {
        deviceDisconnected = false;
        testSignalStop(); // niemand kann den Ton mehr abschalten
    }

    static BleCommand command;
    while (commandQueue != nullptr && xQueueReceive(commandQueue, &command, 0) == pdTRUE)
    {
        JsonDocument request;
        const DeserializationError error = deserializeJson(request, command.data, command.length);
        if (error)
        {
            sendResponse(-1, ApiResult(400, String("Fehler: Befehl ist kein gültiges JSON (") + error.c_str() + ")"));
            continue;
        }
        const int id = request["id"] | -1;
        const String path = request["path"] | "";
        ApiArgs args(request["args"].as<JsonObjectConst>());

        const ApiResult result = apiHandle(path, args);
        Serial.printf("[BLE] %s -> %d\n", path.c_str(), result.status);
        sendResponse(id, result);
    }

    bleMeterLoop();
}

