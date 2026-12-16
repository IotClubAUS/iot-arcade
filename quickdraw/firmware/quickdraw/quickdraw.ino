// ESP32 <-> laptop game link, newline-delimited text commands.
// USE_BLE 0: WiFi, laptop connects to esp32game.local:4210 (or the IP printed on Serial).
// USE_BLE 1: Bluetooth LE, laptop finds the device named "esp32game". No WiFi needed.
//
// Commands the laptop can send      Events the ESP32 sends back
//   PING            -> PONG             HELLO esp32game   (on connect)
//   LED ON | LED OFF | LED TOGGLE       BTN DOWN / BTN UP (button not armed)
//   GO   (arm reaction round)           HIT <ms>          (reaction time, timed on-chip)
//   RESET (disarm, LED off)             ERR <msg>

#ifndef USE_BLE
#define USE_BLE 1   // 1 = Bluetooth (needed for the website), 0 = WiFi
#endif

#if USE_BLE
#include <BLEDevice.h>
#include <BLEServer.h>
#include <BLEUtils.h>
#include <BLE2902.h>

// Nordic UART Service: a common "serial port over BLE" layout
#define SERVICE_UUID "6E400001-B5A3-F393-E0A9-E50E24DCCA9E"
#define RX_UUID      "6E400002-B5A3-F393-E0A9-E50E24DCCA9E"  // laptop -> ESP32
#define TX_UUID      "6E400003-B5A3-F393-E0A9-E50E24DCCA9E"  // ESP32 -> laptop
#else
#include <WiFi.h>
#include <ESPmDNS.h>
#include "secrets.h"  // copy secrets.example.h to secrets.h and fill it in

const char* SSID = WIFI_SSID;
const char* PASS = WIFI_PASS;
#endif

// Pins: classic ESP32 devkit -> LED 2, BOOT button 0
//       ESP32-C3 SuperMini   -> LED 8 (active-LOW), BOOT button 9
const int  LED_PIN        = 2;
const bool LED_ACTIVE_LOW = false;
const int  BTN_PIN        = 0;

#if USE_BLE
BLECharacteristic* txChar = nullptr;
QueueHandle_t rxQueue;              // bytes from the BLE task to loop()
volatile bool connected = false;
volatile bool dropped = false;
#else
const uint16_t PORT = 4210;
WiFiServer server(PORT);
WiFiClient client;
#endif

String line;
bool lastBtn = HIGH;
unsigned long lastChange = 0;
bool ledState = false;
bool armed = false;
unsigned long armedAt = 0;

void setLed(bool on) {
  ledState = on;
  digitalWrite(LED_PIN, (on ^ LED_ACTIVE_LOW) ? HIGH : LOW);
}

void send(const String& s) {
#if USE_BLE
  if (connected) {
    String out = s + "\n";
    for (unsigned int i = 0; i < out.length(); i += 20) {   // 20 bytes fits any BLE link
      String part = out.substring(i, i + 20);
      txChar->setValue((uint8_t*)part.c_str(), part.length());
      txChar->notify();
    }
  }
#else
  if (client && client.connected()) client.print(s + "\n");
#endif
  Serial.println("-> " + s);
}

void handle(String cmd) {
  cmd.trim();
  cmd.toUpperCase();
  Serial.println("<- " + cmd);
  if (cmd == "PING")            send("PONG");
#if USE_BLE
  // Over BLE the laptop says HELLO once it is listening; an earlier greeting would be lost
  else if (cmd == "HELLO")      { armed = false; setLed(false); send("HELLO esp32game"); }
#endif
  else if (cmd == "LED ON")     { setLed(true);  send("OK"); }
  else if (cmd == "LED OFF")    { setLed(false); send("OK"); }
  else if (cmd == "LED TOGGLE") { setLed(!ledState); send("OK"); }
  else if (cmd == "GO")         { setLed(true); armed = true; armedAt = millis(); }
  else if (cmd == "RESET")      { setLed(false); armed = false; send("OK"); }
  else if (cmd.length())        send("ERR unknown " + cmd);
}

