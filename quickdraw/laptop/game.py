"""
Laptop side of the ESP32 game link.

  python game.py                      # reaction game, connects to esp32game.local
  python game.py 192.168.1.42         # use the IP from the Serial Monitor instead
  python game.py 192.168.1.42 --raw   # type commands by hand (PING, LED ON, GO ...)
  python game.py --ble                # over Bluetooth (add --raw to type commands)

WiFi uses the standard library only. Bluetooth needs: pip install bleak
"""
import asyncio
import queue
import random
import socket
import sys
import threading
import time

PORT = 4210
BLE_NAME = "esp32game"
SERVICE_UUID = "6e400001-b5a3-f393-e0a9-e50e24dcca9e"
RX_UUID = "6e400002-b5a3-f393-e0a9-e50e24dcca9e"  # laptop -> ESP32
TX_UUID = "6e400003-b5a3-f393-e0a9-e50e24dcca9e"  # ESP32 -> laptop


class Link:
    """Turns incoming bytes into a queue of text events."""

    def __init__(self):
        self.events = queue.Queue()
        self._buf = b""

    def _feed(self, data):
        self._buf += data
        while b"\n" in self._buf:
            raw, self._buf = self._buf.split(b"\n", 1)
            self.events.put(raw.decode(errors="replace").strip())

    def next_event(self, timeout=None):
        try:
            ev = self.events.get(timeout=timeout)
        except queue.Empty:
            return ""
        if ev is None:
            raise ConnectionError("ESP32 disconnected")
        return ev

    def drain(self):
        while not self.events.empty():
            self.events.get_nowait()


class ESP(Link):
    """WiFi (TCP) link."""

    def __init__(self, host, port=PORT):
        print(f"Connecting to {host}:{port} ...")
        self.sock = socket.create_connection((host, port), timeout=5)
        self.sock.settimeout(None)
        self.sock.setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1)
        super().__init__()
        threading.Thread(target=self._reader, daemon=True).start()

    def _reader(self):
        while True:
            try:
                data = self.sock.recv(1024)
            except OSError:
                data = b""
            if not data:
                self.events.put(None)  # disconnected
                return
            self._feed(data)

    def send(self, cmd):
        self.sock.sendall((cmd + "\n").encode())

    def close(self):
        self.sock.close()


class BLEESP(Link):
    """Bluetooth LE link. bleak is async, so it runs on a background event loop."""

    def __init__(self, name=BLE_NAME):
        try:
            from bleak import BleakClient, BleakScanner
        except ImportError:
            sys.exit("Bluetooth needs the bleak package: pip install bleak")
        super().__init__()
        self.loop = asyncio.new_event_loop()
        threading.Thread(target=self.loop.run_forever, daemon=True).start()

        async def connect():
            print(f"Scanning for Bluetooth device {name!r} ...")
            device = await BleakScanner.find_device_by_name(name, timeout=10)
            if device is None:
                raise ConnectionError(f"No Bluetooth device named {name!r} found")
            client = BleakClient(device, disconnected_callback=lambda _: self.events.put(None))
            await client.connect()
            await client.start_notify(TX_UUID, lambda _, data: self._feed(bytes(data)))
            return client

        self.client = self._run(connect())
        self.send("HELLO")  # we are listening now, so ask for the greeting

    def _run(self, coro):
        return asyncio.run_coroutine_threadsafe(coro, self.loop).result(timeout=30)

    def send(self, cmd):
        if not self.client.is_connected:
            raise ConnectionError("ESP32 disconnected")
        self._run(self.client.write_gatt_char(RX_UUID, (cmd + "\n").encode(), response=False))

    def close(self):
        self._run(self.client.disconnect())


def reaction_game(esp, rounds=5):
    print("\nREACTION GAME: press the ESP32's button as soon as the LED lights up.")
    print("Pressing before the LED comes on counts as a false start.\n")
    input("Press Enter on the laptop to start...")
    times = []
    for r in range(1, rounds + 1):
        esp.send("RESET")
        time.sleep(0.2)
        esp.drain()
        print(f"Round {r}/{rounds}: get ready...")

        # Random wait; any button press during it is a false start
        deadline = time.monotonic() + random.uniform(1.5, 4.0)
        false_start = False
        while (left := deadline - time.monotonic()) > 0:
            if esp.next_event(timeout=left) == "BTN DOWN":
                false_start = True
                break
        if false_start:
            print("  False start! Round lost.\n")
            continue

        esp.send("GO")
        ev = ""
        start = time.monotonic()
        while not ev.startswith("HIT") and time.monotonic() - start < 3:
            ev = esp.next_event(timeout=3)
        if ev.startswith("HIT"):
            ms = int(ev.split()[1])
            times.append(ms)
            print(f"  {ms} ms\n")
        else:
            esp.send("RESET")
            print("  Too slow (3 s)!\n")

    if times:
        print(f"Best {min(times)} ms   Average {sum(times) // len(times)} ms   "
              f"({len(times)}/{rounds} rounds counted)")
    else:
        print("No valid rounds. Try again!")


def raw_mode(esp):
    print("Type commands (Ctrl+C to quit). Incoming events are printed as they arrive.")

    def printer():
        while True:
            try:
                print(f"\r<- {esp.next_event()}\n> ", end="", flush=True)
            except ConnectionError as e:
                print(f"\n{e}")
                return

    threading.Thread(target=printer, daemon=True).start()
    while True:
        esp.send(input("> "))


def main():
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    try:
        if "--ble" in sys.argv:
            esp = BLEESP()
        else:
            esp = ESP(args[0] if args else "esp32game.local")
    except (OSError, asyncio.TimeoutError) as e:
        sys.exit(f"Could not connect: {e or 'timed out'}")
    print("Got:", esp.next_event(timeout=3) or "(no greeting)")
    try:
        raw_mode(esp) if "--raw" in sys.argv else reaction_game(esp)
    except (KeyboardInterrupt, ConnectionError) as e:
        print(f"\n{e or 'Bye'}")
    finally:
        try:
            esp.close()
        except Exception:
            pass  # already gone


if __name__ == "__main__":
    main()
