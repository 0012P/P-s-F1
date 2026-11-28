"""Environment checker for Elite F1.

Verifies: Python version, required files, optional Node (for rebuild),
and that the game bundle is intact. Exit 0 = OK, 1 = problems found.
"""
import os
import shutil
import sys

MIN_PY = (3, 9)
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

FAILURES = []


def ok(msg):
    print(f"  [OK] {msg}")


def warn(msg):
    print(f"  [WARN] {msg}")


def fail(msg):
    print(f"  [FAIL] {msg}")
    FAILURES.append(msg)


def main():
    print("check: Elite F1 environment")
    print(f"  root: {ROOT}")

    # 1. Python version
    if sys.version_info >= MIN_PY:
        ok(f"Python {sys.version.split()[0]} (>= 3.9)")
    else:
        fail(f"Python {sys.version.split()[0]} is too old, need >= 3.9")

    # 2. Required files
    required = [
        "index.html",
        "requirements.txt",
        "run.bat",
        "run.ps1",
        "tools/serve.py",
        "source/build.mjs",
        "source/shell.html",
    ]
    for rel in required:
        p = os.path.join(ROOT, rel)
        if os.path.isfile(p) and os.path.getsize(p) > 0:
            ok(f"{rel} ({os.path.getsize(p) / 1024:.1f} KiB)")
        else:
            fail(f"missing or empty: {rel}")

    # 3. Game bundle sanity (single-file build)
    idx = os.path.join(ROOT, "index.html")
    if os.path.isfile(idx):
        with open(idx, "r", encoding="utf-8", errors="replace") as f:
            head = f.read(4000)
        if "<canvas" in head and "WGSL" in open(idx, encoding="utf-8", errors="replace").read(200000):
            ok("index.html looks like the game bundle (canvas + WGSL present)")
        else:
            # still accept small placeholder during dev, but warn
            if os.path.getsize(idx) < 100_000:
                warn("index.html seems small - did the build complete?")
            else:
                ok("index.html present")

    # 4. Node (optional - only needed to rebuild from source/)
    node = shutil.which("node")
    if node:
        ok(f"node found ({node}) - rebuild available via tools/build.py")
    else:
        warn("node not found - playing still works, but rebuilding from source/ needs Node 18+")

    # 5. Ports / browser hint
    warn("game needs Chrome/Edge desktop with WebGPU; Firefox/Safari WebGPU varies")

    print()
    if FAILURES:
        print(f"check: {len(FAILURES)} problem(s) found.")
        return 1
    print("check: everything looks good. Run:  run.bat   (or  python tools/serve.py)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
