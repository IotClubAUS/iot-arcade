/*
 * AUS IoT Club — Unified ESP32 Arcade Firmware (ALL games, ONE BLE connection)
 * ===========================================================================
 * Works with https://iot.openexplorer.xyz — connect ONCE as "esp32game".
 * Whenever you select a game on the website, the site automatically sends:
 *   MODE menu | quickdraw | lantern | nova | chomp | spraywall | circle | whack | pong | gallery
 * so the ESP32 always knows which game is active.
 *
 * Supported hardware (auto-detected — use as little or as much as you have):
 *   1. Minimal (zero wiring): built-in BOOT button (GPIO0 on classic / GPIO9 on C3)
 *      + built-in LED (GPIO2 on classic / GPIO8 active-LOW on C3).
 *   2. Recommended (no camera needed for ANY game!):
 *        - KY-023 joystick -> 3V3, GND, VRx, VRy, SW
 *        - MPU6050 gyro    -> 3V3, GND, SDA, SCL (optional, tilt + flick)
 *   3. Optional Spray extras:
 *        - External spray button -> GPIO26 to GND (classic) — works alongside SW/BOOT
 *        - External red tracking LED -> GPIO25 (+ resistor to GND, classic) for webcam mode
 *
 * Pinout:
 *   Classic ESP32 DevKit:
 *     LED_PIN=2  EXT_LED_PIN=25  BTN_PIN=32 (joy SW)  ALT_BTN_PIN=26  MY_BOOT_PIN=0
 *     JOY_X_PIN=34  JOY_Y_PIN=35  SDA_PIN=21  SCL_PIN=22
 *   ESP32-C3 SuperMini:
 *     LED_PIN=8 (active LOW)  EXT_LED_PIN=-1  BTN_PIN=3 (joy SW)  ALT_BTN_PIN=-1  MY_BOOT_PIN=9
 *     JOY_X_PIN=0  JOY_Y_PIN=1  SDA_PIN=5  SCL_PIN=6
 *
 * Commands from website (newline-delimited over BLE Nordic UART):
 *   HELLO           -> HELLO esp32game
 *   PING            -> PONG
 *   STATUS          -> STATUS mode=<m> stick=<0|1> gyro=<0|1> led=<0|1>
 *   SENSORS         -> calibrates stick/gyro, replies STICK (or ERR no joystick or gyro)
 *   MODE <name>     -> sets active game mode, replies MODE <name>
 *   GO              -> arms Quickdraw on-chip reaction timer (LED ON)
 *   RESET           -> disarms Quickdraw (LED OFF)
 *   LED ON|OFF|TOGGLE -> manual LED control
 *
 * Events sent to website:
 *   BTN DOWN / BTN UP    -> press/release (menu nav, hop, pulse, spray/hit/paddle trigger)
 *   HIT <ms>             -> Quickdraw reaction time measured on-chip
 *   AX <x> <y>           -> -100..100 steering axes. Capy Hop, Pong, Circle and Spray Wall use
 *                           the gyro tilt (joystick too in Circle); the rest, Whack and the menus use the joystick
 *   JOY <x> <y>          -> where the joystick is pushed, -100..100, apart from the tilt (for the on-screen readout)
 *   TILT <x> <y>         -> where the board is tilted, -100..100 (-y = up). The menus pick a button from it
 *   JERK <1..100>        -> Capy Hop only: a quick jerk of the board, bigger number = bigger hop
 *   FLICK                -> sharp gyro flick (tilt games only)
 *
 * Wired: plug the USB cable in, close the Serial Monitor and press USB in the website's top bar.
 *   The same lines go over Serial at 115200 baud, no Bluetooth needed.
 *
 * Arduino IDE:
 *   - Board: "ESP32 Dev Module" (or "ESP32C3 Dev Module" with USB CDC On Boot)
 *   - Core: esp32 by Espressif Systems (no extra libraries needed)
 *   - Do NOT pair in OS Bluetooth settings — connect via the website's "Connect ESP32" button
 *     in Chrome or Edge.
 */

#include <BLEDevice.h>
#include <BLEServer.h>
#include <BLEUtils.h>
#include <BLE2902.h>
#include <Wire.h>

#define DEVICE_NAME   "esp32game"
#define SERVICE_UUID  "6E400001-B5A3-F393-E0A9-E50E24DCCA9E"
#define RX_UUID       "6E400002-B5A3-F393-E0A9-E50E24DCCA9E"  // laptop -> ESP32
#define TX_UUID       "6E400003-B5A3-F393-E0A9-E50E24DCCA9E"  // ESP32 -> laptop

