"""Compose a product poster and illustrated guide from the assembly render."""
import json
import os
import sys

selected = set(sys.argv[1:])
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED

from PIL import Image, ImageDraw, ImageFilter, ImageFont, ImageOps

copy = json.loads(Path('内容.json').read_text(encoding='utf-8-sig'))
ink = '#19222b'
muted = '#475260'
accent = '#ba481e'
paper = '#e9edf3'
fonts = Path(os.environ['WINDIR']) / 'Fonts'


def font(size, bold=False):
    return ImageFont.truetype(str(fonts / ('msyhbd.ttc' if bold else 'msyh.ttc')), size)


def text(canvas, xy, value, size, width, color=ink, bold=False):
    if not isinstance(value, str) or not value.strip() or '\n' in value:
        raise ValueError('请填写单行标题或正文')
    draw = ImageDraw.Draw(canvas)
    face = font(size, bold)
    while draw.textlength(value, font=face) > width and size > 24:
        size -= 2
        face = font(size, bold)
    if draw.textlength(value, font=face) > width:
        raise ValueError('请缩短标题 ' + value)
    draw.text(xy, value, fill=color, font=face, anchor='lt')


def product(canvas, box):
    x, y, width, height = box
    obj = ImageOps.contain(hero, (width, height), Image.Resampling.LANCZOS)
    pos = (x + (width-obj.width)//2, y + (height-obj.height)//2)
    mask = Image.new('L', canvas.size)
    mask.paste(obj.getchannel('A'), (pos[0], pos[1]+32))
    canvas.paste('#9ea7ba', (0, 0, *canvas.size), mask.filter(ImageFilter.GaussianBlur(32)))
    canvas.paste(obj, pos, obj)


def body(canvas, value, top):
    if not isinstance(value, str) or not value.strip():
        raise ValueError('请补充操作说明')
    face = font(34)
    draw = ImageDraw.Draw(canvas)
    line = ''
    for char in value + '\n':
        if char == '\n' or draw.textlength(line+char, font=face) > 1390:
            draw.text((110, top), line, fill=muted, font=face, anchor='lt')
            top += 55
            line = ''
        if char != '\n':
            line += char
    return top


hero = Image.open('整机.png').convert('RGBA')
hero = hero.crop(hero.getbbox())
name = copy['name']
edition = copy['edition']
features = copy['features']
sections = copy['sections']
if len(features) != 3 or len(sections) < 3:
    raise ValueError('请提供三个产品亮点和至少三节使用说明')

def latin(canvas, xy, value, size, width, color, weight=710):
    while True:
        face = ImageFont.truetype(str(Path(__file__).with_name('Inter.ttf')), size)
        face.set_variation_by_axes([32, weight])
        if face.getlength(value) <= width or size <= 22:
            break
        size -= 2
    ImageDraw.Draw(canvas).text(xy, value, fill=color, font=face, anchor='lt')


logo = Image.open(Path(__file__).with_name('MakerMind-logo.png')).convert('RGBA')


def brand(canvas, x, y, size):
    icon = logo.resize((size,size), Image.Resampling.LANCZOS)
    canvas.paste(icon,(x,y),icon)


orange = '#ff6026'
black = '#101116'
if not selected or 'poster' in selected:
    poster = Image.new('RGB', (1600, 2000), orange)
    draw = ImageDraw.Draw(poster)
    brand(poster,80,50,82)
    latin(poster, (184, 72), 'MakerMind', 46, 700, black)
    text(poster, (1110, 75), edition, 32, 415, black, True)
    draw.line((80, 152, 1520, 152), fill=black, width=3)
    if name.isascii():
        latin(poster, (66, 208), name, 250, 1460, black, 800)
    else:
        text(poster, (76, 208), name, 202, 1450, black, True)
    text(poster, (82, 438), copy['headline'], 60, 1430, black, True)
    obj = ImageOps.contain(hero, (1440, 1160), Image.Resampling.LANCZOS)
    pos = ((1600-obj.width)//2, 536)
    shadow = Image.new('L',poster.size)
    shadow.paste(obj.getchannel('A'),(pos[0]+22,pos[1]+76))
    poster.paste('#913115',(0,0,*poster.size),shadow.filter(ImageFilter.GaussianBlur(56)))
    poster.paste(obj,pos,obj)
    draw.rectangle((0,1780,1600,2000),fill=black)
    for i, (title, desc) in enumerate(features):
        x = 80 + 494*i
        text(poster, (x, 1842), title, 44, 446, 'white', True)
        text(poster, (x, 1918), desc, 30, 446, '#c1c3cb')
    poster.save('宣发海报.png')
    poster.thumbnail((800, 1000), Image.Resampling.LANCZOS)
    poster.save('海报预览.png')
if not selected or 'guide' in selected:
    pages = []
    markdown = ['# ' + name + ' · 产品说明书', edition, '![整机](整机.png)']
    for index, section in enumerate(sections):
        title, entries = section
        if not entries:
            raise ValueError('请补充说明书章节')
        markdown.append('## ' + title)
        page = Image.new('RGB', (1620, 2292), 'white')
        draw = ImageDraw.Draw(page)
        brand(page,110,78,68)
        text(page, (198, 93), name, 39, 940, bold=True)
        text(page, (1050, 98), edition, 29, 460, muted)
        draw.line((110, 180, 1510, 180), fill='#d5d9db', width=2)
        text(page, (105, 246), title, 81, 1400, bold=True)
        y = 415
        if index == 0:
            draw.rectangle((110, 404, 1510, 1130), fill=paper)
            product(page, (175, 440, 1270, 620))
            y = 1210
        draw.rectangle((0, 0, 1620, 24), fill=orange)
        if index == 1 and Path('屏幕示例.png').exists():
            screen = ImageOps.contain(Image.open('屏幕示例.png'), (1400, 280))
            page.paste(screen, (110, y))
            y += screen.height+52
        for heading, paragraph in entries:
            markdown.extend(['### '+heading, paragraph])
            text(page, (110, y), heading, 42, 1390, accent, True)
            y = body(page, paragraph, y+76)+48
        if y > 2165:
            raise ValueError('请分拆章节 ' + title)
        draw.line((110, 2160, 1510, 2160), fill='#d5d9db', width=2)
        text(page, (110, 2198), '产品说明书', 28, 900, muted)
        text(page, (1360, 2198), f'{index+1:02}  /  {len(sections):02}', 28, 150, muted)
        pages.append(page)
    pages[0].save('产品说明书.pdf', save_all=True, append_images=pages[1:], resolution=196, quality=94)
    pages[0].thumbnail((810, 1146))
    pages[0].save('说明书预览.png')
    Path('产品说明书.md').write_text('\n\n'.join(markdown)+'\n', encoding='utf-8')

def place(canvas, image, box):
    x,y,w,h = box
    obj = ImageOps.contain(image,(w,h),Image.Resampling.LANCZOS)
    canvas.paste(obj,(x+(w-obj.width)//2,y+(h-obj.height)//2),obj)


groups = copy['layers']
if not selected or 'exploded' in selected:
    diagram = Image.new('RGB',(1800,2400),'#edf0f4')
    draw = ImageDraw.Draw(diagram)
    brand(diagram,96,70,78)
    latin(diagram,(196,90),'MakerMind   /   Assembly',42,1200,black)
    text(diagram,(90,188),name,108,1550,black,True)
    draw.line((96,358,1704,358),fill=black,width=3)
    stack = Image.open('stack.png').convert('RGBA')
    place(diagram,stack.crop(stack.getbbox()),(0,420,1100,1880))
    for i,group in enumerate(groups):
        y = 530+int(i*1540/(len(groups)-1))
        draw.line((1010,y+18,1100,y+18),fill=orange,width=5)
        latin(diagram,(1130,y),f'{i+1:02}',42,100,accent)
        text(diagram,(1230,y),group['label'],42,480,black,True)
        text(diagram,(1230,y+76),group['detail'],32,480,muted)
    diagram.save('爆炸视图.png')
    diagram.thumbnail((810,1080))
    diagram.save('爆炸预览.png')


def motion(index):
    with Image.open(f'motion-{index}.png') as frame:
        return frame.convert('RGBA')


def breakdown(t):
    canvas = Image.new('RGB',(1280,720),'#edf0f4')
    index = max(0,min(96,round(24*(t-.5)),round(24*(9.5-t))))
    place(canvas,motion(index),(0,0,800,720))
    brand(canvas,810,68,66)
    latin(canvas,(902,86),'ASSEMBLY',32,400,accent)
    text(canvas,(810,156),name,50,430,black,True)
    for i,group in enumerate(groups):
        y = 266+i*min(58,385//len(groups))
        latin(canvas,(810,y),f'{i+1:02}',24,75,accent)
        text(canvas,(875,y),group['label'],26,360,black,True)
    ImageDraw.Draw(canvas).rectangle((0,712,128*t,720),fill=orange)
    return canvas


def promo(t):
    canvas = Image.new('RGB',(1280,720),black)
    if t < 3:
        canvas.paste(orange,(0,0,1280,720))
        brand(canvas,60,50,62)
        latin(canvas,(142,64),'MakerMind',34,500,black)
        text(canvas,(58,164),name,108,1160,black,True)
        place(canvas,hero,(120,round(305-45*t),1150,1170))
    elif t < 9:
        i = int((t-3)//2)
        u = (t-3)%2
        title, desc = features[i]
        image = [hero,hero,Image.open('正面.png').convert('RGBA')][i]
        if i < 2:
            w,h = image.size
            image = image.crop((0,int(h*(.39 if i==0 else 0)),w,int(h*(1 if i==0 else .61))))
        place(canvas,image,(round(470-42*u),-30,1140,780))
        latin(canvas,(60,236),name if name.isascii() else 'MakerMind',26,350,orange)
        text(canvas,(58,310),title,58,395,'white',True)
        text(canvas,(60,410),desc,26,384,'#d6d7db')
    elif t < 17:
        index = min(96,round((4-abs(t-13))*24))
        place(canvas,motion(index),(540,0,720,720))
        text(canvas,(60,250),copy['headline'],60,500,'white',True)
        text(canvas,(60,364),copy['subhead'],28,518,'#d6d7db')
        ImageDraw.Draw(canvas).rectangle((60,192,140,202),fill=orange)
    else:
        canvas.paste(orange,(0,0,1280,720))
        place(canvas,hero,(620,40,620,640))
        brand(canvas,60,218,74)
        latin(canvas,(154,240),'MakerMind',36,440,black)
        text(canvas,(55,318),name,84,555,black,True)
        text(canvas,(60,436),edition,26,500,black)
    return canvas


def encode(file, duration, frame):
    import imageio_ffmpeg as ffmpeg
    writer = ffmpeg.write_frames(file, (1280, 720), fps=24, codec='libx264',
                                 quality=8, output_params=['-movflags', '+faststart'])
    writer.send(None)
    try:
        for index in range(duration*24):
            writer.send(frame(index/24).tobytes())
    finally:
        writer.close()
    count, seconds = ffmpeg.count_frames_and_secs(file)
    if count != duration*24 or abs(seconds-duration) > 0.1:
        raise ValueError('视频回读异常 ' + file)


if not selected or 'assembly' in selected:
    encode('装配动画.mp4', 10, breakdown)
if not selected or 'movie' in selected:
    encode('产品宣传片.mp4', 21, promo)
if selected:
    sys.exit()
for file in ['geometry.json','display.png','plane.json','stack.png']:
    Path(file).unlink(missing_ok=True)
for i in range(97):
    Path(f'motion-{i}.png').unlink()

with ZipFile('产品资料.zip', 'w', compression=ZIP_DEFLATED) as archive:
    for file in ['整机.png', '正面.png', '背面.png', '宣发海报.png', '产品说明书.pdf', '产品说明书.md',
                 '爆炸视图.png', '装配动画.mp4', '产品宣传片.mp4']:
        archive.write(file)
