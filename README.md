# iot-arcade

A browser arcade for the IoT Club: three games, a main menu and one shared leaderboard.

| Game | What it is | ESP32 joystick and gyro |
|---|---|---|
| Quickdraw | Reaction duel, lowest average wins | press on DRAW |
| Capy Hop | Hop a capybara between the reeds | press to hop |
| [Nova Squadron](nova/) | Twin-stick space shooter with boss waves | stick or tilt to fly, click or flick for ion pulse; guns auto-aim |

Wiring, upload steps and troubleshooting: **[ESP32_SETUP.md](ESP32_SETUP.md)**.

### Spray Wall games (same portal, same pilot and high scores)

The main menu has eight cabinets in one 4 × 2 grid: **Quickdraw, Capy Hop, Nova Squadron,
Spray Wall, Circle, Whack, Pong, Gallery**. The Spray Wall modes are embedded from [`spray/`](spray/)
inside the same arcade shell, use the same retro theme, the same pilot name + ID check-in, and
feed the same high-score table and leaderboard (Circle, Whack and Pong are scored 0–1000 alongside
the other three cabinets). **Connect ESP32** accepts either the arcade joystick/gyro sketch
(`esp32game`) or the Spray Wall single-button sketch (`IoT-SprayCan`, external button on GPIO 26;
see [`spray/firmware_spray_button.ino`](spray/firmware_spray_button.ino)). The Gallery cabinet opens
the saved-drawing showcase inside the portal.

For the gallery upload + shared leaderboard run the bundled server (GitHub Pages is static, so
those fall back to browser-local storage there):

    python3 server.py    # from the repo root: arcade at /, Spray Wall at /spray/

See [`spray/README.md`](spray/README.md).

## Controls

| | Choose | Select | Pause menu (in a game) | Back |
|---|---|---|---|---|
| Keyboard | arrows or WASD | Space or Enter | Esc or P | Esc |
| PS controller (USB or Bluetooth) | D-pad or left stick | Cross | Options or Share | Circle |
| Mouse / touch | click | click | the Menu button | the Menu button |
| ESP32 | tap | hold | keep holding for 3 seconds | |

## Pilot check-in

The site always opens on the main menu. The first time you start a game, enter a name and ID once; every game saves scores under it. Type it, pick letters with the D-pad, or on the ESP32 tap to move and hold to pick a row, then a key. Change it with **Switch user** on the main menu or the game over screen. The pause menu has Resume, Restart and Exit. The speaker icon (or M) turns sound off.

## ESP32

1. Upload [quickdraw.ino](quickdraw/firmware/quickdraw/quickdraw.ino) to the board (Bluetooth is the default).
2. Open the site in Chrome or Edge on a laptop or Android phone. Safari and Firefox do not support Web Bluetooth.
3. Press **Connect ESP32** and pick `esp32game`.

## Run it locally

    python -m http.server 3000

Then open http://localhost:3000.

## Put it on GitHub Pages

In the repository: **Settings > Pages > Deploy from a branch > `main`, `/ (root)`**.

## Scoring and leaderboard

Every game is worth up to 1000 points, and one table adds each player's best in all six — the three arcade cabinets plus the three Spray Wall games (max 6000). The pilot name + ID and high-score table are shared with `spray/` through the same browser storage (`iot-arcade-pilot`, `iot-arcade-scores`).

| Game | Points | 1000 points at |
|---|---|---|
| Quickdraw | (650 - average ms) x 2 | 150 ms or faster |
| Capy Hop | reeds passed x 40 | 25 reeds |
| Nova Squadron | score / 10 | 10,000 |
| Spray · Circle | accuracy % x 10 | 100% |
| Spray · Whack | hits x 50 | 20 hits |
| Spray · Pong | win points = 1000 - seconds x 12 - conceded x 60 (min 50) | fastest 5-0 win |

Spray Wall also posts those 0–1000 points to the shared online leaderboard (`/api/leaderboard`) shown in the Spray Wall **Leaderboard** modal (with a **Pilots** tab for the combined arcade table) and on the gallery page.

The rules are at the top of [js/scores.js](js/scores.js). Scores are saved in the browser, so each computer has its own table. A shared online one would need a database service.

The terminal version of Quickdraw is in [quickdraw/](quickdraw/).
