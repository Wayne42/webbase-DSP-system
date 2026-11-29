/****************************************************************************
 * Filename:    Webserver.cpp
 * Description: Webserver.cpp from webbase-DSP-system
 * Author:      Luca Echterhof
 * Year:        2025
 * License:     GPL-3.0 License
 ****************************************************************************/

#include "WebserverHandler.h"
#include "IO.h" // Include the My IO library to handle gloabl data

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
    httpServer.onNotFound(handleNotFound);                           // Route for handling 404 errors (page not found)
    httpServer.on("/mute", HTTP_POST, handleMute);                   // Route for handling POST requests to "/messages" --> Message from Client to Server
    // Routes for all filters: /filter1 ... /filterN and /bypassFilter1 ... /bypassFilterN
    for (uint8_t i = 0; i < NUM_FILTERS; i++)
    {
        const String filterNumber = String(i + 1);
        httpServer.on("/filter" + filterNumber, HTTP_POST, [i]()
                      { handleFilter(i); }); // POST from Client: freqN, gainN, qN
        httpServer.on("/bypassFilter" + filterNumber, HTTP_POST, [i]()
                      { handleFilterBypass(i); }); // POST from Client: bypassN
    }
    httpServer.on("/preGain", HTTP_POST, handlePreGain);
    httpServer.on("/postGain", HTTP_POST, handlePostGain);
    httpServer.on("/limiter", HTTP_POST, handleLimiter); // POST from Client: enabled (0/1), threshold (dBFS)
    httpServer.on("/compressor", HTTP_POST, handleCompressor); // compEnabled, expEnabled, expN, thrN, ratioN (N = 1...4)
    httpServer.on("/settings", HTTP_GET, handleGetSettings);   // gespeicherter Stand als JSON
    httpServer.on("/applyAll", HTTP_POST, handleApplyAll);     // alle Einstellungen erneut an den DSP senden
    httpServer.on("/diagBypass", HTTP_POST, handleDiagBypass); // Diagnose: eq, comp, exp, limiter (0/1), nicht gespeichert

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
void handleNotFound()
{

    Serial.print("Unbekannter Pfad: ");
    Serial.println(httpServer.uri());
    httpServer.send(404, "text/plain", "404 Not Found");
}
// Handle POST requests to "/mute" and update the mute value in the global data class
void handleMute()
{
    // Prüfe, ob der HTTP-Body Daten enthält
    if (httpServer.hasArg("mute"))
    {
        String postData = httpServer.arg("mute"); // Hole den POST-Body (Rohdaten)
        // Debug Prints
        // Serial.println("Data from Mute: " + postData); // Print the received data for debugging

        // Convert String to float
        uint8_t websiteDataMute1 = static_cast<uint8_t>(postData.toInt());

        // Flag Setzten und Daten schreiben in die Class
        auto *mute1 = globalData->getMute1Ptr(); // Pointer to the oszillator struct

        if (mute1 != nullptr) // Check if the pointer is not null
        {
            mute1->setMute(websiteDataMute1); // Set the mute values in the global data class
            mute1->setHasChanged(true);       // Set the flag for the oszillator
            settingsMarkChanged();            // dauerhaft speichern

            if (mute1->getMute() == 0)
            {
                httpServer.send(200, "text/plain", "Mute On"); // Send a 200 OK response with a plain text message "Mute On"
            }
            else if (mute1->getMute() == 1)
            {
                httpServer.send(200, "text/plain", "Mute Off"); // Send a 200 OK response with a plain text message "Mute Off"
            }
        }
        else
        {
            Serial.println("Fail: Mute-Pointer is null form handle Mute"); // Print error message if pointer is null
            httpServer.send(500, "text/plain", "Fehler: Mute pointer ist null");
        }
    }
    else
    {
        httpServer.send(400, "text/plain", "Fehler: Argument mute fehlt");
    }
}

// Response text with the current filter values
static String filterValuesText(const GlobalData::Filter &filter)
{
    return "Frequenz: " + String(filter.getFreq()) + " Gain: " + String(filter.getGain()) + " Q: " + String(filter.getQ());
}