// Pins selected automatically from the board chosen in Arduino IDE
#if CONFIG_IDF_TARGET_ESP32C3
const int  LED_PIN        = 8;
const bool LED_ACTIVE_LOW = true;
const int  EXT_LED_PIN    = -1;    // set a GPIO if you wire an external tracking LED
const int  BTN_PIN        = 3;     // joystick SW
const int  ALT_BTN_PIN    = -1;    // optional external arcade button
const int  MY_BOOT_PIN       = 9;     // built-in BOOT button fallback
const int  JOY_X_PIN      = 0;     // joystick VRx
const int  JOY_Y_PIN      = 1;     // joystick VRy
const int  SDA_PIN        = 5;     // gyro SDA
const int  SCL_PIN        = 6;     // gyro SCL
#else
const int  LED_PIN        = 2;     // built-in blue LED
const bool LED_ACTIVE_LOW = false;
const int  EXT_LED_PIN    = 25;    // optional external red LED (+ resistor -> GND)
const int  BTN_PIN        = 32;    // joystick SW
const int  ALT_BTN_PIN    = 26;    // optional external arcade/spray button -> GND
const int  MY_BOOT_PIN       = 0;     // built-in BOOT button fallback (avoid holding at reset)
const int  JOY_X_PIN      = 34;    // joystick VRx
const int  JOY_Y_PIN      = 35;    // joystick VRy
const int  SDA_PIN        = 21;    // gyro SDA
const int  SCL_PIN        = 22;    // gyro SCL
#endif

// Gyro tuning — flip if tilting moves the wrong way
const int   GYRO_ADDR   = 0x68;
const float TILT_FULL   = 30.0f;   // degrees of tilt for full speed
const bool  TILT_FLIP_X = true;
const bool  TILT_FLIP_Y = false;
// TILT_FLIP_X is on and TILT_FLIP_Y is off. If one axis comes out reversed, flip just that TILT_FLIP_ setting.
// The corner readout in the website shows the stick/tilt dot, so you can see which way each axis moves.
const bool  TILT_SWAP   = true;
const int   TILT_TURNS_CW = 1;     // turn the tilt directions this many quarter turns clockwise (0 to 3)
// Bump this whenever the sketch changes in a way the website depends on (the site warns if the board is older)
const int   FW_REV     = 9;

const float JERK_RATE  = 3.5f;    // tilt units per second (1 unit = TILT_FULL degrees) that counts as a jerk
const float JERK_FULL  = 12.0f;    // a jerk this fast gives the biggest hop
const float FLICK_DPS   = 220.0f;  // deg/s threshold for flick

// ---------------------------------------------------------------- state
BLECharacteristic* txChar = nullptr;
QueueHandle_t rxQueue;
volatile bool connected = false;
volatile bool dropped = false;

String line;
String currentMode = "menu";

bool ledState = false;
bool armed = false;
unsigned long armedAt = 0;

bool lastBtnPressed = false;
unsigned long lastBtnChange = 0;
unsigned long lastBlinkMs = 0;
bool blinkState = false;
unsigned long flashUntil = 0;

bool streaming = false;
bool hasStick = false, hasGyro = false;
int midX = 2048, midY = 2048;
float zeroX = 0, zeroY = 0;
int sentX = 0, sentY = 0;
int sentTiltX = 0, sentTiltY = 0, sentJoyX = 0, sentJoyY = 0;
unsigned long lastTiltSent = 0, lastJoySent = 0;
// USB cable link: the website talks to the same protocol over Serial (Web Serial) and pings every second
bool usb = false;
unsigned long lastUsb = 0;
String usbLine;
bool linked() { return connected || usb; }

unsigned long lastSample = 0, lastSent = 0, lastFlick = 0, lastJerk = 0, prevTiltAt = 0;
float prevTiltY = 0;

// ---------------------------------------------------------------- helpers
void writeLed(bool on) {
  ledState = on;
  digitalWrite(LED_PIN, (on ^ LED_ACTIVE_LOW) ? HIGH : LOW);
  if (EXT_LED_PIN >= 0) digitalWrite(EXT_LED_PIN, on ? HIGH : LOW);
}

void send(const String& s) {
  if (connected && txChar) {
    String out = s + "\n";
    for (unsigned int i = 0; i < out.length(); i += 20) {
      String part = out.substring(i, i + 20);
      txChar->setValue((uint8_t*)part.c_str(), part.length());
      txChar->notify();
    }
  }
  if (usb) Serial.println(s);   // the website reads these lines as they are
  else Serial.println("-> " + s);
}

