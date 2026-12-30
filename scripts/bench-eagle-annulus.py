"""Re-test blocked development inputs without changing any board geometry or rules."""
import hashlib
import json
import runpy
import sys
from concurrent.futures import ProcessPoolExecutor
from importlib import import_module
from multiprocessing import get_context
from pathlib import Path
from tempfile import TemporaryDirectory

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
SOLVER = ROOT / "local-data/whole-eagle/scripts"
EXPECTED = "fcb37970accf319a0739d3e3e1b8da890272ca7c6edb0330aea664f026e1d407"
REASON = "Route only unrouted nets. Existing copper is fixed."
validation = runpy.run_path(str(HERE / "validate-eagle-whole.py"))


def install_adapter():
    # Load only the pinned MIT planner with an additional input predicate.
    # Do not modify the cache or the archived baseline.
    source = (SOLVER / "plan_board_routes.py").read_bytes()
    if hashlib.sha256(source).hexdigest() != EXPECTED:
        raise ValueError("planner revision changed")
    old = 'and parent["layers"] == o["layers"]'
    new = 'and (parent["layers"] == o["layers"] or plated_extension(parent, o, holes))'
    if source.count(old.encode()) != 1 or "plan_board_routes" in sys.modules:
        raise ValueError("unexpected planner import state")
    with TemporaryDirectory() as tmp:
        module = Path(tmp)/"plan_board_routes.py"
        module.write_text("from eagle_annulus import plated_extension\n" +
                          source.decode().replace(old, new), encoding="utf8")
        original_path = sys.path.copy()
        sys.path[:0] = [tmp, str(SOLVER)]
        try:
            planner = import_module("plan_board_routes")
            if Path(planner.__file__) != module:
                raise RuntimeError("adapter not active")
        finally:
            sys.path[:] = original_path


def run(pair):
    return validation["execute"](*pair)


def main():
    baseline = [json.loads(l) for l in (ROOT/"docs/reports/84-eagle.jsonl").read_bytes().splitlines()]
    development = {m["blob"]:m for m in map(json.loads, (ROOT/"benchmarks/hardware/boards.jsonl").read_bytes().splitlines())
                   if m["split"] == "development" and m["path"].endswith(".brd")}
    modes = validation["MODES"]
    for prior in baseline:
        if prior.get("blocked") != REASON:
            continue
        meta = development[prior["blob"]]
        validation["fetch"](meta)
        original, _ = run((meta, "baseline"))
        if original.get("blocked") != REASON or original["inputHash"] != prior["inputHash"]:
            raise ValueError("failed to reproduce report 84")
        with ProcessPoolExecutor(max_workers=4, mp_context=get_context("spawn"), initializer=install_adapter) as pool:
            batch = list(pool.map(run, [(meta, mode) for mode in modes]))
        row = batch[0][0]
        if any(result != row for result, _ in batch) or row["inputHash"] != original["inputHash"]:
            raise ValueError("mixed inputs")
        row["priorBlocked"] = REASON
        if not row.get("blocked"):
            row["runs"] = [result for _, result in batch]
        print(json.dumps(row, ensure_ascii=False))


if __name__ == "__main__":
    main()
