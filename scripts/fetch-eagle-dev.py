"""Populate the private, ignored EAGLE development cache from frozen Git objects."""
import hashlib
import io
import json
import runpy
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT / "local-data/whole-eagle"
REV = "1dcea854ca9d13f68a98ca7e3a41a78f4a332d7c"
api = runpy.run_path(str(ROOT / "scripts/index-public-boards.py"))["api"]


def fetch():
    archive = api(f"repos/zsy-smu/easyeda-pcb-design/zipball/{REV}")
    with zipfile.ZipFile(io.BytesIO(archive)) as z:
        for item in z.namelist():
            prefix, _, path = item.partition("/")
            if not prefix.endswith(REV[:7]):
                raise ValueError(prefix)
            if path in ("LICENSE", "assets/board-corpus.json") or (
                Path(path).parent == Path("scripts") and path.endswith(".py")
            ):
                target = CACHE / path
                target.parent.mkdir(parents=True, exist_ok=True)
                target.write_bytes(z.read(item))
    for line in (ROOT / "benchmarks/hardware/boards.jsonl").read_text().splitlines():
        m = json.loads(line)
        if m["split"] != "development" or not m["path"].endswith(".brd"):
            continue
        file = CACHE / (m["blob"] + ".brd")
        if file.exists() and hashlib.sha256(file.read_bytes()).hexdigest() == m["sha256"]:
            continue
        raw = api(f"repos/{m['repo']}/git/blobs/{m['blob']}", True)
        if hashlib.sha256(raw).hexdigest() != m["sha256"]:
            raise ValueError(m["repo"])
        file.write_bytes(raw)


if __name__ == "__main__":
    fetch()