bool isSprayMode() {
  return currentMode == "spraywall" || currentMode == "circle" ||
         currentMode == "whack" || currentMode == "pong";
}

bool readAnyButton() {
  if (BTN_PIN >= 0 && digitalRead(BTN_PIN) == LOW) return true;
  if (ALT_BTN_PIN >= 0 && digitalRead(ALT_BTN_PIN) == LOW) return true;
  if (MY_BOOT_PIN >= 0 && digitalRead(MY_BOOT_PIN) == LOW) return true;
  return false;
}

void updateStatusLed(unsigned long now) {
  if (!linked()) {
    if (now - lastBlinkMs >= 450) {
      lastBlinkMs = now;
      blinkState = !blinkState;
      writeLed(blinkState);
    }
    return;
  }
  if (currentMode == "quickdraw") {
    // Quickdraw: LED is strictly the DRAW signal controlled by GO / HIT / RESET
    return;
  }
  if (isSprayMode()) {
    // Spray games: LED lights up while holding the button (also works as webcam LED)
    writeLed(lastBtnPressed);
    return;
  }
  if (now < flashUntil) {
    writeLed(false);
    return;
  }
  writeLed(true);
}

void hit() {
  armed = false;
  writeLed(false);
  send("HIT " + String(millis() - armedAt));
}

// ---------------------------------------------------------------- joystick & gyro
void writeGyro(uint8_t reg, uint8_t value) {
  Wire.beginTransmission(GYRO_ADDR);
  Wire.write(reg);
  Wire.write(value);
  Wire.endTransmission();
}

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
  x = -atan2f(v[0], v[2]) * 180.0f / PI;
  y =  atan2f(v[1], v[2]) * 180.0f / PI;
}

void startSensors() {
  Wire.begin(SDA_PIN, SCL_PIN);
  Wire.setTimeOut(20);
  Wire.beginTransmission(GYRO_ADDR);
  hasGyro = (Wire.endTransmission() == 0);
  if (hasGyro) {
    writeGyro(0x6B, 0);     // wake up MPU6050
    writeGyro(0x1B, 0x08);  // 500 deg/s full scale
  }
  Serial.println(hasGyro ? "[SENSOR] MPU6050 gyro found" : "[SENSOR] No gyro (stick/button only)");
}

void calibrate() {
  midX = analogRead(JOY_X_PIN);
  midY = analogRead(JOY_Y_PIN);
  // A KY-023 at rest reads near middle; floating pins sit near 0 or 4095
  hasStick = (midX > 1000 && midX < 3100 && midY > 1000 && midY < 3100);
  int16_t v[7];
  if (hasGyro && readGyro(v)) tiltAngles(v, zeroX, zeroY);
  sentX = sentY = 0;
  Serial.printf("[SENSOR] calibrate: stick=%d (%d,%d) gyro=%d\n", hasStick, midX, midY, hasGyro);
}

int shape(float value) {
  int n = constrain((int)(value * 100), -100, 100);
  return abs(n) < 12 ? 0 : n;
}

// Spray Wall and Circle move a cursor: the gyro moves it (inverted in Spray Wall, since it is
// a screen), the joystick still works too, and while the button is held (LED on) the website's camera
// follows the LED instead.
bool cursorGame() {
  return currentMode == "spraywall" || currentMode == "circle";
}
bool invertTilt() {
  return currentMode == "spraywall";
}

// Spray Wall (free paint) is steered by the tilt alone: no joystick, no camera
bool tiltOnly() {
  return currentMode == "spraywall";
}

// Capy Chomp, Nova Squadron and Whack use the joystick and the button only, never the gyro
// (Whack can also follow the LED with the website camera while the button is held)
bool joyOnly() {
  return currentMode == "chomp" || currentMode == "nova" || currentMode == "whack";
}

// These games are steered by tilting the board. Everything else, menus included, uses the joystick.
bool tiltGame() {
  return currentMode == "lantern" || currentMode == "pong" || cursorGame();
}

