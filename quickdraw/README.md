# Quickdraw

A reflex game in the style of a cowboy duel. An ESP32 with a button and an LED is the controller. A Python app on a laptop runs the game and talks to the ESP32 over WiFi (TCP) or Bluetooth LE, using newline-delimited text commands.

1. The laptop waits a random 1.5 to 4 seconds, then sends `GO`. The ESP32 turns the LED on.
2. The player presses the button. The ESP32 times the reaction itself, so wireless lag doesn't count, and sends back `HIT <ms>`.
3. Pressing before the LED lights up is a false start, and the player loses the round.
4. After 5 rounds, the laptop shows the best and average times.

## Hardware

An ESP32 dev board (classic ESP32 devkit or ESP32-C3 SuperMini). The MVP uses only the onboard LED and BOOT button, so no wiring is needed.

| Board | LED | Button | In the sketch |
|---|---|---|---|
| Classic ESP32 devkit | GPIO 2 | GPIO 0 (BOOT) | `LED_PIN = 2`, `LED_ACTIVE_LOW = false`, `BTN_PIN = 0` |
| ESP32-C3 SuperMini | GPIO 8 (active LOW) | GPIO 9 (BOOT) | `LED_PIN = 8`, `LED_ACTIVE_LOW = true`, `BTN_PIN = 9` |

The sketch is set up for the classic ESP32. For a C3 SuperMini, change those three lines.

To add an external button later, wire it between `BTN_PIN` and GND. The sketch uses the internal pull-up, so no resistor is needed.

## Setup

### ESP32

For WiFi, first change `#define USE_BLE 1` to `0` in the sketch.

1. Install the Arduino IDE and the **esp32** board package by Espressif.
2. Copy `firmware/quickdraw/secrets.example.h` to `firmware/quickdraw/secrets.h` and enter your WiFi name and password. The ESP32 needs a 2.4 GHz network.
3. Open `firmware/quickdraw/quickdraw.ino`, select your board and port, and upload. On a C3 SuperMini, also enable **USB CDC On Boot** to see Serial output.
4. Open the Serial Monitor at 115200 baud and note the IP address.

### Laptop

Python 3.8 or newer, no packages to install. The laptop must be on the same network as the ESP32.

```sh
cd laptop
python game.py                      # connects to esp32game.local
python game.py 192.168.1.42         # or use the IP from the Serial Monitor
python game.py 192.168.1.42 --raw   # type commands by hand
```

Campus and guest networks often block devices from talking to each other. A phone hotspot is an easy way around that.

## Bluetooth instead of WiFi

Use this where WiFi won't work, such as on campus. No network or `secrets.h` is needed.

1. Upload `quickdraw.ino` as it is: `#define USE_BLE 1` is the default, and the arcade website needs it.
2. On the laptop, turn Bluetooth on and run `pip install bleak` once.
3. Run `python game.py --ble` (add `--raw` to type commands by hand).

Don't pair the ESP32 in the Windows Bluetooth settings; the script finds it by itself. It advertises as `esp32game`, so with several boards in one room, give each a different name in the sketch and in `game.py`.

## Protocol

The same text lines go over either link. One laptop can be connected at a time.

- **WiFi:** TCP port 4210. Host is `esp32game.local` or the IP printed on Serial.
- **Bluetooth LE:** Nordic UART Service (`6E400001-…`). Write to `…0002`, subscribe to `…0003`. The laptop sends `HELLO` after subscribing to get the greeting.

| Laptop → ESP32 | Meaning |
|---|---|
| `PING` | replies `PONG` |
| `LED ON` / `LED OFF` / `LED TOGGLE` | control the LED, replies `OK` |
| `GO` | LED on, arm the round, start the on-chip timer |
| `RESET` | disarm, LED off, replies `OK` |

| ESP32 → Laptop | Meaning |
|---|---|
| `HELLO esp32game` | sent when the laptop connects |
| `BTN DOWN` / `BTN UP` | button pressed or released while not armed |
| `HIT <ms>` | reaction time for an armed round |
| `ERR <msg>` | unknown command |

## Roadmap

- [x] MVP: single-player reaction game
- [ ] Leaderboard: player names, scores in `laptop/scores.json`, top 10
- [ ] Two-player duel: first to hit wins, `HIT <player> <ms>`
- [ ] Buzzer and OLED countdown (SSD1306 128x64 over I2C)
- [ ] Fallback hotspot (AP mode) for networks the ESP32 can't join
- [ ] Browser UI with a big DRAW! screen
