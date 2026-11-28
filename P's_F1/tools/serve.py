"""Local dev server for Uno with a Ladder.

Serves the project root over http://localhost:<port>/ with the
COOP/COEP headers the game's worker path wants:

    Cross-Origin-Opener-Policy: same-origin
    Cross-Origin-Embedder-Policy: require-corp

Without them SharedArrayBuffer is unavailable and the game falls back
to the slower synchronous boot path (still works, just slower).
Opens the browser automatically unless --no-browser is given.

Usage:
    python tools/serve.py [--port 8000] [--no-browser] [--dir .]
"""
import argparse
import functools
import http.server
import os
import socket
import threading
import webbrowser

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


class Handler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        # Enable SharedArrayBuffer / crossOriginIsolated where possible.
        self.send_header("Cross-Origin-Opener-Policy", "same-origin")
        self.send_header("Cross-Origin-Embedder-Policy", "require-corp")
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def log_message(self, fmt, *args):
        # Quieter than the default BaseHTTPRequestHandler logging.
        print("  [http] " + fmt % args)


def port_in_use(port):
    # Active check: does something already answer on this port?
    # (Needed because on Windows a bind can succeed even when another
    # app holds the port, which then makes the browser land on the
    # wrong app. A connect test detects the real occupant.)
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.settimeout(0.5)
        try:
            s.connect(("127.0.0.1", port))
            return True
        except OSError:
            return False


def pick_free_port():
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def find_free_port(preferred):
    if preferred and not port_in_use(preferred):
        return preferred
    if preferred:
        print(f"  [http] port {preferred} is already used by another app, picking a free one...")
    return pick_free_port()


def main():
    ap = argparse.ArgumentParser(description="Serve Uno with a Ladder locally")
    ap.add_argument("--port", type=int, default=8000)
    ap.add_argument("--no-browser", action="store_true")
    ap.add_argument("--dir", default=ROOT)
    args = ap.parse_args()

    os.chdir(args.dir)
    port = find_free_port(args.port)
    url = f"http://localhost:{port}/index.html"

    handler = functools.partial(Handler, directory=args.dir)
    try:
        server = http.server.ThreadingHTTPServer(("127.0.0.1", port), handler)
    except OSError:
        # Lost a race for the port (or Windows double-bind quirk):
        # fall back to a guaranteed-free one.
        port = pick_free_port()
        url = f"http://localhost:{port}/index.html"
        server = http.server.ThreadingHTTPServer(("127.0.0.1", port), handler)
    print("")
    print("  ==================================================")
    print("   Uno with a Ladder - local server")
    print(f"   Serving : {args.dir}")
    print(f"   URL     : {url}")
    print("   Browser : Chrome or Edge (desktop) with WebGPU")
    print("   Stop    : Ctrl+C")
    print("  ==================================================")

    if not args.no_browser:
        threading.Timer(0.8, lambda: webbrowser.open(url)).start()
    else:
        print("  (browser auto-open disabled)")

    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\n  [http] stopped.")
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