// Handle POST requests to "/filterN" and update the filter values in the global data class
// index is 0-based, the website uses 1-based numbers (freq1, gain1, q1 ...)
void handleFilter(uint8_t index)
{
    const String filterNumber = String(index + 1);
    const String argFreq = "freq" + filterNumber;
    const String argGain = "gain" + filterNumber;
    const String argQ = "q" + filterNumber;

    if (!(httpServer.hasArg(argFreq) && httpServer.hasArg(argGain) && httpServer.hasArg(argQ))) // check if HTTP Body has Data
    {
        httpServer.send(400, "text/plain", "Fehler: Argumente für Filter" + filterNumber + " fehlen");
        Serial.println("Fail: Website Post Data für Filter" + filterNumber + " fehlt ");
        return;
    }

    auto *filter = globalData->getFilterPtr(index); // Pointer to the filter class

    if (filter == nullptr) // Check if the pointer is not null
    {
        httpServer.send(500, "text/plain", "Fehler: Filter" + filterNumber + " pointer ist null");
        Serial.println("Fail: Filter" + filterNumber + "-Pointer is null form handleFilter");
        return;
    }

    // Convert Strings and write the values to the global data class
    filter->setFreq(httpServer.arg(argFreq).toFloat());
    filter->setGain(httpServer.arg(argGain).toFloat());
    filter->setQ(httpServer.arg(argQ).toFloat());
    filter->setBypass(0);        // neue Werte heben den Bypass auf (wie in der Weboberfläche)
    filter->setHasChanged(true); // Set the Flag
    settingsMarkChanged();

    if (!filter->hasDSPAddresses())
    {
        httpServer.send(200, "text/plain", filterValuesText(*filter) + " (Filter" + filterNumber + " hat noch keine DSP-Adressen)");
        return;
    }
    httpServer.send(200, "text/plain", filterValuesText(*filter));
}

// Handle POST requests to "/bypassFilterN"
void handleFilterBypass(uint8_t index)
{
    const String filterNumber = String(index + 1);
    const String argBypass = "bypass" + filterNumber;

    if (!httpServer.hasArg(argBypass))
    {
        httpServer.send(400, "text/plain", "Fehler: Argument bypassed Filter " + filterNumber + " fehlt");
        return;
    }

    auto *filter = globalData->getFilterPtr(index); // Pointer to the Filter class

    if (filter == nullptr) // Check if the pointer is not null
    {
        httpServer.send(500, "text/plain", "Fehler: Filter" + filterNumber + " pointer ist null");
        Serial.println("Fail: Filter" + filterNumber + "-Pointer is null form handleFilterBypass");
        return;
    }

    filter->setBypass(static_cast<uint8_t>(httpServer.arg(argBypass).toInt())); // Set the Filter values in the global data class
    filter->setHasChangedBypassed(true);                                       // Set the flag for the Filter
    settingsMarkChanged();

    if (filter->getBypass() == 1)
    {
        httpServer.send(200, "text/plain", "Filter Bypassed");
    }
    else
    {
        httpServer.send(200, "text/plain", filterValuesText(*filter));
    }
}

void handlePreGain()
{

    if (httpServer.hasArg("preGain"))
    {
        String postData = httpServer.arg("preGain");
        float websiteDataGain = postData.toFloat();

        auto *gainPre = globalData->getGainPrePtr();
        if (gainPre != nullptr)
        {
            gainPre->setGaindB(websiteDataGain);
            gainPre->setHasChanged(true);
            settingsMarkChanged();

            httpServer.send(200, "text/plain", "Pre Gain: " + String(gainPre->getGaindB()) + "dB");
        }
        else
        {
            httpServer.send(500, "text/plain", "Fehler: GainPost pointer ist null");
            Serial.println("Fail: GainPre-Pointer is null form handle PreGain"); // Print error message if pointer is null
        }
    }
    else
    {
        httpServer.send(400, "text/plain", "Fehler: Argument postGain fehlt");
    }
}

