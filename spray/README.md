# Spray Wall — standalone mode for IoT Arcade

The booth-sized version of the arcade: a projection/whiteboard-sized webcam spray wall with
mini-games, a shared leaderboard and a gallery of saved drawings.

Open it from the arcade bar (**Spray Wall ↗**) or directly at `spray/index.html`.

## Run with gallery + shared leaderboard

The gallery API and shared leaderboard need the bundled zero-dependency Python server
(GitHub Pages is static, so those features fall back to local-only there):

```bash
# from the repository root (serves the arcade at / and the Spray Wall at /spray/)
python3 server.py            # http://localhost:8000/spray/ · gallery http://localhost:8000/spray/gallery
```

Then open `http://localhost:8000/spray/` in **Chrome/Chromium** (Web Bluetooth needs localhost/HTTPS).
The deployed copy uses the same server in Docker with `DATA_DIR=/data` on the `iot-arcade-data` volume.

Endpoints added by `server.py`:

| Method | Path | What |
| --- | --- | --- |
| `POST` | `/api/gallery` | save a drawing (`{title, image: "data:image/png;base64,..."}`) → `./gallery/<id>.png` |
| `GET` | `/api/gallery` | list saved drawings, newest first |
| `POST` | `/api/leaderboard` | submit `{game: "circle"|"whack"|"pong", name, score, meta}` → rank |
| `GET` | `/api/leaderboard?game=...` | top scores (omit `game` for all games) |
| `GET` | `/gallery` | showcase page (`gallery.html`) |

## Modes

Retro arcade theme (Orbitron + Rajdhani, amber/cyan on navy). Pilot name + ID and high scores are shared with the main arcade via `localStorage` (`iot-arcade-pilot`, `iot-arcade-scores`); use the **Pilot** chip in the top bar to check in or switch pilot.

| Mode | How to play | Raw score | Arcade points (0–1000) |
| --- | --- | --- | --- |
| **Spray Wall** | Free draw with LED/mouse + trigger; brushes, colours, undo, PNG save, **Save to Gallery** | — | — |
| **Circle** | ONE TRY: hold trigger, draw one lap around the ring, release (or complete 92%) to score | accuracy % (0–100) | accuracy × 10 |
| **Whack** | 20 s whack-a-mole: hover a target while spraying to pop it | hits | hits × 50 |
| **Pong** | Paddle follows cursor X; trigger serves. First to 5 vs CPU | win points `1000 − seconds×12 − conceded×60` (min 50) | same |

The **Leaderboard** modal has tabs for Circle, Whack, Pong (shared server leaderboard, 0–1000 points) and **Pilots** (combined arcade table across all six games, max 6000).

Drawing chrome (colour palette, brush rail) is hidden during games. The **Leaderboard** button
shows top scores per game — from `server.py` when available, otherwise from this browser.

## Hardware

Firmware: [`firmware_spray_button.ino`](firmware_spray_button.ino) (flash it as its own sketch,
e.g. `firmware_spray_button/firmware_spray_button.ino`; requires the `esp32` Arduino core).

- **Button:** external push button between **GPIO 26** and **GND** (internal pull-up; no resistor).
  The BOOT button is avoided because GPIO0 is a boot-mode strap.
- **Status LED:** on-board LED on **GPIO 2** — slow blink while advertising, solid when the wall connects.
- **BLE name:** `IoT-SprayCan` (different from the arcade controller sketch `esp32game`; flash one or the other).

Short flat tactile-button legs do not hold in breadboard holes or female jumpers. Solder two
jumper wires to diagonal legs, use alligator clips, or use a 4-pin long-leg tactile button /
panel-mount arcade button with spade terminals. The four legs are internally paired: wire across
the two *different* sides.
