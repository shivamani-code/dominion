from pathlib import Path
import json,urllib.request as R,struct,zlib,collections,hashlib,sys
ROOT=Path(__file__).resolve().parent; cache=ROOT/'cache'; cache.mkdir(exist_ok=True)
C=json.loads((ROOT/'catalogue.json').read_text()); RRS=[r for r in C['records'] if '_bldg_3dtiles_lod32/' in r[0]]; start=min(r[3] for r in RRS);end=max(r[3]+r[2]+512 for r in RRS)
segment=cache/'lod32.bin'
if not segment.exists():
 print('GET segment',end-start+1,flush=True)
 resp=R.urlopen(R.Request(C['url'],headers={'Range':f'bytes={start}-{end}'}),timeout=120)
 assert resp.status==206
 segment.write_bytes(resp.read(end-start+1))
data=memoryview(segment.read_bytes())
def entry(r):
 pos=r[3]-start
 assert data[pos:pos+4]==b'PK\x03\x04'
 n,m=struct.unpack_from('<HH',data,pos+26); p=pos+30+n+m
 raw=data[p:p+r[2]]
 return zlib.decompress(raw,-15) if r[4]==8 else bytes(raw)
def tile(raw):
 a,b,c,d=struct.unpack_from('<4I',raw,12); pos=28
 ft=json.loads(raw[pos:pos+a]); pos+=a+b; bt=json.loads(raw[pos:pos+c]) if c else {};pos+=c+d
 glb=raw[pos:]; assert glb[:4]==b'glTF'
 size=struct.unpack_from('<I',glb,12)[0]; doc=json.loads(glb[20:20+size]); binary=glb[20+size+8:]
 return ft,bt,doc,binary
if __name__=='__main__':
 d=json.loads(entry(RRS[0]));print('root',str({k:v for k,v in d['root'].items() if k!='children'})[:1200])
 print('child',str({k:v for k,v in d['root']['children'][0].items() if k!='children'})[:1000])
 for ix in (4,22,36):
  r=RRS[ix]; f,b,g,bb=tile(entry(r)); print(r[0].split('/')[-1], 'ft',f, 'btkeys', list(b)[:10], 'meshes', len(g['meshes']),'images',len(g.get('images',[])),'nodes',g['nodes'][:2],'prim',g['meshes'][0]['primitives'][0],'ext',g.get('extensionsUsed'));print('position',g['accessors'][g['meshes'][0]['primitives'][0]['attributes']['POSITION']]);print('img',g.get('images',[])[:2])
