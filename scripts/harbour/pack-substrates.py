"""Pack already downloaded Poly Haven 1K data for the Harbour material shader.
Run from the repo root. Only writes the derived material pack and manifest.
"""
import hashlib
import json
from pathlib import Path
from PIL import Image
import numpy as np

cache = Path("archive/harbour-cc0-source-20261230T0537")
out = Path("src/harbour")
files = json.loads((cache / "files.json").read_text(encoding="utf8"))
creators = {
    "asphalt_02": "Rob Tuytel",
    "brushed_concrete": "Dimitrios Savva (photography), Dario Barresi (processing)",
    "granite_tile": "Charlotte Baglioni",
    "precast_stone_paving": "Dimitrios Savva",
    "bark_brown_01": "Rob Tuytel",
}


def provenance(key):
    entries = {}
    for name, layer, url, length in files:
        if name != key:
            continue
        payload = (cache / (key + "_" + layer + ".tex")).read_bytes()
        if len(payload) != length:
            raise ValueError("Unexpected input length for " + key + "/" + layer)
        entries[layer] = dict(url=url, bytes=length,
                              sha256=hashlib.sha256(payload).hexdigest())
    if set(entries) != {"nor_gl", "Diffuse", "AO", "Rough"}:
        raise ValueError("Incomplete material channels for " + key)
    return entries


def pixels(key, layer):
    # A GL normal's positive green follows increasing v. Use bottom-up texel
    # rows in the array rather than flipping the normal component in GLSL.
    with Image.open(cache/(key+"_"+layer+".tex")) as src:
        if src.size != (1024, 1024):
            raise ValueError("Expected the 1K input for " + key + "/" + layer)
        return np.asarray(src.convert('RGB').resize((512,512),Image.Resampling.LANCZOS))[::-1]

def byte(value):
    return np.clip(np.round(value),0,255).astype('uint8')

detail, color, metadata = [], [], []
for key, span in [('asphalt_02',3.0), ('brushed_concrete',2.5), ('granite_tile',2.3),
                  ('precast_stone_paving',2.24), ('bark_brown_01',1.0)]:
    n=pixels(key,'nor_gl').astype('float32')/127.5-1
    n/=np.maximum(.001,np.linalg.norm(n,axis=-1,keepdims=True))
    rough=pixels(key,'Rough')[:,:,0]
    cavity=pixels(key,'AO')[:,:,0]
    detail.append(np.dstack((byte(n[:,:,:2]*127.5+127.5),rough,cavity)))
    rgb=pixels(key,'Diffuse').astype('float32')/255.
    linear=np.where(rgb<=.04045,rgb/12.92,((rgb+.055)/1.055)**2.4)
    # Linear multiplicative colour residuals preserve the district palette.
    residual=linear/np.maximum(.001,linear.mean(axis=(0,1)))
    # The five spare alpha channels are used for local stencil coverage.
    color.append(np.dstack((byte(128*residual),np.zeros_like(rough))))
    metadata.append(dict(layer=len(metadata), asset=key, widthMetres=span,
        source='https://polyhaven.com/a/'+key, license='CC0-1.0',
        credit=creators[key], inputs=provenance(key)))
    print(key, int(np.mean(rough)),int(np.mean(cavity)))
packed = np.stack(detail + color).tobytes()
if len(packed) != 10 * 512 * 512 * 4:
    raise ValueError("Incomplete material array")
(out/'substrates.bin').write_bytes(packed)
(out/'substrates.json').write_text(json.dumps(metadata,indent=2)+'\n',encoding='utf8')

