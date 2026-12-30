from PIL import Image
from pathlib import Path
here=Path(__file__).parent
out=here.parent.parent/'public/assets/environment'
for a in ['asphalt_04','pavement_04','concrete_floor_02']:
 for t in ['Diffuse','nor_gl']:
  im=Image.open(here/'cache'/(a+'-'+t+'.jpg')).convert('RGB');im.save(out/(a+'-'+t+'.jpg'),quality=(80 if t=='Diffuse' else 88),optimize=True)
