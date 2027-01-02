"""Make a 40 second demo from verified MakerDeck HID reports and Cycles poses."""
from deck_guide import (Image, ImageDraw, Path, events, face, action, ink, white,
                        orange, paper, logo, hero, text, paste, modes, display)
import imageio_ffmpeg as ff
import subprocess
import wave
import numpy as np

# The simulated host responds to the reports, not to a caption timeline.
controls=[(4.75,0),(6.6,1),(8.65,2),(10.12,'hold'),(11.85,0),(13.8,4),
          (16.06,'hold'),(17.2,9),(17.5,9),(17.8,9),(18.3,4),(19.85,4),(20.55,0),
          (22.4,6),(22.7,6),(23,6),(23.3,6),(23.6,6),(24.45,'hold')]
palette=[orange,'#9fe7ca','#c3b3ff']
sound=np.zeros(48000*40)
rng=np.random.default_rng(734)
def hit(t,hz,duration,level):
    s=np.arange(int(48000*duration))/48000
    tone=np.sin(2*np.pi*hz*s)+.45*np.sin(2*np.pi*hz*2.02*s)
    shape=np.exp(-s*5/duration)
    start=int(t*48000)
    sound[start:start+len(s)] += level*shape*(tone+rng.normal(0,.42,len(s)))

for t,k in controls:
    hit(t,185 if k=='hold' or k<6 else 510,.078,.28)
    if k=='hold' or k<6:
        hit(t+(.82 if k=='hold' else .16),760,.048,.116)
for t in [1,4,10,16,22,27,32,37]:
    x=np.arange(16800)/48000
    start=int((t-.22)*48000)
    noise=np.convolve(rng.normal(0,1,len(x)),np.ones(16)/16,mode='same')
    sound[start:start+len(x)]+=.31*noise*np.sin(np.pi*x/.35)**3
with wave.open('操作音.wav','wb') as audio:
    audio.setparams((1,2,48000,len(sound),'NONE','NONE'))
    audio.writeframes((np.clip(sound,-1,1)*30000).astype('<i2').tobytes())

assembly=ff.read_frames('装配动画.mp4')
meta=next(assembly)
interior=Image.open('interior.png').convert('RGBA')
board=Image.open('PCB.png').convert('RGB')
layers=[Image.open(f'Cu{i}.png').resize((342,323),Image.Resampling.LANCZOS) for i in range(4)]

def hardware(mode,t,key,angle,vol):
    pressed=key if type(key)==int and key<6 else -1
    im=face(mode,pressed).copy()
    draw=ImageDraw.Draw(im)
    if mode>=0:
        for i in range(6):
            x,y=368+i%3*199,723+i//3*199
            color=palette[mode]
            rgb=[0,0,0]
            rgb[(mode+2)%3]=230
            rgb[mode]=50+25*i
            draw.rounded_rectangle((x-98,y-97,x+98,y+97),36,outline=tuple(rgb),width=5)
            draw.rounded_rectangle((x-96,y-96,x+96,y+96),34,outline=color,width=7 if i==pressed else 1)
            if i==pressed:
                draw.rounded_rectangle((x-86,y-83,x+86,y+88),30,color)
            text(im,x,y+(10 if i==pressed else 0),events[mode,i][0],29,ink,True,'mm')
    for x,deg in [(221,(vol-30)*3),(912,angle)]:
        y=477
        dial=im.crop((x-95,y-95,x+95,y+95))
        mask=Image.new('L',dial.size)
        ImageDraw.Draw(mask).ellipse((2,2,187,187),255)
        im.paste(dial.rotate(-deg,Image.Resampling.BICUBIC),(x-95,y-95),mask)
    if key=='hold':
        draw.arc((803,368,1021,586),-90,-90+int(360*min(1,t/.8)),orange,12)
    return im

def panel(im,t,mode,report):
    accent=palette[mode]
    d=ImageDraw.Draw(im)
    text(im,100,145,['把文字放到对的位置','改完代码，直接运行','停在想要的那一帧'][mode],62,white,True)
    d.rounded_rectangle((100,295,915,781),25,fill=paper if mode==0 else '#272d37')
    d.line((100,380,915,380),fill='#a9a6a0' if mode==0 else '#454d59',width=2)
    text(im,145,326,['产品周报    /    草稿','main.py     /     '+('已保存' if saved else '编辑中'),'时间线     /     30 fps'][mode],28,ink if mode==0 else white,True)
    if mode==0:
        text(im,150,439,'本周进展',42,ink,True)
        if not clipboard or t<5.98:
            d.rectangle((141,526,493,584),fill='#ffd0ad')
        text(im,150,540,source,34)
        text(im,150,655,paragraph+'│' if t>5.98 else '',34)
    elif mode==1:
        text(im,152,445,'01    keys = 6',39,accent,True)
        text(im,152,529,'02    print(keys * 3)',39,white)
        d.line((100,613,915,613),fill='#46505c',width=2)
        text(im,150,664,'>   '+result,42,accent,True)
    else:
        frame=int(playhead)
        text(im,145,435,f'00 : 00 : {frame//30:02} : {frame%30:02}',50,white,True)
        for j in range(11):
            x=151+j*65
            d.line((x,550,x,567),fill=white,width=2)
        d.rounded_rectangle((150,600,858,694),10,fill=accent)
        cursor=150+int((frame-50)*7)
        if cut: d.rectangle((cursor-5,598,cursor+5,696),fill=ink)
        d.line((cursor,547,cursor,726),fill=orange,width=5)
        text(im,721,454,'播放中' if playing else '暂停',30,white,True)
    text(im,110,866,report,46,accent,True)

