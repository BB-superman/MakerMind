"""Assemble user-facing assets and a separate reproducible project archive."""
from pathlib import Path
import sys
from zipfile import ZipFile, ZIP_DEFLATED

root=Path(sys.argv[1]).resolve()
items=['整机.png','正面.png','背面.png','宣发海报.png','产品说明书.pdf','产品说明书.md',
       '爆炸视图.png','装配动画.mp4','产品宣传片.mp4']
if Path('PCB.png').exists():
    items.append('PCB.png')
items.extend(str(path) for path in Path('插图').glob('*.png'))
with ZipFile('产品资料.zip','w',compression=ZIP_DEFLATED) as archive:
    for item in items:
        archive.write(item)

with ZipFile('整机工程.zip','w',compression=ZIP_DEFLATED) as archive:
    for section in ('设计','机械','固件'):
        for path in (root/section).rglob('*'):
            key=path.relative_to(root)
            if set(key.parts).intersection({'node_modules','.pio','.git','整机交付','工程核验','主对话.json','制作素材'}):
                continue
            if path.is_symlink() or path.resolve()!=path or not path.is_file():
                continue
            if path.suffix in ('.tmp','.log','.pyc') or path.name in ('整机工程.zip','产品资料.zip'):
                continue
            if any(part.startswith('.') for part in key.parts) or path.suffix.lower() in {'.pem','.key','.pfx','.p12'}:
                continue
            archive.write(path,key)
    for name in items+['说明书预览.png','海报预览.png','爆炸预览.png']:
        archive.write(name,'文档/'+name)
    if Path('events.txt').exists():
        for name in ['events.txt','预设.txt','geometry.json','face.png','interior.png','内容.json',
                     *[f'oled{i}.raw' for i in range(3)],*[f'Key{i}.png' for i in range(6)],*[f'Cu{i}.png' for i in range(4)]]:
            archive.write(name,'文档/'+name)
        for name in ['deck_guide.py','deck_movie.py','deck-events.cpp','copper-art.py','studio.py','MakerMind-logo.png']:
            archive.write(Path(__file__).with_name(name),'文档/'+name)
        archive.writestr('文档/重新制作.txt','Windows 环境，安装 Pillow、NumPy 和 imageio-ffmpeg。进入文档目录，运行 python deck_guide.py 或 python deck_movie.py。更改固件后需重新生成事件与 OLED 位图。')
for name in ('产品资料.zip','整机工程.zip'):
    with ZipFile(name) as archive:
        if archive.testzip():
            raise ValueError('压缩包校验失败')
