#!/usr/bin/env python3
"""Static server + gallery API for the AUS IoT Club Spray Wall.

Usage:
    python3 server.py                 # http://localhost:8000
    python3 server.py --port 8080
    python3 server.py --host 0.0.0.0  # reachable on the LAN (no Bluetooth there)

Serves index.html, gallery.html and every other file in this folder, and adds:
    POST /api/gallery   save a drawing (JSON {title, image: "data:image/png;base64,..."})
    GET  /api/gallery   list saved drawings, newest first
    POST /api/leaderboard  submit a score {game: circle|whack|pong, name, score, meta}
    GET  /api/leaderboard?game=...  top scores for one game (or all)
    GET  /gallery       gallery showcase page
Drawings are stored as PNG files in ./gallery/ with metadata in ./gallery/index.json.
"""
import argparse
import base64
import binascii
import json
import os
import re
import secrets
import threading
import time
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

ROOT = os.path.dirname(os.path.abspath(__file__))
GALLERY_DIR = os.path.join(ROOT, "gallery")
INDEX_FILE = os.path.join(GALLERY_DIR, "index.json")
LB_FILE = os.path.join(ROOT, "leaderboards.json")
LB_GAMES = ("circle", "whack", "pong")
MAX_UPLOAD_BYTES = 15 * 1024 * 1024
MAX_TITLE_LEN = 40
PNG_MAGIC = b"\x89PNG\r\n\x1a\n"
DATA_URL_RE = re.compile(r"^data:image/png;base64,([A-Za-z0-9+/=\s]+)$")
_LOCK = threading.Lock()


def load_items():
    try:
        with open(INDEX_FILE, "r", encoding="utf-8") as fh:
            data = json.load(fh)
        if isinstance(data, list):
            return data
    except (OSError, ValueError):
        pass
    return []


def save_items(items):
    os.makedirs(GALLERY_DIR, exist_ok=True)
    tmp = INDEX_FILE + ".tmp"
    with open(tmp, "w", encoding="utf-8") as fh:
        json.dump(items, fh, indent=2)
    os.replace(tmp, INDEX_FILE)


def clean_title(raw):
    if not isinstance(raw, str):
        raw = ""
    text = re.sub(r"[\x00-\x1f\x7f]+", " ", raw)
    text = re.sub(r"\s+", " ", text).strip()
    return (text or "Guest")[:MAX_TITLE_LEN]


def clean_name(raw, limit=20, fallback="Guest"):
    if not isinstance(raw, str):
        raw = ""
    text = re.sub(r"[\x00-\x1f\x7f]+", " ", raw)
    text = re.sub(r"\s+", " ", text).strip()
    return (text or fallback)[:limit]


def load_lb():
    try:
        with open(LB_FILE, "r", encoding="utf-8") as fh:
            data = json.load(fh)
        if isinstance(data, dict):
            return {g: data.get(g, []) if isinstance(data.get(g), list) else [] for g in LB_GAMES}
    except (OSError, ValueError):
        pass
    return {g: [] for g in LB_GAMES}


def save_lb(data):
    tmp = LB_FILE + ".tmp"
    with open(tmp, "w", encoding="utf-8") as fh:
        json.dump(data, fh, indent=2)
    os.replace(tmp, LB_FILE)


