"""MakerDeck M5 consumer documentation and firmware-driven scene assets."""
import json
import os
from functools import lru_cache
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont, ImageOps

ink, paper, muted = '#16191f', '#f6f4ee', '#575e68'
orange, white = '#ff8645', '#ffffff'
modes = ['办公','编程','剪辑']
names = dict(zip('COPY PASTE UNDO REDO SHOT LOCK SAVE FIND REPL NOTE RUN TERM CUT IN OUT PLAY EXPORT'.split(),
                 '复制 粘贴 撤销 重做 区域截图 锁屏 保存 查找 替换 行注释 运行 终端 切割 入点 出点 播放或暂停 导出'.split()))
codes = {6:'C',25:'V',29:'Z',28:'Y',22:'S',15:'L',9:'F',11:'H',56:'/',62:'F5',53:'`',14:'K',12:'I',18:'O',44:'Space',16:'M'}
events = {}
for line in Path('events.txt').read_text().splitlines():
    m, k, label, kind, mod, value = line.split()
    events[int(m),int(k)] = (label,int(kind),int(mod),int(value))
if len(events)!=36:
    raise ValueError('固件事件不完整')
for row in Path('预设.txt').read_text(encoding='utf-8-sig').splitlines():
    if row.startswith('SET '):
        _,m,k,label,*args = row.split()
        if events[int(m),int(k)] != (label,*map(int,args)):
            raise ValueError('预设与固件不一致 '+row)

parts = {p['name']:p['bounds'] for p in json.loads(Path('geometry.json').read_bytes())}
def center(name):
    return [(x+y)/2 for x,y in zip(*parts[name])]
if not center('LeftPort')[0]<center('Glass')[0]<center('Slider')[0]:
    raise ValueError('请核对接口方向')
order = sorted(range(6), key=lambda i:(-center('Key'+str(i))[1],center('Key'+str(i))[0]))
size = [round(max(b[1][i] for b in parts.values())-min(b[0][i] for b in parts.values()),1) for i in range(3)]

def action(mode,key):
    label,kind,mod,code = events[mode,key]
    shortcut = [name for bit,name in [(1,'Ctrl'),(2,'Shift'),(4,'Alt'),(8,'Win')] if mod & bit]
    return names[label], ' + '.join(shortcut+[codes[code]])

@lru_cache(None)
def font(px,bold=False):
    return ImageFont.truetype(str(Path(os.environ['WINDIR'])/'Fonts'/('msyhbd.ttc' if bold else 'msyh.ttc')),px)

def text(im,x,y,value,px,color=ink,bold=False,anchor='lt'):
    ImageDraw.Draw(im).text((x,y),value,font=font(px,bold),fill=color,anchor=anchor)

