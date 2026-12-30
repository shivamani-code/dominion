// Production integration test without touching dist, the packaged releases
// or any public assets. Serve hashed client files over the existing private
// build server; public files still come from the unmodified project.
import {build} from 'vite';
import {createHandler,requestPath} from '../serve-patrol.mjs';
import {resolve} from 'node:path';
import {createServer} from 'node:http';
import {createHash} from 'node:crypto';
import {Readable} from 'node:stream';
import {fileURLToPath} from 'node:url';

export async function trial(port=5224){
 const result=await build({base:'/',mode:'production',logLevel:'error',build:{copyPublicDir:false,write:false,emptyOutDir:false,reportCompressedSize:false}});
 const bundle=new Map();
 for(const o of result.output)bundle.set(o.fileName,Buffer.from(o.type==='chunk'?o.code:o.source));
 const directory='Harbour-QA-'+createHash('sha256').update(bundle.get('index.html')).digest('hex').slice(0,12);
 const location={root:resolve('public'),directory,port};
 const resources=createHandler(location);
 const client=createHandler(location,async (_root,name)=>{
   const buf=bundle.get(name);if(!buf)return null;
   return {size:buf.length,stream:range=>Readable.from([range?buf.subarray(range.start,range.end+1):buf])}
 });
 const server=createServer((req,res)=>{const name=requestPath(req.url);return bundle.has(name)?client(req,res):resources(req,res)});
 await new Promise((done,fail)=>server.once('error',fail).listen(port,'127.0.0.1',done));
 const url='http://127.0.0.1:'+port+'/?patrol=1';
 const r=await fetch(url);
 if(!r.ok||!(await r.text()).includes('assets/'))throw Error('Invalid trial');
 console.log(url,directory);
 return {url,directory,close:()=>server.close()}
}
if(process.argv[1]===fileURLToPath(import.meta.url))await trial(Number(process.argv[2]||5224));