void pollSensors(unsigned long now) {
  if (!streaming || now - lastSample < 20) return;
  lastSample = now;
  int jx = 0, jy = 0, tx = 0, ty = 0;   // joystick and tilt, -100..100
  if (hasStick) {
    int rx = shape((analogRead(JOY_X_PIN) - midX) / 1700.0f);
    int ry = shape((analogRead(JOY_Y_PIN) - midY) / 1700.0f);
    // turn the stick a quarter turn clockwise: what was south now reads west, north reads east
    jx = -ry;
    jy = rx;
    // the joystick position on its own, sent in every mode so the website can show it apart from the tilt
    if ((abs(jx - sentJoyX) >= 3 || abs(jy - sentJoyY) >= 3) && now - lastJoySent >= 60) {
      lastJoySent = now;
      sentJoyX = jx;
      sentJoyY = jy;
      send("JOY " + String(jx) + " " + String(jy));
    }
  }
  int16_t v[7];
  if (hasGyro && readGyro(v)) {
    float ax, ay;
    tiltAngles(v, ax, ay);
    ax = (ax - zeroX) / TILT_FULL;
    ay = (ay - zeroY) / TILT_FULL;
    for (int i = 0; i < TILT_TURNS_CW; i++) {   // a clockwise quarter turn: right becomes down, down becomes left
      float t = ax;
      ax = -ay;
      ay = t;
    }
    if (TILT_SWAP) { float t = ax; ax = ay; ay = t; }
    tx = shape(TILT_FLIP_X ? -ax : ax);
    ty = shape(TILT_FLIP_Y ? -ay : ay);

    // The tilt position itself (no dead zone), sent in every mode: the menus pick a button by how far the board is
    // tilted up or down. TILT <x> <y>, -100..100, -y = up.
    int px = constrain((int)((TILT_FLIP_X ? -ax : ax) * 100), -100, 100);
    int py = constrain((int)((TILT_FLIP_Y ? -ay : ay) * 100), -100, 100);
    if ((abs(px - sentTiltX) >= 3 || abs(py - sentTiltY) >= 3) && now - lastTiltSent >= 60) {
      lastTiltSent = now;
      sentTiltX = px;
      sentTiltY = py;
      send("TILT " + String(px) + " " + String(py));
    }

    // Capy Hop: a quick tilt (up and down are the other way round from before) sends JERK <strength 1..100>; faster = bigger hop
    if (invertTilt()) { tx = -tx; ty = -ty; }
    float yNow = constrain(-ay, -2.0f, 2.0f);   // not affected by TILT_FLIP_Y, so the jerk direction stays put
    float secs = (now - prevTiltAt) / 1000.0f;
    if (currentMode == "lantern" && prevTiltAt && secs > 0) {
      float rate = (yNow - prevTiltY) / secs;   // tilt units per second, 1 unit = TILT_FULL degrees
      if (-rate > JERK_RATE && now - lastJerk > 150) {
        lastJerk = now;
        send("JERK " + String(constrain((int)(-rate / JERK_FULL * 100), 1, 100)));
      }
    }
    prevTiltY = yNow;
    prevTiltAt = now;

    // a flick only counts in the tilt games (or on a board with no joystick)
    float gx = v[4] / 65.5f, gy = v[5] / 65.5f, gz = v[6] / 65.5f;
    if (!joyOnly() && (tiltGame() || !hasStick) && sqrtf(gx * gx + gy * gy + gz * gz) > FLICK_DPS && now - lastFlick > 400) {
      lastFlick = now;
      if (armed) hit();
      else send("FLICK");
    }
  }

  // pick the sensor for this game; a board missing one falls back to the other
  bool useJoy = hasStick && (!tiltGame() || !hasGyro || cursorGame() || joyOnly()) && !(tiltOnly() && hasGyro);
  bool useTilt = hasGyro && !joyOnly() && (tiltGame() || !hasStick);
  int x = 0, y = 0;
  if (useJoy) { x = jx; y = jy; }
  if (useTilt) {
    if (!useJoy || abs(tx) > abs(x)) x = tx;
    if (!useJoy || abs(ty) > abs(y)) y = ty;
  }
  bool moved = abs(x - sentX) >= 5 || abs(y - sentY) >= 5 || ((!x && !y) && (sentX || sentY));
  if (moved && now - lastSent >= 50) {
    lastSent = now;
    sentX = x;
    sentY = y;
    send("AX " + String(x) + " " + String(y));
  }
}

// ---------------------------------------------------------------- commands
void setMode(String mode) {
  mode.trim();
  mode.toLowerCase();
  if (!mode.length()) mode = "menu";
  currentMode = mode;
  armed = false;
  if (currentMode == "quickdraw") writeLed(false);
  else if (isSprayMode()) writeLed(lastBtnPressed);
  else writeLed(linked());
  Serial.println("[MODE] " + currentMode);
  send("MODE " + currentMode);
}

