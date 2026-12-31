// Vercel checkouts can contain only Git LFS pointers. Build from verified
// lossless archives stored in regular Git. Never change the source assets.
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync,unlinkSync,realpathSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {gzipSync,gunzipSync} from 'node:zlib';

const source=fileURLToPath(new URL('../../public/assets/',import.meta.url));
const town='environment-town10/town10-v5.bin';
const bistro='environment-bistro/bistro-exterior.glb';
const pack=(name,i)=>new URL('./'+name+'-'+i+'.gz',import.meta.url);
const hash=data=>createHash('sha256').update(data).digest('hex');
const specs=[
  [town,'town10',1,'890d9f5f5f780f363490c4d75ee45823145ae67301d3d16a0b22af63b5d5a8ec'],
  [bistro,'bistro',2,'3e243079a2be1a8c363a0e86efc77dc27ce8b1039213a4cb3319c73fa7b302ba']
];

function unpack([path,name,count,expected]){
  const original=readFileSync(join(source,path));
  const pointer=/^version https:\/\/git-lfs.github.com\/spec\/v1\r?\noid sha256:([a-f0-9]{64})/m.exec(original.toString('ascii',0,160));
  if((pointer?.[1]??hash(original))!==expected)throw Error('Outdated deployment pack for '+path);
  const data=Buffer.concat(Array.from({length:count},(_,i)=>gunzipSync(readFileSync(pack(name,i)))));
  if(hash(data)!==expected)throw Error('Corrupt deployment pack for '+path);
  return data;
}

export function packageEnvironments(output){
  const dir=join(output,'assets');
  if(realpathSync(dir)===realpathSync(source))throw Error('Expected a separate build output');
  const bytes=unpack(specs[0]),folder=join(dir,'environment-town10');
  const scenes=['town10-v5.gltf','town10-v6.gltf'].map(file=>({
    file:join(folder,file),g:JSON.parse(readFileSync(join(source,'environment-town10',file),'utf8'))
  }));
  // Split at aligned view boundaries so no accessor spans requests. The
  // two glTF versions share the exact same chunks, including all padding.
  const views=scenes.flatMap(({g})=>g.bufferViews).sort((a,b)=>(a.byteOffset??0)-(b.byteOffset??0));
  const buffers=[];
  let start=0,end=0;
  function emit(stop){
    const uri='town10-'+buffers.length+'.bin';
    writeFileSync(join(folder,uri),bytes.subarray(start,stop));
    buffers.push({uri,byteLength:stop-start});
    start=stop;
  }
  for(const view of views){
    const offset=view.byteOffset??0,stop=offset+view.byteLength;
    if(view.buffer!==0||stop>bytes.length)throw Error('Unexpected Town10 layout');
    if(stop-start>40*1024*1024){
      const boundary=offset-offset%4;
      if(boundary<end||boundary<=start)throw Error('No aligned Town10 split point');
      emit(boundary);
    }
    view.buffer=buffers.length;
    view.byteOffset=offset-start;
    end=Math.max(end,stop);
  }
  emit(bytes.length);
  for(const {file,g} of scenes){
    if(g.buffers.length!==1||g.buffers[0].byteLength!==bytes.length)throw Error('Town10 size mismatch');
    g.buffers=buffers;
    writeFileSync(file,JSON.stringify(g));
  }
  unlinkSync(join(dir,town));
  writeFileSync(join(dir,bistro),unpack(specs[1]));
}

// Maintainers can regenerate the archives from a hydrated LFS checkout.
if(process.argv[1]===fileURLToPath(import.meta.url)&&process.argv.includes('--pack')){
  for(const [path,name,count,expected] of specs){
    const data=readFileSync(join(source,path));
    if(hash(data)!==expected)throw Error('Check the LFS download and source hash for '+path);
    const size=Math.ceil(data.length/count);
    for(let i=0;i<count;i++)writeFileSync(pack(name,i),gzipSync(data.subarray(i*size,(i+1)*size),{level:6}));
  }
}
