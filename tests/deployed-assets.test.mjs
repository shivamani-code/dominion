// Run after npm run build. Works with either LFS pointers or hydrated files.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import test from 'node:test';

const out=join(process.env.DOMINION_BUILD_DIR??'dist','assets');
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
function originalHash(file){
  const data=readFileSync(join('public/assets',file));
  return data.length<200?data.toString().match(/oid sha256:([a-f0-9]{64})/)[1]:sha(data);
}
for(const version of ['v5','v6'])test('Production Town10 '+version+' preserves every buffer view',()=>{
  const name='environment-town10/town10-'+version+'.gltf';
  const original=JSON.parse(readFileSync(join('public/assets',name)));
  const built=JSON.parse(readFileSync(join(out,name)));
  let total=0;
  const starts=[];
  const chunks=built.buffers.map(({uri,byteLength})=>{
    const data=readFileSync(join(out,'environment-town10',uri));
    assert.equal(data.length,byteLength);
    starts.push(total);total+=data.length;
    return data;
  });
  assert.equal(sha(Buffer.concat(chunks)),originalHash('environment-town10/town10-v5.bin'));
  assert.equal(built.bufferViews.length,original.bufferViews.length);
  for(const [i,v] of built.bufferViews.entries()){
    const source=original.bufferViews[i];
    assert.ok(v.byteOffset>=0&&v.byteOffset+v.byteLength<=chunks[v.buffer].length);
    assert.equal(starts[v.buffer]+v.byteOffset,source.byteOffset??0);
    assert.equal(v.byteLength,source.byteLength);
  }
});
test('Production Bistro matches its original GLB',()=>{
  const name='environment-bistro/bistro-exterior.glb';
  assert.equal(sha(readFileSync(join(out,name))),originalHash(name));
});
