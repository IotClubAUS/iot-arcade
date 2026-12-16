// ESP32 <-> laptop game link, newline-delimited text commands.
// USE_BLE 0: WiFi, laptop connects to esp32game.local:4210 (or the IP printed on Serial).
// USE_BLE 1: Bluetooth LE, laptop finds the device named "esp32game". No WiFi needed.
//
// Commands the laptop can send      Events the ESP32 sends back
//   PING            -> PONG             HELLO esp32game   (on connect)
//   LED ON | LED OFF | LED TOGGLE       BTN DOWN / BTN UP (button not armed)
//   GO   (arm reaction round)           HIT <ms>          (reaction time, timed on-chip)
//   RESET (disarm, LED off)             ERR <msg>
//   SENSORS (start joystick + gyro)     STICK, then AX <x> <y> and FLICK
//
// Controls: KY-023 joystick (its click is the button) and MPU6050 gyro.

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

#include <Wire.h>

// Pins are picked from the board you select in the IDE
#if CONFIG_IDF_TARGET_ESP32C3
const int  LED_PIN        = 8;
const bool LED_ACTIVE_LOW = true;
const int  BTN_PIN        = 3;     // joystick SW
const int  JOY_X_PIN      = 0;     // joystick VRx
const int  JOY_Y_PIN      = 1;     // joystick VRy
const int  SDA_PIN        = 5;     // gyro SDA
const int  SCL_PIN        = 6;     // gyro SCL
#else
const int  LED_PIN        = 2;
const bool LED_ACTIVE_LOW = false;
const int  BTN_PIN        = 32;    // joystick SW
const int  JOY_X_PIN      = 34;    // joystick VRx
const int  JOY_Y_PIN      = 35;    // joystick VRy
const int  SDA_PIN        = 21;    // gyro SDA
const int  SCL_PIN        = 22;    // gyro SCL
#endif

// Gyro tuning. Change these if tilting moves the wrong way or feels off.
const int   GYRO_ADDR   = 0x68;
const float TILT_FULL   = 30;      // degrees of tilt for full speed
const bool  TILT_FLIP_X = false;
const bool  TILT_FLIP_Y = false;
const bool  TILT_SWAP   = false;   // true if left/right and up/down are exchanged
const float FLICK_DPS   = 220;     // how sharp a flick must be, degrees per second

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

void hit() {
  armed = false;
  setLed(false);
  send("HIT " + String(millis() - armedAt));   // timed on the ESP32, so link lag doesn't count
}

// ---------------------------------------------------------------- joystick and gyro
// Nothing is streamed until the website asks with SENSORS, so game.py is unaffected.
bool streaming = false;
bool hasStick = false, hasGyro = false;
int midX = 2048, midY = 2048;             // joystick rest position
float zeroX = 0, zeroY = 0;               // tilt rest position, in degrees
int sentX = 0, sentY = 0;
unsigned long lastSample = 0, lastSent = 0, lastFlick = 0;

void writeGyro(uint8_t reg, uint8_t value) {
  Wire.beginTransmission(GYRO_ADDR);
  Wire.write(reg);
  Wire.write(value);
  Wire.endTransmission();
}

// accel x y z, temperature, gyro x y z
bool readGyro(int16_t* v) {
  Wire.beginTransmission(GYRO_ADDR);
  Wire.write(0x3B);
  if (Wire.endTransmission(false) != 0) return false;
  if (Wire.requestFrom((uint8_t)GYRO_ADDR, (uint8_t)14) != 14) return false;
  for (int i = 0; i < 7; i++) {
    int hi = Wire.read();
    v[i] = (int16_t)((hi << 8) | Wire.read());
  }
  return true;
}

void tiltAngles(const int16_t* v, float& x, float& y) {
  x = -atan2f(v[0], v[2]) * 180 / PI;
  y =  atan2f(v[1], v[2]) * 180 / PI;
}

void startSensors() {
  Wire.begin(SDA_PIN, SCL_PIN);
  Wire.setTimeOut(20);
  Wire.beginTransmission(GYRO_ADDR);
  hasGyro = Wire.endTransmission() == 0;
  if (hasGyro) {
    writeGyro(0x6B, 0);       // wake up
    writeGyro(0x1B, 0x08);    // gyro range 500 degrees per second
  }
  Serial.println(hasGyro ? "Gyro found" : "No gyro (check SDA and SCL)");
}

// remember how the stick and board are resting right now
void calibrate() {
  midX = analogRead(JOY_X_PIN);
  midY = analogRead(JOY_Y_PIN);
  // a stick at rest reads near the middle; anything else means it is not wired
  hasStick = midX > 1000 && midX < 3100 && midY > 1000 && midY < 3100;
  int16_t v[7];
  if (hasGyro && readGyro(v)) tiltAngles(v, zeroX, zeroY);
  sentX = sentY = 0;
}

// -100..100 with a dead zone in the middle
int shape(float value) {
  int n = constrain((int)(value * 100), -100, 100);
  return abs(n) < 12 ? 0 : n;
}

void pollSensors() {
  if (!streaming || millis() - lastSample < 20) return;
  lastSample = millis();
  int x = 0, y = 0;
  if (hasStick) {
    x = shape((analogRead(JOY_X_PIN) - midX) / 1700.0f);
    y = shape((analogRead(JOY_Y_PIN) - midY) / 1700.0f);
  }
  int16_t v[7];
  if (hasGyro && readGyro(v)) {
    float ax, ay;
    tiltAngles(v, ax, ay);
    ax = (ax - zeroX) / TILT_FULL;
    ay = (ay - zeroY) / TILT_FULL;
    if (TILT_SWAP) { float t = ax; ax = ay; ay = t; }
    int tx = shape(TILT_FLIP_X ? -ax : ax);
    int ty = shape(TILT_FLIP_Y ? -ay : ay);
    if (abs(tx) > abs(x)) x = tx;     // whichever is pushed further wins
    if (abs(ty) > abs(y)) y = ty;

    float gx = v[4] / 65.5f, gy = v[5] / 65.5f, gz = v[6] / 65.5f;
    if (sqrtf(gx * gx + gy * gy + gz * gz) > FLICK_DPS && millis() - lastFlick > 400) {
      lastFlick = millis();
      if (armed) hit();               // a flick draws, timed on the chip like a click
      else send("FLICK");
    }
  }
  bool moved = abs(x - sentX) >= 5 || abs(y - sentY) >= 5 || ((!x && !y) && (sentX || sentY));
  if (moved && millis() - lastSent >= 50) {
    lastSent = millis();
    sentX = x;
    sentY = y;
    send("AX " + String(x) + " " + String(y));
  }
}

void handle(String cmd) {
  cmd.trim();
  cmd.toUpperCase();
  Serial.println("<- " + cmd);
  if (cmd == "PING")            send("PONG");
  else if (cmd == "SENSORS") {
    calibrate();
    streaming = hasStick || hasGyro;
    send(streaming ? "STICK" : "ERR no joystick or gyro");
  }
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
    streaming = false;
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
      streaming = false;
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
  startSensors();
  startLink();
}

void loop() {
  pollLink();
  pollSensors();

  // Button with simple debounce
  bool b = digitalRead(BTN_PIN);
  if (b != lastBtn && millis() - lastChange > 25) {
    lastChange = millis();
    lastBtn = b;
    if (b == LOW && armed) {
      hit();
    } else {
      send(b == LOW ? "BTN DOWN" : "BTN UP");
    }
  }
}