void readChar(char ch) {
  if (ch == '\n') { handle(line); line = ""; }
  else if (ch != '\r' && line.length() < 120) line += ch;
}

#if USE_BLE
class ServerEvents : public BLEServerCallbacks {
  void onConnect(BLEServer*) override { connected = true; }
  void onDisconnect(BLEServer*) override { connected = false; dropped = true; }
};

class RxEvents : public BLECharacteristicCallbacks {
  void onWrite(BLECharacteristic* c) override {
    String v = c->getValue();
    for (unsigned int i = 0; i < v.length(); i++) {
      char ch = v[i];
      xQueueSend(rxQueue, &ch, 0);
    }
  }
};

void startLink() {
  rxQueue = xQueueCreate(256, sizeof(char));
  BLEDevice::init("esp32game");
  BLEServer* bleServer = BLEDevice::createServer();
  bleServer->setCallbacks(new ServerEvents());
  BLEService* service = bleServer->createService(SERVICE_UUID);
  txChar = service->createCharacteristic(TX_UUID, BLECharacteristic::PROPERTY_NOTIFY);
#if defined(CONFIG_BLUEDROID_ENABLED)
  txChar->addDescriptor(new BLE2902());   // NimBLE boards add this on their own
#endif
  BLECharacteristic* rxChar = service->createCharacteristic(
      RX_UUID, BLECharacteristic::PROPERTY_WRITE | BLECharacteristic::PROPERTY_WRITE_NR);
  rxChar->setCallbacks(new RxEvents());
  service->start();
  BLEAdvertising* adv = BLEDevice::getAdvertising();
  adv->addServiceUUID(SERVICE_UUID);
  adv->setScanResponse(true);
  BLEDevice::startAdvertising();
  Serial.println("Bluetooth ready: esp32game");
}

void pollLink() {
  if (dropped) {                      // laptop left: reset and become visible again
    dropped = false;
    armed = false;
    setLed(false);
    line = "";
    BLEDevice::startAdvertising();
  }
  char ch;
  while (xQueueReceive(rxQueue, &ch, 0) == pdTRUE) readChar(ch);
}
#else
void startLink() {
  WiFi.mode(WIFI_STA);
  WiFi.begin(SSID, PASS);
  Serial.print("Connecting");
  while (WiFi.status() != WL_CONNECTED) { delay(300); Serial.print("."); }
  Serial.printf("\nConnected. IP %s  port %u\n", WiFi.localIP().toString().c_str(), PORT);

  if (MDNS.begin("esp32game")) Serial.println("mDNS: esp32game.local");
  server.begin();
  server.setNoDelay(true);
}

void pollLink() {
  // Accept a new laptop connection (one client at a time)
  if (!client || !client.connected()) {
    WiFiClient c = server.available();   // on Arduino-ESP32 core 3.x you can use server.accept()
    if (c) {
      client = c;
      client.setNoDelay(true);
      armed = false;
      setLed(false);
      send("HELLO esp32game");
    }
  }

  // Read incoming commands line by line
  while (client && client.available()) readChar(client.read());
}
#endif

void setup() {
  Serial.begin(115200);
  pinMode(LED_PIN, OUTPUT);
  pinMode(BTN_PIN, INPUT_PULLUP);
  setLed(false);
  startLink();
}

void loop() {
  pollLink();

  // Button with simple debounce
  bool b = digitalRead(BTN_PIN);
  if (b != lastBtn && millis() - lastChange > 25) {
    lastChange = millis();
    lastBtn = b;
    if (b == LOW && armed) {
      armed = false;
      setLed(false);
      send("HIT " + String(millis() - armedAt));   // timed on the ESP32, so WiFi lag doesn't count
    } else {
      send(b == LOW ? "BTN DOWN" : "BTN UP");
    }
  }
}