void handlePostGain()
{
    if (httpServer.hasArg("postGain"))
    {
        String postData = httpServer.arg("postGain");
        float websiteDataGain = postData.toFloat();

        auto *gainPost = globalData->getGainPostPtr();
        if (gainPost != nullptr)
        {
            gainPost->setGaindB(websiteDataGain);
            gainPost->setHasChanged(true);
            settingsMarkChanged();

            httpServer.send(200, "text/plain", "Post Gain: " + String(gainPost->getGaindB()) + "dB");
        }
        else
        {
            httpServer.send(500, "text/plain", "Fehler: GainPost pointer ist null");
            Serial.println("Fail: GainPost-Pointer is null form handle PostGain");
        }
    }
    else
    {
        httpServer.send(400, "text/plain", "Fehler: Argument postGain fehlt");
    }
}

// Handle POST requests to "/limiter": enabled (0 = aus, 1 = an) und threshold (Grenze in dBFS)
void handleLimiter()
{
    if (!(httpServer.hasArg("enabled") && httpServer.hasArg("threshold")))
    {
        httpServer.send(400, "text/plain", "Fehler: Argument enabled oder threshold fehlt");
        return;
    }

    auto *limiter = globalData->getLimiterPtr();
    if (limiter == nullptr)
    {
        httpServer.send(500, "text/plain", "Fehler: Limiter pointer ist null");
        Serial.println("Fail: Limiter-Pointer is null form handleLimiter");
        return;
    }

    limiter->setEnabled(httpServer.arg("enabled").toInt() == 1);
    limiter->setThresholdDb(httpServer.arg("threshold").toFloat()); // wird auf -24 ... -3 dBFS begrenzt
    limiter->setHasChanged(true);
    settingsMarkChanged();

    if (limiter->getEnabled())
    {
        httpServer.send(200, "text/plain", "Limiter an, Grenze: " + String(limiter->getThresholdDb(), 1) + " dBFS");
    }
    else
    {
        httpServer.send(200, "text/plain", "Limiter aus");
    }
}

// Handle POST requests to "/compressor": compEnabled, expEnabled (0/1) und pro Band N = 1...4:
// expN (Expander-Schwelle dBFS), thrN (Kompressor-Schwelle dBFS), ratioN (x:1)
void handleCompressor()
{
    auto *comp = globalData->getCompressorPtr();
    if (comp == nullptr)
    {
        httpServer.send(500, "text/plain", "Fehler: Compressor pointer ist null");
        return;
    }

    for (uint8_t b = 0; b < GlobalData::Compressor::NUM_BANDS; b++)
    {
        const String n = String(b + 1);
        if (!(httpServer.hasArg("exp" + n) && httpServer.hasArg("thr" + n) && httpServer.hasArg("ratio" + n)))
        {
            httpServer.send(400, "text/plain", "Fehler: Werte für Band " + n + " fehlen");
            return;
        }
    }
    if (!(httpServer.hasArg("compEnabled") && httpServer.hasArg("expEnabled")))
    {
        httpServer.send(400, "text/plain", "Fehler: Argument compEnabled oder expEnabled fehlt");
        return;
    }

    comp->setCompEnabled(httpServer.arg("compEnabled").toInt() == 1);
    comp->setExpEnabled(httpServer.arg("expEnabled").toInt() == 1);
    for (uint8_t b = 0; b < GlobalData::Compressor::NUM_BANDS; b++)
    {
        const String n = String(b + 1);
        comp->setBand(b, httpServer.arg("exp" + n).toFloat(), httpServer.arg("thr" + n).toFloat(),
                      httpServer.arg("ratio" + n).toFloat()); // Werte werden begrenzt
    }
    comp->setHasChanged(true);
    settingsMarkChanged();

    httpServer.send(200, "text/plain",
                    String("Kompressor ") + (comp->getCompEnabled() ? "an" : "aus") +
                        ", Expander " + (comp->getExpEnabled() ? "an" : "aus"));
}

