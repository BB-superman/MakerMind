"""Compare fixed-placement EAGLE subset plans using the external upstream replay engine."""
import json
import sys
from pathlib import Path
from time import perf_counter

MODES = ("baseline", "adaptive", "pin-first", "pin-pair")


def compare(engine, directory, key):
    raw = (directory / (key + ".brd")).read_bytes()
    board, request, _ = engine.normalize(key, raw)
    scores, evidence = {}, {}
    for mode in MODES:
        row = evidence[mode] = {}
        start = perf_counter()
        try:
            data = json.loads((directory / f"{key}-{mode}.json").read_bytes())
            expected = dict(request)
            if mode != "baseline":
                expected["adaptive"] = True
            if mode.startswith("pin-"):
                expected["twoLayerStrategy"] = mode
            if data["key"] != key or data["request"] != expected:
                raise ValueError("constraint mismatch")
            plan = data["plan"]
            row["expansions"] = plan["expansions"]
            if plan["status"] != "CANDIDATE" or plan["unresolved"]:
                row["unresolved"] = plan["unresolved"]
                raise ValueError("incomplete")
            links = plan["connections"]
            if any(c["widthFallbackUsed"] or c["status"] != "CANDIDATE" for c in links):
                raise ValueError("invalid link")
            metrics = engine.replay(board, expected, links)
            if metrics != plan["metrics"]:
                raise ValueError("metrics mismatch")
            scores[mode] = row["score"] = [metrics[k] for k in ("nominalCost","vias","bends")]
        except (ValueError, KeyError, OSError, TypeError) as exc:
            row["rejected"] = str(exc)
        row["reviewMs"] = round(1000 * (perf_counter() - start), 2)
    return dict(key=key, source=request["sourceRevision"], scope="ordinary-subset",
                selected=min(scores, key=scores.get) if scores else None, evidence=evidence)


if __name__ == "__main__":
    # Use the audited external checkout. No downloaded Skill code is auto-executed.
    from benchmark_board_corpus import CASES
    import benchmark_board_corpus as engine
    directory, split = sys.argv[1:]
    for key, fixture in CASES.items():
        if fixture["split"] == split:
            print(json.dumps(compare(engine, Path(directory), key)), flush=True)
