# ESP32 setup

How to turn an ESP32 into the arcade's button. An easier-to-read copy is in the arcade itself: the **gear icon > ESP32 setup**.

## What you need

| Part | Needed? |
|---|---|
| ESP32 dev board (classic ESP32 devkit or ESP32-C3 SuperMini) | yes |
| USB cable that carries data (some only charge) | yes |
| Laptop with Bluetooth, and Chrome or Edge | yes |
| Push button, breadboard, 2 jumper wires | optional |
| LED and 220 Ω resistor | optional |
| USB power bank, to play without a cable to the laptop | optional |

The board's own **BOOT** button and LED are enough to play.

## Wiring

With the onboard button and LED, there is **nothing to wire**.

### External button (bigger, nicer to press)

```
ESP32 GPIO 4  ──────  button  ──────  GND
```

No resistor is needed; the sketch uses the internal pull-up. Then set `BTN_PIN = 4` in the sketch.

On a 4-leg breadboard button, use two legs on **diagonally opposite** corners.

Don't put an external button on GPIO 0 (classic) or GPIO 9 (C3): holding it while the board powers up stops the sketch from starting.

### External LED

```
ESP32 GPIO 5  ──  220 Ω  ──  LED long leg (+)    LED short leg (−)  ──  GND
```

Then set `LED_PIN = 5` and `LED_ACTIVE_LOW = false`.

### Pins in the sketch

| Setup | `LED_PIN` | `LED_ACTIVE_LOW` | `BTN_PIN` |
|---|---|---|---|
| Classic ESP32, onboard (default) | 2 | false | 0 |
| ESP32-C3 SuperMini, onboard | 8 | true | 9 |
| External button and LED | 5 | false | 4 |

## The code

The sketch is [quickdraw/firmware/quickdraw/quickdraw.ino](quickdraw/firmware/quickdraw/quickdraw.ino). It works for the whole arcade, not only Quickdraw. The pin lines are near the top:

```cpp
const int  LED_PIN        = 2;
const bool LED_ACTIVE_LOW = false;
const int  BTN_PIN        = 0;
```

Keep `#define USE_BLE 1`. The website talks to the board over Bluetooth, so no WiFi name, password or `secrets.h` is needed.

## Upload it

1. Install the [Arduino IDE](https://www.arduino.cc/en/software).
2. **File > Preferences > Additional boards manager URLs**, add `https://espressif.github.io/arduino-esp32/package_esp32_index.json`
3. **Tools > Board > Boards Manager**, search `esp32`, install **esp32 by Espressif Systems**. No other libraries are needed.
4. Open `quickdraw.ino` and plug in the board.
5. **Tools > Board**: choose **ESP32 Dev Module** (classic) or **ESP32C3 Dev Module** (SuperMini, and also set **USB CDC On Boot: Enabled**).
6. **Tools > Port**: choose the port that appeared when you plugged it in.
7. Click **Upload**. If it sits at "Connecting...", hold BOOT until the upload starts.
8. Open the Serial Monitor at **115200** baud and press the board's reset button. You should see `Bluetooth ready: esp32game`.

## Connect to the arcade

1. Turn on the laptop's Bluetooth. **Don't pair the board in Windows settings.**
2. Open the arcade in Chrome or Edge (the GitHub Pages site, or `npm run dev` and http://localhost:3000).
3. Click **Connect ESP32**, pick `esp32game`, then **Pair**.

Safari, Firefox and iPhones don't support Web Bluetooth.

## Controls

| Where | Tap | Hold |
|---|---|---|
| Menus | next item | select |
| Name and ID | next row or key | pick the row, then the key |
| Quickdraw | press on DRAW | |
| Capy Hop | hop | 3 seconds: pause menu |
| Nova Squadron | double tap: ion pulse | climb (release to dive), 3 seconds: pause menu |

In Nova Squadron the guns aim and fire on their own.

## Battery power

Never connect a LiPo to the 3V3 pin: a full cell is 4.2 V. Use a TP4056 charger with protection.

- Classic ESP32: LiPo > TP4056 > switch > 5 V boost converter > 5V and GND
- C3 SuperMini: LiPo > TP4056 > switch > 5V and GND

Set the boost to 5 V before connecting the board. Switch the battery off before plugging in USB and while charging. A TP4056 usually charges at 1 A, too fast for cells under 1000 mAh.

## If something goes wrong

| Problem | Try |
|---|---|
| No port in the Arduino IDE | Use a data USB cable. Some boards need the CP210x or CH340 USB driver. |
| Serial Monitor is blank on a C3 | Enable **USB CDC On Boot** and upload again. |
| `esp32game` isn't in the list | Check the Serial Monitor says Bluetooth ready. Disconnect other laptops or phones: only one can connect. |
| Connected, but presses do nothing | Check `BTN_PIN` matches your wiring. The Serial Monitor shows `-> BTN DOWN` on each press. |
| LED is on when it should be off | Flip `LED_ACTIVE_LOW`. |
| Several boards in one room | Give each a different name in `BLEDevice::init("esp32game")`, and match it in `js/input.js` (`filters: [{ name: 'esp32game' }]`). |