// Handle GET requests to "/settings": aktueller (gespeicherter) Stand als JSON
void handleGetSettings()
{
    JsonDocument doc;
    settingsToJson(doc);

    // Diagnose-Bypass mitschicken (gehört nicht zu den gespeicherten Einstellungen)
    JsonObject diag = doc["diagBypass"].to<JsonObject>();
    diag["eq"] = globalData->getEqDiagBypass();
    diag["comp"] = globalData->getCompressorPtr()->getDiagBypassComp();
    diag["exp"] = globalData->getCompressorPtr()->getDiagBypassExp();
    diag["limiter"] = globalData->getLimiterPtr()->getDiagBypass();

    // Mittenfrequenzen der Diagnose-Bänder, direkt aus dem DSP gelesen (zeigt auch, ob das Lesen per SPI klappt)
    float freqs[4][NUM_RTA_BANDS];
    globalData->getMeterPtr()->readRtaFrequencies(freqs);
    const char *blockNames[4] = {"preL", "preR", "postL", "postR"};
    JsonObject rtaFreqs = doc["rtaFreqs"].to<JsonObject>();
    for (uint8_t block = 0; block < 4; block++)
    {
        JsonArray arr = rtaFreqs[blockNames[block]].to<JsonArray>();
        for (uint8_t band = 0; band < NUM_RTA_BANDS; band++)
        {
            arr.add(roundf(freqs[block][band]));
        }
    }

    String json;
    serializeJson(doc, json);
    httpServer.send(200, "application/json", json);
}

// Handle POST requests to "/diagBypass": eq, comp, exp, limiter (0/1)
// Umgeht Komponenten vorübergehend für die Diagnose. Wird NICHT gespeichert, nach einem Neustart ist alles aktiv.
void handleDiagBypass()
{
    if (!(httpServer.hasArg("eq") && httpServer.hasArg("comp") && httpServer.hasArg("exp") && httpServer.hasArg("limiter")))
    {
        httpServer.send(400, "text/plain", "Fehler: Argumente eq, comp, exp, limiter fehlen");
        return;
    }
    const bool eq = httpServer.arg("eq").toInt() == 1;
    const bool comp = httpServer.arg("comp").toInt() == 1;
    const bool exp = httpServer.arg("exp").toInt() == 1;
    const bool lim = httpServer.arg("limiter").toInt() == 1;

    if (eq != globalData->getEqDiagBypass())
    {
        globalData->setEqDiagBypass(eq);
        for (uint8_t i = 0; i < NUM_FILTERS; i++)
        {
            globalData->getFilterPtr(i)->setHasChangedBypassed(true); // schreibt neutral bzw. die echten Werte
        }
    }

    auto *compressor = globalData->getCompressorPtr();
    if (comp != compressor->getDiagBypassComp() || exp != compressor->getDiagBypassExp())
    {
        compressor->setDiagBypassComp(comp);
        compressor->setDiagBypassExp(exp);
        compressor->setHasChanged(true);
    }

    auto *limiter = globalData->getLimiterPtr();
    if (lim != limiter->getDiagBypass())
    {
        limiter->setDiagBypass(lim);
        limiter->setHasChanged(true);
    }

    String bypassed;
    if (eq) bypassed += "EQ, ";
    if (comp) bypassed += "Kompressor, ";
    if (exp) bypassed += "Expander, ";
    if (lim) bypassed += "Limiter, ";
    if (bypassed.isEmpty())
    {
        httpServer.send(200, "text/plain", "Alles aktiv");
        return;
    }
    bypassed.remove(bypassed.length() - 2);
    httpServer.send(200, "text/plain", "Umgangen: " + bypassed);
}

// Handle POST requests to "/applyAll": alle Einstellungen erneut an den DSP senden
void handleApplyAll()
{
    settingsApplyAllToDsp();
    httpServer.send(200, "text/plain", "Alle Einstellungen an den DSP übertragen");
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
        String json = meter->getDataForWebsocket();
        webSocketServer.broadcastTXT(json.c_str());

        meter->setLastSend(millis());
    };
}