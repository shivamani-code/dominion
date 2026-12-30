// Reuse the existing unmodified control route. It hard-codes its report
// folder to the label, so use a fresh cwd to preserve all prior evidence.
import {copyFile,mkdir,mkdtemp} from 'node:fs/promises';
import {spawn} from 'node:child_process';
import {resolve,join} from 'node:path';
const port=Number(process.argv[2]||5220);
if(port<5220||port>5240)throw Error('Expected an isolated candidate port');
const root=resolve('docs/harbour'),run=await mkdtemp(join(root,'perf-'));
const relative='docs/qa-town10-world/iron-final-caba7b79b491';
await mkdir(join(run,relative),{recursive:true});
for(const name of ['report.json','district-2-checkpoint.json']){
 await copyFile(join(relative,name),join(run,relative,name));
}
console.log('Control route evidence',run);
const proc=spawn(process.execPath,[resolve('tests/iron-focus-native.mjs')],{windowsHide:true,cwd:run,
 env:{...process.env,REBUILD_CONTINUOUS_URL:'http://127.0.0.1:'+port+'/?patrol=1',REBUILD_CONTINUOUS_NATIVE:'1',
 REBUILD_CONTINUOUS_LABEL:'lane-check-control',IRON_PROFILE:'0',IRON_TEST_BRANCH:'0'},stdio:'inherit'});
proc.once('exit',code=>process.exitCode=code??1);

