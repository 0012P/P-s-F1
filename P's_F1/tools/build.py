"""Rebuild index.html from source/ using Node (no npm packages needed).

Usage:
    python tools/build.py [--src source] [--out index.html] [--min]

Wraps:  node source/build.mjs --src <src> --out <out>
"""
import argparse
import os
import shutil
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def main():
    ap = argparse.ArgumentParser(description="Rebuild the game bundle from source/")
    ap.add_argument("--src", default=os.path.join(ROOT, "source"))
    ap.add_argument("--out", default=os.path.join(ROOT, "index.html"))
    ap.add_argument("--min", action="store_true", help="strip comments/whitespace")
    args = ap.parse_args()

    node = shutil.which("node")
    if not node:
        print("[ERROR] node not found. Install Node.js 18+ from https://nodejs.org/")
        return 1
    build = os.path.join(args.src, "build.mjs")
    if not os.path.isfile(build):
        print(f"[ERROR] missing build script: {build}")
        return 1
    cmd = [node, build, "--src", args.src, "--out", args.out]
    if args.min:
        cmd.append("--min")
    print("  [build] " + " ".join(cmd))
    rc = subprocess.call(cmd)
    if rc != 0:
        print(f"[ERROR] build failed (exit {rc})")
        return rc
    size = os.path.getsize(args.out)
    print(f"  [build] OK -> {args.out} ({size / 1024:.1f} KiB)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
