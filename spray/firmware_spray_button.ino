/*
 * AUS IoT Club — BLE Spray Trigger (ESP32 DevKit) + external arcade button
 * ========================================================================
 * Hardware:
 *   - External push button: one leg -> GPIO 26, opposite (diagonal) leg -> GND.
 *       Uses internal INPUT_PULLUP, so NO resistor is needed.
 *       (4-pin tactile buttons: legs on the SAME side are already connected
 *        internally — always wire across the two different sides.)
 *   - No external LED required: the on-board LED (GPIO 2) is the status light.
 *       Slow blink = advertising / waiting for website
 *       Solid ON   = connected to the website
 *   - Optional later: external red tracking LED on GPIO 25 (for webcam tracking).
 *
 * Why not the BOOT button? GPIO0 is a boot-mode strap: holding it at power-up
 * or reset drops the board into serial bootloader mode instead of running.
 * An external button on GPIO26 has no such side effects and is comfortable
 * for visitors to press at the booth.
 *
 * Button behavior:
 *   Hold button -> BLE notify '1' -> SPRAY ON
 *   Release     -> BLE notify '0' -> SPRAY OFF
 *
 * Wiring tip: short flat button legs don't grip breadboard holes or female
 * jumper ends well. Solder two jumper wires to two diagonal legs (or use
 * alligator clips / a 4-pin long-leg tactile button / a panel-mount arcade
 * button with 4.8mm spades + jumper leads). Hot-glue or tape the button to
 * a small card or enclosure so it doesn't pop out on the table.
 *
 * Arduino IDE / arduino-cli:
 *   - Board: "ESP32 Dev Module" (esp32 core by Espressif; no extra libs)
 *   - Same BLE name/UUIDs as the website ("IoT-SprayCan").
 *   - Works alongside iot-arcade (its sketch uses esp32game; this one uses
 *     IoT-SprayCan / the same service UUID as index.html).
 */

#include <BLEDevice.h>
#include <BLEServer.h>
#include <BLEUtils.h>
#include <BLE2902.h>

// External button + on-board status LED
const int PIN_BUILTIN_LED = 2;   // GPIO2 on classic ESP32 DevKit (status light)
const int PIN_BUTTON      = 26;  // external push button -> GPIO26, other leg -> GND

// Flip these if your board's LED is active-LOW
const int LED_ON  = HIGH;
const int LED_OFF = LOW;

// BLE identifiers (must match index.html / digital-spray-ble)
#define DEVICE_NAME         "IoT-SprayCan"
#define SERVICE_UUID        "4fafc201-1fb5-459e-8fcc-c5c9c331914b"
#define TRIGGER_CHAR_UUID   "beb5483e-36e1-4688-b7f5-ea07361b26a8"

BLEServer* pServer = nullptr;
BLECharacteristic* pTriggerChar = nullptr;

volatile bool deviceConnected = false;
bool prevConnected = false;

// Debounce state for the external button
const unsigned long DEBOUNCE_MS = 20;
bool lastRawReading = HIGH;
bool stablePressed = false;
unsigned long lastDebounceTime = 0;

// Blink timer while advertising
unsigned long lastBlinkMs = 0;
bool blinkState = false;

class SprayServerCallbacks : public BLEServerCallbacks {
  void onConnect(BLEServer* server) override {
    deviceConnected = true;
    Serial.println("[BLE] Client connected");
  }

  void onDisconnect(BLEServer* server) override {
    deviceConnected = false;
    Serial.println("[BLE] Client disconnected - restarting advertising");
  }
};

void sendTrigger(bool pressed) {
  if (!deviceConnected || !pTriggerChar) return;
  uint8_t payload = pressed ? '1' : '0';
  pTriggerChar->setValue(&payload, 1);
  pTriggerChar->notify();
  Serial.println(pressed ? "[BLE] SPRAY:1" : "[BLE] SPRAY:0");
}

void setup() {
  Serial.begin(115200);
  pinMode(PIN_BUILTIN_LED, OUTPUT);
  pinMode(PIN_BUTTON, INPUT_PULLUP);        // external button to GND, no resistor needed
  digitalWrite(PIN_BUILTIN_LED, LED_OFF);

  // Initialize BLE
  BLEDevice::init(DEVICE_NAME);
  pServer = BLEDevice::createServer();
  pServer->setCallbacks(new SprayServerCallbacks());

  BLEService* pService = pServer->createService(SERVICE_UUID);
  pTriggerChar = pService->createCharacteristic(
    TRIGGER_CHAR_UUID,
    BLECharacteristic::PROPERTY_READ | BLECharacteristic::PROPERTY_NOTIFY
  );
  pTriggerChar->addDescriptor(new BLE2902());

  uint8_t initVal = '0';
  pTriggerChar->setValue(&initVal, 1);

  pService->start();

  BLEAdvertising* pAdvertising = BLEDevice::getAdvertising();
  pAdvertising->addServiceUUID(SERVICE_UUID);
  pAdvertising->setScanResponse(true);
  pAdvertising->setMinPreferred(0x06);  // helps fast connection interval
  pAdvertising->setMinPreferred(0x12);
  BLEDevice::startAdvertising();

  Serial.println("[BLE] Advertising as IoT-SprayCan... hold the GPIO26 button to spray.");
}

void loop() {
  unsigned long now = millis();

  // Handle connect / disconnect transitions
  if (deviceConnected && !prevConnected) {
    prevConnected = true;
    digitalWrite(PIN_BUILTIN_LED, LED_ON);  // Solid ON = linked to website
    sendTrigger(stablePressed);
  }
  if (!deviceConnected && prevConnected) {
    prevConnected = false;
    delay(250);
    pServer->startAdvertising();
  }

  // Slow blink while waiting for BLE connection
  if (!deviceConnected) {
    if (now - lastBlinkMs >= 450) {
      lastBlinkMs = now;
      blinkState = !blinkState;
      digitalWrite(PIN_BUILTIN_LED, blinkState ? LED_ON : LED_OFF);
    }
  }

  // Debounced external button (active LOW because of pull-up)
  bool raw = digitalRead(PIN_BUTTON);
  if (raw != lastRawReading) {
    lastDebounceTime = now;
    lastRawReading = raw;
  }

  if ((now - lastDebounceTime) >= DEBOUNCE_MS) {
    bool isPressed = (raw == LOW);
    if (isPressed != stablePressed) {
      stablePressed = isPressed;
      // Also print over USB Serial as a backup
      Serial.println(stablePressed ? "SPRAY:1" : "SPRAY:0");
      sendTrigger(stablePressed);
    }
  }

  delay(2);
}
