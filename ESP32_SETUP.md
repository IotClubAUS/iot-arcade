# ESP32 setup

How to turn an ESP32 into the arcade's controller, with a joystick and a gyro. An easier-to-read copy is in the arcade itself: the **gear icon > ESP32 setup**.

## What you need

| Part | Notes |
|---|---|
| ESP32 dev board | classic ESP32 devkit or ESP32-C3 SuperMini |
| KY-023 joystick module | its click is the button |
| MPU6050 gyro module (GY-521) | you may have to solder its pins |
| Jumper wires, and a breadboard if you like | |
| USB cable that carries data | some only charge |
| Laptop with Bluetooth, and Chrome or Edge | |

Either sensor also works on its own.

## Wiring

| Module pin | Classic ESP32 | C3 SuperMini |
|---|---|---|
| Joystick +5V | **3V3** | **3V3** |
| Joystick GND | GND | GND |
| Joystick VRx | GPIO 34 | GPIO 0 |
| Joystick VRy | GPIO 35 | GPIO 1 |
| Joystick SW | GPIO 32 | GPIO 3 |
| MPU6050 VCC | 3V3 | 3V3 |
| MPU6050 GND | GND | GND |
| MPU6050 SDA | GPIO 21 | GPIO 5 |
| MPU6050 SCL | GPIO 22 | GPIO 6 |

Power the joystick from **3V3, not 5V**, even though its pin says 5V.

The sketch picks the pins for the board you select in the IDE, so there is nothing to edit.

## The code

The sketch is [quickdraw/firmware/quickdraw/quickdraw.ino](quickdraw/firmware/quickdraw/quickdraw.ino). It works for the whole arcade, not only Quickdraw.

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

| Where | Joystick | Gyro |
|---|---|---|
| Menus | push to move, click to select | tilt up/down picks the button (very up = first), click selects |
| Name and ID | push to move, click to type | not used |
| Quickdraw | click on DRAW | not used |
| Capy Hop | click to start | jerk the board to hop (harder = bigger hop) |
| Capy Chomp | steer with the joystick | not used |
| Whack | move the cursor with the joystick, click | tilt works too |
| Pong | click to serve | tilt to move the paddle |
| Circle | push to move the reticle, click | tilt works too |
| Nova Squadron | push to fly, click for ion pulse | not used |
| Spray Wall | move the reticle with the joystick, hold click | tilt works too (inverted); Camera follows the LED while you hold click |

**Capy Hop and Pong are steered by tilting the board.** Everything else, menus included, uses the joystick. A board with no joystick uses the gyro everywhere instead. The sketch picks which one to send from the game the website tells it is running, so there is nothing to switch by hand.

Hold the joystick click for 3 seconds to pause. In Nova Squadron the guns aim and fire on their own.

The board takes the resting position of the stick and gyro as the centre when you connect, so keep them still while you click **Connect ESP32**.

The joystick is turned a quarter turn clockwise (south reads west). The tilt is turned a quarter turn clockwise (so a board lying on its side steers correctly). Change `TILT_TURNS_CW` near the top of the sketch to `0`, `2` or `3` for other mounting directions. If tilting still moves the wrong way, change `TILT_FLIP_X` or `TILT_FLIP_Y` (`TILT_SWAP` is on so forward/back is y and left/right is x).

## Spray Wall firmware (different sketch)

The Spray Wall mode (`spray/`) uses its own single-button sketch,
`spray/firmware_spray_button.ino`, advertised as **IoT-SprayCan**:

| Part | Classic ESP32 |
|---|---|
| Push button | one leg -> GPIO 26, opposite leg -> GND (internal pull-up, no resistor) |
| Status LED | on-board GPIO 2 (slow blink = advertising, solid = connected) |

It does not need the joystick or gyro. Flash either this sketch or `quickdraw.ino` on a board —
one board cannot advertise both names at once. Short tactile-button legs do not grip breadboard
holes or female jumpers; solder two jumper wires to diagonal legs, use alligator clips, or use a
4-pin long-leg / panel-mount arcade button. The four legs are paired internally: wire across
different sides.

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
| Connected, but the click does nothing | Check the joystick SW wire. The Serial Monitor shows `-> BTN DOWN` on each click. |
| The stick does nothing | Check VRx and VRy, then reconnect with the stick at rest. |
| Tilting does nothing | The Serial Monitor should say `Gyro found` at start. If not, check SDA and SCL. |
| LED is on when it should be off | Flip `LED_ACTIVE_LOW`. |
| Several boards in one room | Give each a different name in `BLEDevice::init("esp32game")`, and match it in `js/input.js` (`filters: [{ name: 'esp32game' }]`). |

## Wired (USB cable)

No Bluetooth needed: plug the ESP32 in, close the Arduino Serial Monitor, and press **USB** in the arcade's top bar (Chrome or Edge). Pick the ESP32's port. It uses the same sketch and the same controls. The site pings the board every second; unplug the cable or close the page and the board goes back to waiting after a few seconds.

### Connect with no prompt at all (like a PS4 controller)

Browsers never let a web page open a USB port unasked: the first time, you pick the port once, and after that it connects by itself. To skip even that on the arcade PC, double-click `tools/usb-auto-connect-ON.reg` (needs admin), then fully restart Chrome or Edge. It adds a browser policy that lets the arcade's addresses use serial ports without asking (Chrome will say it is "managed by your organization"). Run `tools/usb-auto-connect-OFF.reg` to undo it. Edit the `.reg` file first if the arcade is at a different address.
