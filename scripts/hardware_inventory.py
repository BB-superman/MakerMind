"""Inventory pinned GitHub trees. No checkout or execution of upstream files."""
import concurrent.futures as cf, json, gzip, subprocess, re
from pathlib import Path
from collections import Counter
reports=Path('docs/reports')
cache=Path('local-data/h1-cache')
def read(key):return json.loads((reports/(key+'.json')).read_text(encoding='utf8'))
def sources():
    pins={}
    for item in read('120-community-detail')['data']+read('120-general')['sources']+read('122-routing')['repositories']+read('122-placement')['sources']:
        pins[item['repo']]=item['commit']
    layout=read('120-layout')
    pins[layout['repo'].split('github.com/')[1]]=layout['commit']
    for repo,d in read('120-official')['repositories'].items():pins['easyeda/'+repo]=d['commit']
    for repo in read('120-discovery')['repos']:pins.setdefault(repo,'HEAD')
    if (reports/'h1-trees.json').exists():
        for row in read('h1-trees'):
            if row.get('commit') and pins.get(row['repo'])=='HEAD':pins[row['repo']]=row['commit']
    return pins
def inventory(pair):
    repo,ref=pair
    path=cache/(repo.replace('/','--')+'.json.gz')
    try:
        if path.exists():
            with gzip.open(path,'rt',encoding='utf8') as f:d=json.load(f)
            if ref!='HEAD' and d['sha']!=ref:raise ValueError('stale tree')
        else:
            r=subprocess.run(['gh','api',f'repos/{repo}/git/trees/{ref}?recursive=1'],timeout=35,capture_output=True)
            if r.returncode:raise ValueError('HTTP '+next(iter(re.findall(r'HTTP (\d+)',r.stderr.decode(errors='replace'))),'unknown'))
            d=json.loads(r.stdout)
            if not d.get('sha') or ref!='HEAD' and d['sha']!=ref:raise ValueError('pin mismatch')
            with gzip.open(path,'wb') as f:f.write(r.stdout)
        files=[t for t in d['tree'] if t['type']=='blob']
        return dict(repo=repo,commit=d['sha'],truncated=d['truncated'],files=len(files),bytes=sum(t.get('size',0) for t in files),
           skills=sum(t['path'].lower().split('/')[-1]=='skill.md' for t in files),
           licenseFiles=[t['path'] for t in files if re.fullmatch(r'(?i)(license|copying)(\.\w+)?',t['path'])])
    except Exception as e:return dict(repo=repo,error=str(e)[:160])
if __name__=='__main__':
    cache.mkdir(parents=True,exist_ok=True)
    pins=sources()
    with cf.ThreadPoolExecutor(5) as pool:
        result=[]
        for row in pool.map(inventory,pins.items()):
            result.append(row)
            if len(result)%50==0:print(len(result),flush=True)
    print(len(result),Counter(r.get('error','ok') for r in result))
    (reports/'h1-trees.json').write_text(json.dumps(result,ensure_ascii=False,indent=1),encoding='utf8')
