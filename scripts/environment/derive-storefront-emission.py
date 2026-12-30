"""Mask only directly observed source display-glass regions; no walls/text additions."""
from pathlib import Path
import sys,json
from PIL import Image,ImageDraw,ImageFilter,ImageChops
src=Path('public/assets/environment-town10/preview-textures');out=Path(sys.argv[1]);out.mkdir(parents=True,exist_ok=True)
# Coordinates in the normalized 512px atlas contact sheet.
entries={
 'MI_Block12':('t_block12ny_f0a_v2d',[(3,289,122,342),(129,260,245,343),(260,260,377,313)]),
 'MI_Block12_v2':('t_block12ny_floora_d',[(3,289,122,342),(129,260,245,343),(260,260,377,313)]),
 'MI_Block14_v1':('t_block14ny_d',[(3,260,98,319)]),
 'MI_Block14_v2':('t_block14ny_v2_d',[(3,260,98,319),(421,365,490,397)]),
 'MI_Block14_v3':('t_block14ny_v3_d',[(3,260,98,319)]),
 'MI_Skyscraper_04':('t_skyscraper_04_d_color',[(431,62,494,111),(424,220,484,280)])
}
report=[]
for mat,(n,boxes) in entries.items():
 im=Image.open(src/(n+'.png.webp')).convert('RGB').resize((512,512),Image.Resampling.LANCZOS)
 mask=Image.new('L',(512,512));d=ImageDraw.Draw(mask)
 for x1,y1,x2,y2 in boxes:d.rectangle((x1,y1,x2,y2),fill=230)
 mask=mask.filter(ImageFilter.GaussianBlur(1.0));rgb=Image.composite(im,Image.new('RGB',(512,512)),mask)
 name='street-display-'+mat+'.webp';rgb.save(out/name,quality=87,method=6)
 report.append({'material':mat,'source':n+'.png.webp','regions512':boxes,'mask':name})
(out/'storefront-emission-regions.json').write_text(json.dumps(report,indent=2));print(len(entries),'source display maps')
