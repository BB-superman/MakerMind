"""Index one public PCB per repository. Keep metadata only, no redistribution."""
import concurrent.futures, hashlib, json, re, subprocess, sys
from pathlib import Path
from xml.etree import ElementTree as ET


def api(path, raw=False):
    args = ["gh","api",path]
    if raw:
        args += ["-H","Accept: application/vnd.github.raw+json"]
    return subprocess.run(args, capture_output=True, timeout=60, check=True).stdout


def measure(raw):
    if raw.lstrip().startswith(b"(kicad_pcb"):
        text = raw.decode("utf8")
        count = lambda tag: len(re.findall(r"\("+tag+r"\s", text))
        # Legacy KiCad boards can name inner copper GND or VCC.
        layers = re.findall(r'\(\d+\s+(?:"(?:[^"\\]|\\.)*"|[^\s"]+)\s+(?:signal|power|mixed|jumper)\b', text)
        return [count("(?:module|footprint)"),count("pad"),count("segment"),count("via"),len(layers)]
    board = ET.fromstring(raw).find("drawing/board")
    packages = {(lib.get("name"),p.get("name")):len(p.findall("smd"))+len(p.findall("pad"))
                for lib in board.findall("libraries/library") for p in lib.findall("packages/package")}
    parts = board.findall("elements/element")
    setup = board.find("designrules/param[@name='layerSetup']")
    return [len(parts),sum(packages[(p.get("library"),p.get("package"))] for p in parts),
            len(board.findall("signals/signal/wire")),len(board.findall("signals/signal/via")),
            len(set(re.findall(r"\d+",setup.get("value")))) if setup is not None else None]


def index(repo):
    try:
        tree=json.loads(api(f"repos/{repo}/git/trees/HEAD?recursive=1"))
        files=[i for i in tree["tree"] if i["type"]=="blob" and i["path"].lower().endswith((".kicad_pcb",".brd"))
               and not re.search(r"backup|autosave|paneliz",i["path"],re.I)]
        for item in sorted(files,key=lambda f:-f["size"])[:3]:
            raw=api(f"repos/{repo}/git/blobs/"+item["sha"],True)
            if hashlib.sha1(b"blob "+str(len(raw)).encode()+b"\0"+raw).hexdigest()!=item["sha"]:
                raise ValueError("blob mismatch")
            try:
                metrics=measure(raw)
            except (ValueError,KeyError,ET.ParseError,AttributeError):
                continue
            if min(metrics[:3])<1:
                continue
            return dict(repo=repo,path=item["path"],tree=tree["sha"],blob=item["sha"],
                        sha256=hashlib.sha256(raw).hexdigest(),**dict(zip(["placements","pads","segments","vias","layers"],metrics)))
        raise ValueError("no supported routed source")
    except Exception as exc:
        return dict(repo=repo,error=str(exc)[:160])


if __name__=="__main__":
    with concurrent.futures.ThreadPoolExecutor(4) as pool:
        for record in pool.map(index,Path(sys.argv[1]).read_text(encoding="utf-8-sig").splitlines()):
            print(json.dumps(record),flush=True)
