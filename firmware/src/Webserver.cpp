/****************************************************************************
 * Filename:    Webserver.cpp
 * Description: Webserver.cpp from webbase-DSP-system
 * Author:      Luca Echterhof
 * Year:        2025
 * License:     GPL-3.0 License
 ****************************************************************************/

#include "WebserverHandler.h"
#include "IO.h" // Include the My IO library to handle gloabl data
#include "Api.h"
#include "BleHandler.h"

// Argumente eines HTTP-Requests (Formularfelder) für apiHandle()
class HttpApiArgs : public ApiArgs
{
public:
    bool has(const String &key) const override { return httpServer.hasArg(key); }
    String get(const String &key) const override { return httpServer.arg(key); }
};

// create Webservers object with port number
WebServer httpServer(HTTP_PORT);
WebSocketsServer webSocketServer(SOCKET_PORT);

void setupWebSocketServer(void)
{
    webSocketServer.begin();
    webSocketServer.onEvent(webSocketEvent);
    Serial.println("WebSocket is running");
}

// Define the paths for the HTML, CSS, and JS files
void setupHTTPWebServer(void)
{
    // Define Server Routes
    httpServer.on("/", HTTP_GET, handleRootHTML);                    // Route for the main page GET request
    httpServer.on("/main.css", HTTP_GET, handleRootCSS);             // Route for the CSS file GET request
    httpServer.on("/app.js", HTTP_GET, handleRootJS);                // Route for the JS file GET request
    httpServer.on("/hoertest.html", HTTP_GET, []()
                  { serveFile(PATH_HTML_HEARINGTEST, "text/html"); });          // Hearing test page
    httpServer.on("/hoertest.js", HTTP_GET, []()
                  { serveFile(PATH_JS_HEARINGTEST, "application/javascript"); }); // Hearing test JS
    httpServer.on("/transport.js", HTTP_GET, []()
                  { serveFile(PATH_JS_TRANSPORT, "application/javascript"); }); // WLAN/Bluetooth-Übertragung
    httpServer.onNotFound(handleNotFound);                           // Route for handling 404 errors (page not found)

    // Alle Befehle (Mute, Filter, Gains, Limiter, Kompressor, Einstellungen, Diagnose) laufen über apiHandle(),
    // dieselbe Funktion nutzt auch Bluetooth (BleHandler.cpp). Liste der Pfade: apiRoutes() in Api.cpp.
    ApiRoute routes[40];
    const size_t routeCount = apiRoutes(routes, 40);
    for (size_t i = 0; i < routeCount; i++)
    {
        const String path = routes[i].path;
        httpServer.on(path, routes[i].isGet ? HTTP_GET : HTTP_POST, [path]()
                      {
                          HttpApiArgs args;
                          ApiResult result = apiHandle(path, args);
                          httpServer.send(result.status, result.isJson ? "application/json" : "text/plain", result.body); });
    }

    httpServer.begin(); // Start the httpServer
    // Debbug Print
    Serial.println("Webserver is running");
}

// Stream a file from SPIFFS to the client
void serveFile(const char *path, const char *contentType)
{
    File file = SPIFFS.open(path, "r");

    if (!file || file.isDirectory())
    {
        httpServer.send(404, "text/plain", String("File not found: ") + path);
        return;
    }

    size_t deliveredBytes = httpServer.streamFile(file, contentType, 200);
    file.close();

    if (deliveredBytes == 0)
    {
        Serial.println(String("Fehler: Datei ") + path + " konnte nicht gesendet werden.");
    }
}

// Handle the root path ("/") and send the HTML file to the client
void handleRootHTML()
{
    File HTMLIndex = SPIFFS.open(PATH_HTML_INDEX, "r");

    if (!HTMLIndex || HTMLIndex.isDirectory())
    {
        httpServer.send(404, "text/plain", "File HTML Index not found");
        return;
    }

    size_t delivertBytes = httpServer.streamFile(HTMLIndex, "text/html", 200);
    HTMLIndex.close();

    if (delivertBytes == 0)
    {
        Serial.println("Fehler: Datei HTML Index konnte nicht gesendet werden.");
        httpServer.send(500, "text/plain", "Internal Server Error");
    }

    /*  // Get the HTML file from SPIFFS and send it to the client
     std::unique_ptr<char[]> data = fileHandlerReadSPIFFS(PATH_HTML_INDEX);

     if (data.get()) // Check if the data is not null
     {
         // hier fehlt die Server Nachricht

         httpServer.send(200, "text/html", data.get()); // Send the HTML file to the client with a 200 OK status and content type "text/html"

         // Serial.println("Succes HTML");
     }
     else

         return; */
}

