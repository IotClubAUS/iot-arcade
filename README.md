# iot-arcade

A browser arcade for the IoT Club: four games, a main menu and a top 10 for each.

| Game | What it is | ESP32 button |
|---|---|---|
| Quickdraw | Reaction duel, lowest average wins | press on DRAW |
| Lantern Hop | Fly a firefly between the reeds | press to hop |
| Starfall | Shoot the falling rocks | hold = right, release = left, fires by itself |
| [Nova Squadron](nova/) | Twin-stick space shooter with boss waves | not supported, use a controller or keyboard |

## Controls

| | Choose | Select / action | Back |
|---|---|---|---|
| Keyboard | arrows or WASD | Space or Enter | Esc |
| PS controller (USB or Bluetooth) | D-pad or left stick | Cross | Circle or Options |
| Mouse / touch | click | click | |
| ESP32 | tap | hold | |

## ESP32

1. Upload [quickdraw.ino](quickdraw/firmware/quickdraw/quickdraw.ino) to the board (Bluetooth is the default).
2. Open the site in Chrome or Edge on a laptop or Android phone. Safari and Firefox do not support Web Bluetooth.
3. Press **Connect ESP32** and pick `esp32game`.

## Run it locally

    python -m http.server 8000

Then open http://localhost:8000.

## Put it on GitHub Pages

In the repository: **Settings > Pages > Deploy from a branch > `main`, `/ (root)`**.

## Leaderboards

Scores are saved in the browser, so each computer has its own top 10. A shared online leaderboard would need a database service.

The terminal version of Quickdraw is in [quickdraw/](quickdraw/).
