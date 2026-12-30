"""Verify the frozen manifest. Pass a repository name to replay a pinned measurement."""
import json
import runpy
import sys
from collections import Counter
from hashlib import sha256
from pathlib import Path

root = Path(__file__).resolve().parents[1]
records = [json.loads(line) for line in (root / "benchmarks/hardware/boards.jsonl").read_text().splitlines()]
families = {}
for board in records:
    if families.setdefault(board["family"], board["split"]) != board["split"]:
        raise ValueError("Family leakage: " + board["family"])
for key in ("repo", "blob", "sha256"):
    if len({b[key].lower() for b in records}) != len(records):
        raise ValueError("Duplicate " + key)
if len(families) < 100 or set(families.values()) != {"development", "validation", "blind"}:
    raise ValueError("Insufficient coverage")
print(len(records), "boards", len(families), "families", Counter(families.values()))

indexer = runpy.run_path(str(root / "scripts/index-public-boards.py"))
for repo in sys.argv[1:]:
    board = next(b for b in records if b["repo"] == repo)
    raw = indexer["api"](f"repos/{repo}/git/blobs/{board['blob']}", True)
    if sha256(raw).hexdigest() != board["sha256"]:
        raise ValueError("Source mismatch: " + repo)
    if indexer["measure"](raw) != [board[k] for k in ("placements","pads","segments","vias","layers")]:
        raise ValueError("Geometry mismatch: " + repo)
    print(repo, "reproduced")
