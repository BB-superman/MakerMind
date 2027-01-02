from PIL import Image,ImageDraw,ImageFont
from pathlib import Path
folder=Path(__file__).resolve().parents[2]/'文档'
out=Image.new('RGB',(1134,254),'#102131')
d=ImageDraw.Draw(out)
for i,name in enumerate(['办公','编程','剪辑']):
 raw=(folder/f'oled{i}.raw').read_bytes()
 assert len(raw)==1024
 im=Image.new('RGB',(128,64),'#031016')
 for y in range(64):
  for x in range(128):
   if raw[128*(y//8)+x] & (1<<(y%8)):im.putpixel((x,y),(172,252,255))
 d.text((16+374*i,10),name,font=ImageFont.truetype('C:/Windows/Fonts/msyh.ttc',21),fill='white')
 out.paste(im.resize((346,173),Image.Resampling.NEAREST),(16+374*i,52))
out.save(folder/'OLED.png')