def compose(t):
    global mode,angle,vol,clipboard,paragraph,saved,result,playhead,playing,cut,report
    im=Image.new('RGB',(1920,1080),ink)
    d=ImageDraw.Draw(im)
    if t<4:
        paste(im,logo,(123,210,144,115))
        text(im,128,389,'MakerDeck',118,white,True)
        text(im,128,538,'Mini',118,orange,True)
        text(im,135,771,'六键  /  双旋钮  /  三种模式',39,white)
        size=int(867+55*min(t,2))
        paste(im,hardware(-1 if t<1 else 0,0,None,0,30),(1408-size//2,540-size//2,size,size))
    elif t<27:
        active=None
        age=0
        for start,key in controls:
            delta=round(t*30)-round(start*30)
            if 0<=delta<(25 if key=='hold' else 6):
                active,age=key,delta/30
            if key=='hold':
                if delta==24:
                    mode=(mode+1)%3
                    report=modes[mode]+'模式'
                continue
            if delta!=0: continue
            label,kind,mod,code=events[mode,key]
            if key<6:
                report='    /    '.join(action(mode,key))
            if (kind,mod,code)==(1,1,6): clipboard=source
            elif (kind,mod,code)==(1,1,25): paragraph=clipboard
            elif (kind,mod,code)==(1,1,29): paragraph=''
            elif (kind,mod,code)==(1,1,22): saved=True
            elif (kind,mod,code)==(1,0,62) and saved: result=str(6*3)
            elif (kind,mod,code)==(1,0,79):
                playhead+=1
                angle+=18
                report='右旋钮    /    前进一帧'
            elif (kind,mod,code)==(1,0,44): playing=not playing
            elif (kind,mod,code)==(1,1,14): cut=True
            elif (kind,mod,code)==(2,0,233): vol+=4
            else: raise ValueError('演示场景与固件事件不匹配 '+label)
        if playing: playhead+=1
        device=hardware(mode,age,active,angle,vol)
        if t<22:
            panel(im,t,mode,report)
            paste(im,device,(988,95,883,883))
        else:
            paste(im,device.crop((0,267,1152,672)),(170,250,1580,555))
            text(im,960,170,'左旋调音量' if t<24.35 else '长按右旋钮，切换模式',68,white,True,'mm')
            if t<24.35:
                d.rounded_rectangle((630,822,1290,847),12,'#454952')
                d.rounded_rectangle((630,822,630+int(6.6*vol),847),12,orange)
                text(im,960,922,str(vol)+'%',45,white,True,'mm')
            else: text(im,960,866,modes[mode]+'模式',55,orange,True,'mm')
        text(im,100,57,'MakerDeck Mini    /    '+modes[mode],28,palette[mode],True)
        text(im,1810,1010,'固件输入模拟   ·   键位标注',26,'#b9c0cb',False,'rt')
    elif t<32:
        index=round((t-27)*meta['fps'])
        while compose.count<=index:
            compose.current=Image.frombytes('RGB',meta['size'],next(assembly))
            compose.count+=1
        im=compose.current.resize((1920,1080),Image.Resampling.BICUBIC)
    elif t<33.65:
        paste(im,interior,(700,-35,1250,1150))
        text(im,128,355,'主板下方',45,orange,True)
        text(im,128,461,'电池与底壳',88,white,True)
        text(im,128,631,'限位筋固定电池位置',38,white)
    elif t<37:
        if t<34.85:
            x=int(710+160*(t-33.65))
            im.paste(board.crop((x,800,x+1450,2070)).resize((1060,928),Image.Resampling.LANCZOS),(22,76))
        else:
            paste(im,board,(-65,55,1190,960))
        text(im,1120,106,'四层主板',72,white,True)
        for i,layer in enumerate(layers):
            x=1120+i%2*370
            y=253+i//2*362
            im.paste(layer,(x,y))
            if int((t-33.65)*4/3.35)%4==i:
                d.rectangle((x,y,x+342,y+323),outline=orange,width=5)
            text(im,x+12,y+10,'L'+str(i+1),26,white,True)
        text(im,1120,989,'制板文件   /   顶层 · 内层 1 · 内层 2 · 底层',25,white)
    else:
        paste(im,hero,(884,-8,1070,1070))
        paste(im,logo,(118,300,110,90))
        text(im,248,328,'MakerMind',45,white,True)
        text(im,120,483,'MakerDeck Mini',84,white,True)
        text(im,126,658,'指尖切换，专注手头的事。',43,orange,True)
    return im

compose.count=0
mode=angle=0
vol=30
source='完成首轮样机装配。'
clipboard=paragraph=result=''
report='选中需要复制的文字'
saved=playing=cut=False
playhead=75
cmd=[ff.get_ffmpeg_exe(),'-loglevel','error','-y','-f','rawvideo','-pix_fmt','rgb24','-s','1920x1080','-r','30','-i','-',
     '-i','操作音.wav','-c:v','libx264','-crf','16','-preset','veryfast','-pix_fmt','yuv420p','-c:a','aac','-movflags','+faststart','产品宣传片.mp4']
with subprocess.Popen(cmd,stdin=subprocess.PIPE) as encoder:
    for frame in range(1200):
        if frame%120==0: print(frame,flush=True)
        encoder.stdin.write(compose(frame/30).tobytes())
    encoder.stdin.close()
    if encoder.wait(): raise RuntimeError('宣传片编码失败')
for _ in assembly:
    pass
if ff.count_frames_and_secs('产品宣传片.mp4')!=(1200,40.0):
    raise RuntimeError('帧数不符')
