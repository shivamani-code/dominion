import {readFile,writeFile} from 'node:fs/promises';
import validator from '../evaluation/pedestrian-source/validator-package/package/index.js';
const folder='evaluation/living-pedestrians-review/public/assets/pedestrians',out={};
for(const name of ['walker-male.glb','walker-female.glb']){
 const r=await validator.validateBytes(new Uint8Array(await readFile(folder+'/'+name)),{uri:name,maxIssues:100,writeTimestamp:false});
 out[name]=r;console.log(JSON.stringify({name,errors:r.issues.numErrors,warnings:r.issues.numWarnings,first:r.issues.messages.slice(0,7)}));if(r.issues.numErrors)process.exitCode=1;
}
await writeFile('docs/qa-pedestrians/khronos-validation.json',JSON.stringify(out,null,2));