void handle(String cmd) {
  cmd.trim();
  if (!cmd.length()) return;
  if (cmd != "PING") Serial.println("<- " + cmd);
  String upper = cmd;
  upper.toUpperCase();

  if (upper == "PING") send("PONG");
  else if (upper == "HELLO") {
    armed = false;
    setMode("menu");
    send("HELLO esp32game rev" + String(FW_REV));
  } else if (upper == "SENSORS") {
    calibrate();
    streaming = hasStick || hasGyro;
    send(streaming ? "STICK" : "ERR no joystick or gyro");
  } else if (upper.startsWith("MODE ")) {
    setMode(cmd.substring(5));
  } else if (upper == "STATUS") {
    send("STATUS mode=" + currentMode + " stick=" + String(hasStick) +
         " gyro=" + String(hasGyro) + " led=" + String(ledState));
  } else if (upper == "LED ON") {
    writeLed(true);
    send("OK");
  } else if (upper == "LED OFF") {
    writeLed(false);
    send("OK");
  } else if (upper == "LED TOGGLE") {
    writeLed(!ledState);
    send("OK");
  } else if (upper == "GO") {
    writeLed(true);
    armed = true;
    armedAt = millis();
  } else if (upper == "RESET") {
    armed = false;
    if (currentMode == "quickdraw") writeLed(false);
    send("OK");
  } else {
    send("ERR unknown " + upper);
  }
}

void readChar(char ch) {
  if (ch == '\n') { handle(line); line = ""; }
  else if (ch != '\r' && line.length() < 120) line += ch;
}

// ---------------------------------------------------------------- BLE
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
  BLEDevice::init(DEVICE_NAME);
  BLEServer* bleServer = BLEDevice::createServer();
  bleServer->setCallbacks(new ServerEvents());
  BLEService* service = bleServer->createService(SERVICE_UUID);
  txChar = service->createCharacteristic(TX_UUID, BLECharacteristic::PROPERTY_NOTIFY);
#if defined(CONFIG_BLUEDROID_ENABLED)
  txChar->addDescriptor(new BLE2902());
#endif
  BLECharacteristic* rxChar = service->createCharacteristic(
      RX_UUID, BLECharacteristic::PROPERTY_WRITE | BLECharacteristic::PROPERTY_WRITE_NR);
  rxChar->setCallbacks(new RxEvents());
  service->start();

  BLEAdvertising* adv = BLEDevice::getAdvertising();
  adv->addServiceUUID(SERVICE_UUID);
  adv->setScanResponse(true);
  BLEDevice::startAdvertising();
  Serial.println("[BLE] Ready as esp32game (unified firmware for all arcade games)");
}

void pollLink() {
  if (dropped) {
    dropped = false;
    armed = false;
    streaming = false;
    currentMode = "menu";
    line = "";
    writeLed(false);
    BLEDevice::startAdvertising();
  }
  char ch;
  while (xQueueReceive(rxQueue, &ch, 0) == pdTRUE) readChar(ch);

  // wired: lines typed or sent over the USB cable
  while (Serial.available()) {
    char c = Serial.read();
    if (c == '\n') {
      lastUsb = millis();
      usb = true;
      handle(usbLine);
      usbLine = "";
    } else if (c != '\r' && usbLine.length() < 120) usbLine += c;
  }
  if (usb && millis() - lastUsb > 4000) {   // the website stopped pinging: cable out or page closed
    usb = false;
    armed = false;
    streaming = false;
    currentMode = "menu";
    writeLed(false);
  }
}

// ---------------------------------------------------------------- main
void setup() {
  Serial.begin(115200);
  Serial.println("[FW] iot_arcade_all rev " + String(FW_REV));   // so you can check the upload worked
  pinMode(LED_PIN, OUTPUT);
  if (EXT_LED_PIN >= 0) pinMode(EXT_LED_PIN, OUTPUT);
  if (BTN_PIN >= 0) pinMode(BTN_PIN, INPUT_PULLUP);
  if (ALT_BTN_PIN >= 0) pinMode(ALT_BTN_PIN, INPUT_PULLUP);
  if (MY_BOOT_PIN >= 0) pinMode(MY_BOOT_PIN, INPUT_PULLUP);
  writeLed(false);
  startSensors();
  startLink();
}

void loop() {
  unsigned long now = millis();
  pollLink();
  pollSensors(now);

  bool pressed = readAnyButton();
  if (pressed != lastBtnPressed && now - lastBtnChange > 25) {
    lastBtnChange = now;
    lastBtnPressed = pressed;
    if (pressed && armed) {
      hit();
    } else {
      if (pressed && !isSprayMode() && currentMode != "quickdraw") flashUntil = now + 70;
      send(pressed ? "BTN DOWN" : "BTN UP");
    }
  }

  updateStatusLed(now);
}