def paste(im,src,box):
    x,y,w,h = box
    obj = ImageOps.contain(src,(w,h),Image.Resampling.LANCZOS)
    im.paste(obj,(x+(w-obj.width)//2,y+(h-obj.height)//2),obj if obj.mode=='RGBA' else None)

@lru_cache(None)
def screen(mode):
    data = Path(f'oled{mode}.raw').read_bytes()
    return Image.frombytes('L',(128,64),bytes(255 if data[x+y//8*128] & (1<<(y%8)) else 0 for y in range(64) for x in range(128))).convert('RGB').convert('L')

def display(mode):
    return ImageOps.colorize(screen(mode),'#071519','#bbfcfc')

@lru_cache(24)
def face(mode,key=-1):
    im = Image.open('face.png' if key<0 else f'Key{order[key]}.png').convert('RGBA')
    if mode>=0:
        im.paste(display(mode).resize((212,106),Image.Resampling.NEAREST),(461,417))
    return im

def diagram(mode):
    im=face(mode).copy()
    d=ImageDraw.Draw(im)
    for i in range(6):
        x,y = 368+i%3*199,723+i//3*199
        name,hotkey=action(mode,i)
        d.rounded_rectangle((x-88,y-86,x+88,y+86),30,[orange,'#9ee2c9','#c1b6ff'][mode])
        text(im,x,y-24,name,30,ink,True,'mm')
        text(im,x,y+28,hotkey,19,ink,False,'mm')
    return im

logo=Image.open(Path(__file__).with_name('MakerMind-logo.png')).convert('RGBA')
hero=Image.open('整机.png').convert('RGBA')
titles=['MakerDeck Mini','认识你的键盘','第一次连接','办公模式','编程模式','剪辑模式','自定义快捷键','常见问题','规格与维护']
steps=[
 [],
 [('左旋钮','旋转调节音量，短按切换静音。'),('右旋钮','长按 0.8 秒切换模式，短按控制媒体播放。'),('中间的 OLED','上方显示模式和连接状态，下方对应两排按键。')],
 [('接上数据线','用 USB-C 数据线连接左侧接口与电脑，打开右侧开关。'),('找到 OFFICE','确认屏幕显示 USB。长按右旋钮 0.8 秒并松开，逐次切换。'),('试一次复制','选中文字，按左上键。把光标移到空行，按上排中键粘贴。'),('改用蓝牙','电池有电时拔下数据线，在电脑蓝牙列表选 MakerDeck Mini。')],
 [('整理一段文字','选中文本后按左上键复制，移到目标位置按上排中键粘贴。'),('贴错了怎么办？','按右上键撤销。想恢复刚才的操作，按左下键重做。'),('浏览长文','转动右旋钮上下滚动。右下键会锁定 Windows。')],
 [('打开代码文件','用 VS Code 打开工程，按左上键保存当前文件。'),('启动调试','选好调试环境，按下排中键发送 F5。首次使用可能需要选配置。'),('调整字号','转动右旋钮发送 Ctrl + = 或 Ctrl + -，缩放编辑界面。')],
 [('找到切点','在剪辑软件中选中时间线，转动右旋钮，用方向键逐帧定位。'),('播放与切割','按下排中键播放，再按一次暂停。按左上键在播放头处切割。'),('设置范围','用右上键和左下键标记入点与出点。快捷键按 Premiere 风格示例。')],
 [('打开配置工具','在 Windows 上用数据线连接。打开固件目录里的 tools / MakerDeck.cmd。'),('把复制换成全选','选择串口，找到办公模式的第一行 SET，用下方新行替换整行。'),('保存并写入','点「另存配置」，再点「写入整套配置」。看到保存成功后再拔线。'),('验证或还原','在文档中按左上键测试全选。要恢复预设，打开原预设文件再写入。')],
 [('屏幕黑了，按键也没反应？','闲置 30 秒熄屏。电池供电闲置 5 分钟后深睡，按机械键唤醒再操作。'),('蓝牙连上了，为什么没输入？','有线数据连接优先。拔下数据线，在电脑上重新选择 MakerDeck Mini。'),('怎样判断充电状态？','接入 USB 电源后查看 CHG。LOW 表示电量低，CHECK 提示检查电池。'),('快捷键发错了怎么办？','核对屏幕模式和软件键位。用「打开配置」载入保存的文件再写入。')],
 [('外形尺寸（含旋钮与脚垫）',' × '.join(f'{v:g}' for v in size)+' mm    ·    宽 × 深 × 高'),('连接与显示','USB-C 数据接口、蓝牙低功耗连接、128 × 64 OLED。'),('维护','关机、拔线，用柔软干布清洁。电池鼓包或异常发热时停止使用。')]]
def manual():
    pages=[]
    md=[]
    art=Path('插图')
    art.mkdir(exist_ok=True)
    for i,title in enumerate(titles):
        im=Image.new('RGB',(1440,1920),ink if not i else paper)
        color=white if not i else ink
        paste(im,logo,(86,72,84,70))
        text(im,184,92,'MakerMind',31,color,True)
        text(im,1340,94,'M5   /   '+str(i+1).zfill(2),28,color,True,'rt')
        text(im,94,207,title,110 if not i else 81,color,True)
        md.append('## '+title)
        if i==0:
            text(im,100,398,'无线机械宏键盘    /    使用指南',42,orange,True)
            graphic=hero
            paste(im,graphic,(25,420,1390,1350))
            text(im,100,1750,'六个按键，三套工作方式。',47,white,True)
        elif i==1:
            graphic=face(0).copy()
            for x,y,word in [(64,180,'USB-C'),(1050,662,'电源')]:
                ImageDraw.Draw(graphic).rounded_rectangle((x-63,y-28,x+63,y+28),16,orange)
                text(graphic,x,y,word,28,ink,True,'mm')
            paste(im,graphic,(260,320,920,915))
        elif i in (3,4,5):
            graphic=diagram(i-3)
            paste(im,graphic,(253,310,934,934))
            md.extend(f'{k+1}. '+ ' · '.join(action(i-3,k)) for k in range(6))
        elif i==6:
            graphic=Image.new('RGB',(1240,440),ink)
            for n,s in enumerate(['SET 0 0 COPY 1 1 6','SET 0 0 ALL 1 1 4']):
                text(graphic,68,64+175*n,['原行   /   Ctrl + C','新行   /   Ctrl + A'][n],30,orange,True)
                text(graphic,68,120+175*n,s,55,white,True)
                md.append('`'+s+'`')
            paste(im,graphic,(100,395,1240,440))
        elif i in (2,7):
            graphic=Image.new('RGB',(1240,480),ink)
            for m in range(3):
                graphic.paste(display(m).resize((368,184),Image.Resampling.NEAREST),(22+m*413,90))
                text(graphic,206+m*413,355,modes[m],40,white,True,'mm')
            paste(im,graphic,(100,360,1240,480))
        else:
            graphic=Image.open('正面.png').convert('RGBA')
            paste(im,graphic,(40,290,1360,950))
        graphic.save(art/f'{i+1}.png')
        md.append(f'![{title}](插图/{i+1}.png)')
        y=915 if len(steps[i])==4 else 1272
        for j,(head,body) in enumerate(steps[i]):
            ImageDraw.Draw(im).line((100,y,1340,y),fill='#c6c6bf',width=2)
            text(im,100,y+34,str(j+1).zfill(2),33,'#ad4216',True)
            text(im,195,y+28,head,38,ink,True)
            if font(30).getlength(body)>1160: raise ValueError(body)
            text(im,195,y+96,body,30,muted)
            md.append('### '+head+'\n\n'+body)
            y+=220 if len(steps[i])==4 else 177
        if i:
            text(im,100,1840,'MakerDeck Mini     /     M5 工程样机',25,muted)
        pages.append(im)
    pages[0].save('产品说明书.pdf',save_all=True,append_images=pages[1:],resolution=180,quality=95)
    Path('产品说明书.md').write_text('\n\n'.join(md),encoding='utf8')
    preview=Image.new('RGB',(1080,1440),'#dddcd7')
    for i,page in enumerate(pages):
        paste(preview,page,(i%3*360+3,i//3*480+3,354,474))
    preview.save('说明书预览.png')

if __name__=='__main__':
    manual()
