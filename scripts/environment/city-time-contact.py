"""Contact sheets of actual screenshots. No pixel retouching; mode labels only."""
from PIL import Image,ImageDraw,ImageFont
from pathlib import Path
p=Path('docs/qa-city-times'); font=ImageFont.truetype('C:/Windows/Fonts/segoeuib.ttf',24)
for shot,filename in [('street','Town10-four-times.jpg'),('portrait','Doom-four-times.jpg')]:
 im=Image.new('RGB',(1400,860),(15,17,20));d=ImageDraw.Draw(im)
 for i,(mode,label) in enumerate([('morning','MISTY MORNING'),('day','DAY'),('evening','EVENING'),('night','MOONLIT NIGHT')]):
  file=p/'refined'/(mode+'-'+shot+'.jpg');file=file if file.exists() else p/'staged'/(mode+'-'+shot+'.jpg')
  x=(i%2)*700;y=(i//2)*430;d.text((x+12,y+8),label,font=font,fill='#e5e9ef')
  pic=Image.open(file).resize((700,394));im.paste(pic,(x,y+36))
 im.save(p/filename,quality=94)