class Handler(SimpleHTTPRequestHandler):
    server_version = "AusSprayGallery/1.0"

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT, **kwargs)

    def end_headers(self):
        if self.path.startswith("/api/"):
            self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def _send_json(self, status, payload):
        body = json.dumps(payload).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        path = self.path.split("?", 1)[0]
        if path == "/api/gallery":
            with _LOCK:
                items = load_items()
            items.sort(key=lambda it: it.get("created", 0), reverse=True)
            self._send_json(200, {"items": items})
            return
        if path == "/api/leaderboard":
            query = self.path.split("?", 1)[1] if "?" in self.path else ""
            params = {}
            for pair in query.split("&"):
                if "=" in pair:
                    k, v = pair.split("=", 1)
                    params[k] = v
            game = params.get("game", "")
            with _LOCK:
                data = load_lb()
            if game and game not in LB_GAMES:
                self._send_json(400, {"error": "Unknown game"})
                return
            games = [game] if game else list(LB_GAMES)
            payload = {}
            for g in games:
                rows = sorted(data.get(g, []), key=lambda it: (-float(it.get("score", 0)), it.get("ts", 0)))
                payload[g] = rows[:50]
            if game:
                self._send_json(200, {"game": game, "items": payload[game]})
            else:
                self._send_json(200, {"games": payload})
            return
        if path in ("/gallery", "/gallery/"):
            page = os.path.join(ROOT, "gallery.html")
            try:
                with open(page, "rb") as fh:
                    body = fh.read()
            except OSError:
                self.send_error(404, "gallery.html not found")
                return
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Cache-Control", "no-cache")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return
        if path == "/gallery/index.json":
            self.send_error(404, "Not found")
            return
        super().do_GET()

    def _handle_leaderboard_post(self, raw):
        try:
            payload = json.loads(raw.decode("utf-8"))
        except (ValueError, UnicodeDecodeError):
            self._send_json(400, {"error": "Invalid JSON"})
            return
        if not isinstance(payload, dict):
            self._send_json(400, {"error": "JSON body must be an object"})
            return
        game = payload.get("game")
        if game not in LB_GAMES:
            self._send_json(400, {"error": "Unknown game"})
            return
        try:
            score = float(payload.get("score"))
        except (TypeError, ValueError):
            self._send_json(400, {"error": "score must be a number"})
            return
        if score != score or score in (float("inf"), float("-inf")) or score < 0 or score > 100000:
            self._send_json(400, {"error": "score out of range"})
            return
        score = int(round(score))
        name = clean_title(payload.get("name", "Guest"))
        name = name[:20] if name else "Guest"
        meta = clean_title(payload.get("meta", ""))
        meta = "" if meta == "Guest" else meta[:60]
        entry = {"name": name, "score": score, "meta": meta, "ts": int(time.time() * 1000)}
        with _LOCK:
            data = load_lb()
            data.setdefault(game, []).append(entry)
            data[game].sort(key=lambda it: (-float(it.get("score", 0)), it.get("ts", 0)))
            data[game] = data[game][:500]
            save_lb(data)
            rank = next((i + 1 for i, it in enumerate(data[game]) if it is entry), None)
        print("[leaderboard] %s %s %d" % (game, name, score), flush=True)
        self._send_json(201, {"ok": True, "game": game, "rank": rank, **entry})

    def do_POST(self):
        path = self.path.split("?", 1)[0]
        if path not in ("/api/gallery", "/api/leaderboard"):
            self._send_json(404, {"error": "Not found"})
            return
        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            length = 0
        if length <= 0:
            self._send_json(411, {"error": "Missing body"})
            return
        if length > MAX_UPLOAD_BYTES:
            self._send_json(413, {"error": "Payload too large (max 15 MB)"})
            return
        raw = self.rfile.read(length)
        ctype = (self.headers.get("Content-Type") or "").split(";", 1)[0].strip().lower()
        if path == "/api/leaderboard":
            self._handle_leaderboard_post(raw)
            return

        try:
            if ctype == "application/json":
                payload = json.loads(raw.decode("utf-8"))
                if not isinstance(payload, dict):
                    raise ValueError("JSON body must be an object")
                title = clean_title(payload.get("title", "Guest"))
                image = payload.get("image", "")
                if not isinstance(image, str):
                    raise ValueError("image must be a PNG data URL")
                match = DATA_URL_RE.match(image)
                if not match:
                    raise ValueError("image must be data:image/png;base64,...")
                png = base64.b64decode(match.group(1), validate=False)
            elif ctype in ("image/png", "application/octet-stream"):
                title = clean_title("Guest")
                png = raw
            else:
                raise ValueError("Unsupported Content-Type; send JSON or image/png")
        except (ValueError, UnicodeDecodeError, binascii.Error) as exc:
            self._send_json(400, {"error": str(exc)})
            return

        if not png.startswith(PNG_MAGIC):
            self._send_json(400, {"error": "Not a PNG image"})
            return
        if len(png) > MAX_UPLOAD_BYTES:
            self._send_json(413, {"error": "Drawing is too large (max 15 MB)"})
            return

        os.makedirs(GALLERY_DIR, exist_ok=True)
        item_id = time.strftime("%Y%m%d-%H%M%S") + "-" + secrets.token_hex(3)
        with _LOCK:
            with open(os.path.join(GALLERY_DIR, item_id + ".png"), "wb") as fh:
                fh.write(png)
            item = {
                "id": item_id,
                "title": title,
                "created": int(time.time() * 1000),
                "url": "/gallery/" + item_id + ".png",
            }
            items = load_items()
            items.insert(0, item)
            save_items(items)
        print("[gallery] saved %s (%s, %d bytes)" % (item_id, title, len(png)), flush=True)
        self._send_json(201, {"ok": True, **item})

    def log_message(self, fmt, *args):
        if self.path.startswith("/api/"):
            super().log_message(fmt, *args)


def main():
    parser = argparse.ArgumentParser(description="Spray Wall static server + gallery API")
    parser.add_argument("--port", type=int, default=8000)
    parser.add_argument("--host", default="127.0.0.1")
    args = parser.parse_args()
    os.makedirs(GALLERY_DIR, exist_ok=True)
    httpd = ThreadingHTTPServer((args.host, args.port), Handler)
    print("Spray Wall:  http://localhost:%d/" % args.port)
    print("Gallery:     http://localhost:%d/gallery" % args.port)
    print("Press Ctrl+C to stop.")
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print("\nStopped.")


if __name__ == "__main__":
    main()
