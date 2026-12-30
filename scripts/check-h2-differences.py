"""Validate H2 differential reviews against frozen source bytes, including archive members."""
import gzip, hashlib, io, json, re, zipfile
from collections import Counter, defaultdict
from pathlib import Path
from xml.etree import ElementTree as ET

reports = Path("docs/reports")
def read(key):
    return json.loads((reports / (key + ".json")).read_text("utf8"))

def lines_for(path, data):
    if path.endswith(".docx"):
        xml = zipfile.ZipFile(io.BytesIO(data)).read("word/document.xml")
        return ["".join(p.itertext()) for p in ET.fromstring(xml).iterfind(".//{*}p")]
    if path.endswith(".zip"):
        data = zipfile.ZipFile(io.BytesIO(data)).read("jlceda-eda/SKILL.md")
    return data.decode("utf8", "replace").split("\n")

pins = {p["repo"]: dict(p, blob=b) for b, rows in read("h2-pins").items() for p in rows}
reviews, shared = [], defaultdict(list)
for suffix in "abc":
    expected = {r["repo"] for r in read("h3-"+suffix) if r["grade"] in ("B","C")}
    for d in read("h2-diff-"+suffix):
        repo, path, blob = d["repo"], d["path"], d["blob"]
        expected.remove(repo)
        pin = pins[repo]
        assert (path, blob) == (pin["path"], pin["blob"]), repo
        tree = json.loads(gzip.decompress(Path("local-data/h1-cache",repo.replace("/","--")+".json.gz").read_bytes()))
        assert tree["sha"] == pin["commit"] and not tree.get("truncated"), repo
        files = [f for f in tree["tree"] if f["type"]=="blob"]
        assert any(f["path"]==path and f["sha"]==blob for f in files), repo
        for f in files:
            if re.search(r"\.(?:md|py|js|mjs|ts|rs|cpp|go|yaml|yml)$",f["path"],re.I) and f.get("size",0)>=256:
                shared[f["sha"]].append([repo,f["path"]])
        data = gzip.decompress(Path("local-data/h2-text",blob).read_bytes())
        h = hashlib.new("sha256" if len(blob)==64 else "sha1")
        h.update(f"blob {len(data)}\0".encode()+data)
        assert h.hexdigest()==blob, repo
        lines=lines_for(path,data)
        start,end=map(int,re.fullmatch(r"L([0-9]+)-L([0-9]+)",d["lines"]).groups())
        assert 0<start<=end<=len(lines) and "".join(lines[start-1:end]).strip(), repo
        assert all(d[k].strip() for k in ["delta","verify","limit"]), repo
        assert re.fullmatch("[A-Z]+",d["domains"]) and d["decision"] in ("采用","融合","暂缓","排除"),repo
        licenses=[f["path"] for f in files if re.fullmatch(r"(license|copying)(\.\w+)?",f["path"],re.I)]
        reviews.append(dict(repo=repo,commit=pin["commit"],grade=pin["grade"],licenseFiles=licenses,decision=d["decision"]))
    assert not expected
assert len({r["repo"] for r in reviews})==len(reviews)==262
duplicates={b:refs for b,refs in shared.items() if len({r for r,p in refs})>1}
print(Counter(r["decision"] for r in reviews),len(duplicates),sum(not r["licenseFiles"] for r in reviews))
report=dict(scope="B/C 主证据逐项校验。根目录许可文件仅为线索，未确认分发许可。跨仓同对象只标识内容相同，不推断派生关系。DOCX 按 XML 段落含空段，ZIP 按内部 SKILL.md 行号。",reviews=reviews,shared=duplicates)
(reports/"h2-difference-audit.json").write_text(json.dumps(report,ensure_ascii=False,indent=1)+"\n",encoding="utf8",newline="\n")
