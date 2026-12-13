"""Build a clean static output bundle in dist/ for Cloudflare Pages."""

from __future__ import annotations

import json
import shutil
import sys
from pathlib import Path

MAX_FILE_BYTES = 25 * 1024 * 1024  # 25 MiB Cloudflare Pages limit
MAX_FILE_COUNT = 20_000
IGNORE_NAMES = {"__pycache__", ".DS_Store", "Thumbs.db"}
ASSET_DIRS = ("css", "js", "mjs", "assets", "vendor")
FORBIDDEN_DIRS = ("tests", "server", "anti-slop", "tools", "cloudflare", "functions")
FORBIDDEN_FILES = ("Start Game.cmd", "Dockerfile", "docker-compose.yml", "wrangler.toml")

HEADERS_CONTENT = """/*
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
  Permissions-Policy: camera=(), microphone=(), geolocation=()

/
  Cache-Control: public, max-age=0, must-revalidate

/index.html
  Cache-Control: public, max-age=0, must-revalidate

/css/*
  Cache-Control: public, max-age=3600, stale-while-revalidate=86400

/js/*
  Cache-Control: public, max-age=3600, stale-while-revalidate=86400

/mjs/*
  Cache-Control: public, max-age=3600, stale-while-revalidate=86400

/assets/*
  Cache-Control: public, max-age=604800, stale-while-revalidate=86400

/assets/manifest.json
  Cache-Control: public, max-age=300, must-revalidate

/vendor/*
  Cache-Control: public, max-age=31536000, immutable
"""


def _ignore_filter(_directory: str, names: list[str]) -> set[str]:
    return {name for name in names if name in IGNORE_NAMES or name.endswith((".pyc", ".pyo"))}


def build_pages(root: Path) -> None:
    dist = root / "dist"
    if dist.exists():
        shutil.rmtree(dist)
    dist.mkdir(parents=True, exist_ok=True)

    index_src = root / "html" / "index.html"
    if not index_src.is_file():
        raise FileNotFoundError(f"Missing entry HTML: {index_src}")
    shutil.copy2(index_src, dist / "index.html")

    for dirname in ASSET_DIRS:
        src_dir = root / dirname
        if not src_dir.is_dir():
            raise FileNotFoundError(f"Missing required directory: {src_dir}")
        shutil.copytree(src_dir, dist / dirname, ignore=_ignore_filter)

    (dist / "_headers").write_text(HEADERS_CONTENT, encoding="utf-8", newline="\n")

    # Validate output bundle
    assert (dist / "index.html").is_file(), "dist/index.html missing"

    manifest_path = dist / "assets" / "manifest.json"
    if not manifest_path.is_file():
        raise FileNotFoundError(f"Missing asset manifest: {manifest_path}")
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    for key, entry in manifest.items():
        rel_url = entry["url"] if isinstance(entry, dict) else entry
        target = dist / rel_url
        if not target.is_file():
            raise FileNotFoundError(f"Manifest entry '{key}' missing from dist: {target}")

    bgm_path = dist / "assets" / "audio" / "andriih-cozy-soulful-music-599220.mp3"
    if not bgm_path.is_file():
        raise FileNotFoundError(f"Missing BGM audio: {bgm_path}")

    for forbidden in FORBIDDEN_DIRS:
        if (dist / forbidden).exists():
            raise RuntimeError(f"Forbidden dev directory leaked into dist: {forbidden}")
    for forbidden_file in FORBIDDEN_FILES:
        if (dist / forbidden_file).exists():
            raise RuntimeError(f"Forbidden dev file leaked into dist: {forbidden_file}")

    all_files = [p for p in dist.rglob("*") if p.is_file()]
    if len(all_files) >= MAX_FILE_COUNT:
        raise RuntimeError(f"File count {len(all_files)} exceeds limit {MAX_FILE_COUNT}")

    total_bytes = 0
    largest_path: Path | None = None
    largest_size = -1
    for path in all_files:
        size = path.stat().st_size
        if size > MAX_FILE_BYTES:
            raise RuntimeError(
                f"File {path.relative_to(dist)} ({size} bytes) exceeds 25 MiB limit"
            )
        total_bytes += size
        if size > largest_size:
            largest_size = size
            largest_path = path

    largest_rel = largest_path.relative_to(dist).as_posix() if largest_path else "none"
    print(
        f"Built dist/ successfully: {len(all_files)} files, "
        f"{total_bytes / (1024 * 1024):.2f} MiB total, "
        f"largest: {largest_rel} ({largest_size / (1024 * 1024):.2f} MiB)"
    )


if __name__ == "__main__":
    repo_root = Path(__file__).resolve().parent.parent
    try:
        build_pages(repo_root)
    except Exception as exc:
        print(f"Build failed: {exc}", file=sys.stderr)
        sys.exit(1)
