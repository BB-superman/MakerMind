"""Pinned text cache for research. No extraction of paths or execution of foreign code."""
import io,subprocess,zipfile,hashlib
from hardware_inventory import cache,read,reports,json,cf,gzip,Path,Counter
out=cache.parent/'h2-text'
extensions=set('md mdx txt rst py js ts mjs cjs jsx tsx yaml yml json jsonl toml csv html rs cpp h hpp c go lua sh ps1 ipynb ini xml cir spice scad java cs svg'.split())
def process(d):
    repo=d['repo']
    with gzip.open(cache/(repo.replace('/','--')+'.json.gz'),'rt',encoding='utf8') as f:tree=json.load(f)
    assert tree['sha']==d['commit']
    rows=[]
    for t in tree['tree']:
        if t['type']!='blob':continue
        p=t['path']
        state='pending' if p.split('.')[-1].lower() in extensions or p in d['licenseFiles'] else 'other-format'
        if t['size']>1500000:state='large-review'
        if state=='pending' and (out/t['sha']).exists():state='cached'
        rows.append([p,t['sha'],state])
    if sum(a[2]=='pending' for a in rows)>1:
        try:
            url=f"https://codeload.github.com/{repo}/zip/{d['commit']}"
            js="fetch(process.argv[1]).then(async r=>{if(!r.ok)throw Error(r.status);process.stdout.write(Buffer.from(await r.arrayBuffer()))})"
            data=subprocess.run(['node','-e',js,url],timeout=45,capture_output=True,check=True).stdout
            z=zipfile.ZipFile(io.BytesIO(data))
            names={name.split('/',1)[-1]:name for name in z.namelist()}
            for a in rows:
                p,sha,state=a
                if state!='pending' or p not in names:continue
                if z.getinfo(names[p]).file_size>1500000:continue
                b=z.read(names[p])
                if hashlib.sha1(b'blob '+str(len(b)).encode()+b'\0'+b).hexdigest()!=sha:continue
                if b'\0' in b and b[:2] not in (b'\xff\xfe',b'\xfe\xff'):a[2]='binary';continue
                try:b.decode('utf16' if b[:2] in (b'\xff\xfe',b'\xfe\xff') else 'utf8')
                except UnicodeError:a[2]='encoding-review';continue
                (out/sha).write_bytes(gzip.compress(b,mtime=0))
                a[2]='cached'
        except Exception as e:
            print(repo,str(e)[:100],flush=True)
            return dict(repo=repo,commit=d["commit"],files=rows)
    for row in rows:
        if row[2]!='pending':continue
        path,sha,_=row
        try:
            b=subprocess.run(['gh','api','-H','Accept: application/vnd.github.raw+json',f'repos/{repo}/git/blobs/{sha}'],capture_output=True,timeout=15,check=True).stdout
            if hashlib.sha1(b'blob '+str(len(b)).encode()+b'\0'+b).hexdigest()==sha:
                b.decode('utf16' if b[:2] in (b'\xff\xfe',b'\xfe\xff') else 'utf8')
                (out/sha).write_bytes(gzip.compress(b,mtime=0))
                row[2]='cached'
        except Exception as exc:print(repo,path,str(exc)[:100])
    return dict(repo=repo,commit=d['commit'],files=rows)
if __name__=='__main__':
    out.mkdir(exist_ok=True)
    with cf.ThreadPoolExecutor(5) as pool:
        result=list(pool.map(process,read('h1-trees')[:44]))
    print(Counter(a[2] for r in result for a in r['files']))
    (reports/'h2-files.json').write_text(json.dumps(result,ensure_ascii=False),encoding='utf8')
