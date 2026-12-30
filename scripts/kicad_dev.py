"""Cache verified KiCad dev boards only, never evaluation splits."""
from concurrent.futures import ThreadPoolExecutor
import hashlib, json, runpy
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT / "local-data/kicad-dev"
api = runpy.run_path(str(ROOT / "scripts/index-public-boards.py"))["api"]
boards = [m for m in map(json.loads,(ROOT/"benchmarks/hardware/boards.jsonl").read_bytes().splitlines())
          if m["split"] == "development" and m["path"].lower().endswith(".kicad_pcb")]


def source(m):
    file = CACHE / (m["blob"] + ".kicad_pcb")
    data = file.read_bytes() if file.exists() else api(f"repos/{m['repo']}/git/blobs/{m['blob']}",True)
    if hashlib.sha256(data).hexdigest() != m["sha256"]:
        raise ValueError("SHA mismatch")
    if not file.exists():
        file.write_bytes(data)
    return data


def fetch(m):
    try:
        return len(source(m))
    except Exception as e:
        print(m["repo"],str(e),flush=True)
        return 0


if __name__ == "__main__":
    CACHE.mkdir(parents=True,exist_ok=True)
    with ThreadPoolExecutor(5) as pool:
        sizes = list(pool.map(fetch, boards))
        print(len(boards),sizes.count(0),sum(sizes))