// Handle the CSS file request and send it to the client
void handleRootCSS()
{

    File CSSMain = SPIFFS.open(PATH_CSS_MAIN, "r");

    if (!CSSMain || CSSMain.isDirectory())
    {
        httpServer.send(404, "text/plain", "File Main CSS not found");
        return;
    }

    size_t delivertBytes = httpServer.streamFile(CSSMain, "text/css", 200);
    CSSMain.close();

    if (delivertBytes == 0)
    {
        Serial.println("Fehler: Datei CSS Main konnte nicht gesendet werden.");
        httpServer.send(500, "text/plain", "Internal Server Error");
    }

    /*
    // Get the CSS file from SPIFFS and send it to the client
     std::unique_ptr<char[]> data = fileHandlerReadSPIFFS(PATH_CSS_MAIN);

    if (data.get()) // Check if the data is not null
    {
        // Send the CSS file to the client with a 200 OK status and content type "text/css"
        httpServer.send(200, "text/css", data.get());

        // Serial.println("Succes CSS");
    }
    else

        return; */
}

// Handle the JS file request and send it to the client
void handleRootJS()
{

    File JSRoot = SPIFFS.open(PATH_JS_APP, "r");

    if (!JSRoot || JSRoot.isDirectory())
    {
        httpServer.send(404, "text/plain", "File JS Root not found");
        return;
    }

    size_t delivertBytes = httpServer.streamFile(JSRoot, "application/javascript", 200);
    JSRoot.close();

    if (delivertBytes == 0)
    {
        Serial.println("Fehler: Datei JS Root konnte nicht gesendet werden.");
        httpServer.send(500, "text/plain", "Internal Server Error");
    }

    /*
       // Get the JS file from SPIFFS and send it to the client
       std::unique_ptr<char[]> data = fileHandlerReadSPIFFS(PATH_JS_APP);

       if (data.get()) // Check if the data is not null
       {

           httpServer.send(200, "application/javascript", data.get()); // Send the JS file to the client with a 200 OK status and content type "application/javascript"

           // Serial.println("Succes JS");
       }
       else

           return; */
}

// Handle 404 errors (page not found) and send a response to the client
// Content-Type anhand der Dateiendung
static const char *contentTypeFor(const String &path)
{
    if (path.endsWith(".html")) return "text/html";
    if (path.endsWith(".css")) return "text/css";
    if (path.endsWith(".js")) return "application/javascript";
    if (path.endsWith(".png")) return "image/png";
    if (path.endsWith(".webmanifest")) return "application/manifest+json";
    return "application/octet-stream";
}

// Weitere Dateien der Weboberfläche (Icons, Manifest) direkt aus dem Dateisystem ausliefern,
// sonst 404. config.json enthält das WLAN-Passwort und wird nie ausgeliefert.
void handleNotFound()
{
    const String uri = httpServer.uri();
    if (httpServer.method() == HTTP_GET && !uri.endsWith(".json") && uri.indexOf("..") < 0 && SPIFFS.exists(uri))
    {
        serveFile(uri.c_str(), contentTypeFor(uri));
        return;
    }

    Serial.print("Unbekannter Pfad: ");
    Serial.println(uri);
    httpServer.send(404, "text/plain", "404 Not Found");
}
void webSocketEvent(uint8_t num, WStype_t type, uint8_t *payload, size_t length)
{
    switch (type)
    {
    case WStype_DISCONNECTED:
        Serial.printf("[%u] Disconnected!\n", num);
        break;
    case WStype_CONNECTED:
    {
        IPAddress ip = webSocketServer.remoteIP(num);
        Serial.printf("[%u] Connected from %d.%d.%d.%d url: %s\n", num, ip[0], ip[1], ip[2], ip[3], payload);

        // send message to client
        webSocketServer.sendTXT(num, "Connected");
    }
    break;
    case WStype_TEXT:
        Serial.printf("[%u] get Text: %s\n", num, payload);

        // send message to client
        // webSocket.sendTXT(num, "message here");

        // send data to all connected clients
        // webSocket.broadcastTXT("message here");
        break;
    case WStype_BIN:
        Serial.printf("[%u] get binary length: %u\n", num, length);
        // hexdump(payload, length);

        // send message to client
        // webSocket.sendBIN(num, payload, length);
        break;
    case WStype_ERROR:
    case WStype_FRAGMENT_TEXT_START:
    case WStype_FRAGMENT_BIN_START:
    case WStype_FRAGMENT:
    case WStype_FRAGMENT_FIN:
        break;
    }
}

void webSocketsendMeter()
{

    auto *meter = globalData->getMeterPtr();

    if (meter == nullptr)
    {
        // Client bekommt davon nichts mit
        Serial.print("MeterPointer was null from webSocketsendMeter");
        return;
    }

    if (millis() - meter->getLastSend() > meter->getsendIntervall())
    {
        meter->setLastSend(millis());

        // Nur messen, wenn jemand zuhört (WLAN-WebSocket oder Bluetooth)
        const bool wifiListener = webSocketServer.connectedClients() > 0;
        const bool bleListener = bleMeterSubscribed();
        if (!wifiListener && !bleListener)
        {
            return;
        }

        meter->refresh(); // einmal aus dem DSP lesen, dann an beide Wege verteilen
        if (wifiListener)
        {
            String json = meter->getJson();
            webSocketServer.broadcastTXT(json.c_str());
        }
        if (bleListener)
        {
            uint8_t binary[GlobalData::Meter::BINARY_SIZE];
            const size_t length = meter->getBinary(binary, sizeof(binary));
            bleSendMeter(binary, length);
        }
    }
}