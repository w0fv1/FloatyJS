from __future__ import annotations

import argparse
import os
import socket
import sys
import threading
import time
import webbrowser
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path


PROJECT_ROOT = Path(__file__).resolve().parent
DEFAULT_HOST = "127.0.0.1"
DEFAULT_PORT = 8000
DEFAULT_PAGE = "index.html"


class NoCacheRequestHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, directory: str | None = None, **kwargs):
        super().__init__(*args, directory=directory, **kwargs)

    def end_headers(self) -> None:
        self.send_header("Cache-Control", "no-store, no-cache, must-revalidate")
        self.send_header("Pragma", "no-cache")
        self.send_header("Expires", "0")
        super().end_headers()


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Serve the FloatyJS demo locally and optionally open it in a browser.",
    )
    parser.add_argument(
        "--host",
        default=DEFAULT_HOST,
        help=f"Host to bind to. Default: {DEFAULT_HOST}",
    )
    parser.add_argument(
        "--port",
        type=int,
        default=DEFAULT_PORT,
        help=f"Port to bind to. Default: {DEFAULT_PORT}",
    )
    parser.add_argument(
        "--page",
        default=DEFAULT_PAGE,
        help=f"Page to open after startup. Default: {DEFAULT_PAGE}",
    )
    parser.add_argument(
        "--no-browser",
        action="store_true",
        help="Start the server without opening a browser tab.",
    )
    return parser.parse_args()


def build_url(host: str, port: int, page: str) -> str:
    normalized_page = page.lstrip("/")
    return f"http://{host}:{port}/{normalized_page}"


def get_local_ip() -> str | None:
    try:
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as sock:
            sock.connect(("8.8.8.8", 80))
            return sock.getsockname()[0]
    except OSError:
        return None


def open_browser_later(url: str) -> None:
    time.sleep(0.3)
    webbrowser.open(url)


def main() -> int:
    args = parse_args()
    os.chdir(PROJECT_ROOT)

    handler = lambda *h_args, **h_kwargs: NoCacheRequestHandler(
        *h_args,
        directory=str(PROJECT_ROOT),
        **h_kwargs,
    )

    try:
        server = ThreadingHTTPServer((args.host, args.port), handler)
    except OSError as error:
        print(f"Failed to start server on {args.host}:{args.port}: {error}", file=sys.stderr)
        return 1

    local_url = build_url(args.host, args.port, args.page)
    lan_ip = get_local_ip()

    print("FloatyJS local server is running.")
    print(f"Project root: {PROJECT_ROOT}")
    print(f"Local URL:    {local_url}")
    if lan_ip and args.host in {"0.0.0.0", "::"}:
        print(f"LAN URL:      http://{lan_ip}:{args.port}/{args.page.lstrip('/')}")
    print("Press Ctrl+C to stop.")

    if not args.no_browser:
        threading.Thread(
            target=open_browser_later,
            args=(local_url,),
            daemon=True,
        ).start()

    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nShutting down server...")
    finally:
        server.server_close()

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
