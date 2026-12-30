from pathlib import Path
import json
root=Path(__file__).resolve().parent
out=root.parent.parent/'public/assets/environment'
p=out/'manifest.json'
m=json.loads(p.read_text())
accepted={410,326,406,325,403,324,197,277,254,311,233,94,129,404}
m['provenance']=[e for e in m['provenance'] if e['tile'] in accepted];m['models']=[e['file'] for e in m['provenance']];p.write_text(json.dumps(m,indent=2))
reject=root/'cache/rejected';reject.mkdir(exist_ok=True)
for f in out.glob('takeshiba-*.glb'):
 if f.name not in m['models']:f.replace(reject/f.name)
print(len(m['models']),sum(e['size'] for e in m['provenance']),sum(e['triangles'] for e in m['provenance']))
