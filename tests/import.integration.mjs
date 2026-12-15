// Local mock only: node tests/import.integration.mjs /path/to/Sereine-Media
import {readFile,writeFile,mkdtemp,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {spawn} from 'node:child_process'
import {createHash} from 'node:crypto'
import {fileURLToPath} from 'node:url'
import assert from 'node:assert/strict'
const root=fileURLToPath(new URL('..',import.meta.url)),media=process.argv[2]
if(!media)throw Error('Supply the media folder.')
const read=async name=>JSON.parse(await readFile(new URL(`../data/${name}`,import.meta.url),'utf8'))
const manifest=await read('upload-manifest.json'),old=await read('media-original-manifest.json'),photo=manifest.files[0]
const stored=new Map([...manifest.files.filter(f=>f.path!==photo.path),...old.files].map(f=>[f.path,f.bytes]))
let state={manifest,old,photo,stored:[...stored],records:[],writes:0,mediaWrites:0,mediaUpdates:0,deletes:0,failUploads:false};
const temp=await mkdtemp(join(tmpdir(),'sereine-import-test-')),stateFile=join(temp,'state.json')
async function run(script='import-catalog.mjs',args=['--apply']){await writeFile(stateFile,JSON.stringify(state));return new Promise((done,fail)=>{const p=spawn(process.execPath,['--import','./tests/mock-storage.mjs',`scripts/${script}`,'--media',media,...args],{cwd:root,env:{...process.env,MOCK_STATE:stateFile,SUPABASE_URL:'http://127.0.0.1:9999',SUPABASE_SECRET_KEY:'sb_secret_LOCAL_TEST_ONLY'}});let out='';p.stdout.on('data',b=>out+=b);p.stderr.on('data',b=>out+=b);p.on('error',fail);p.on('exit',async code=>{state=JSON.parse(await readFile(stateFile,'utf8'));done({code,out})})})}
try{
 let r=await run();assert.equal(r.code,0,r.out);assert.equal(state.records.length,181);assert.equal(state.writes,181);assert.equal(state.mediaWrites,1)
 Object.assign(state.records[0],{name:'Owner edit',slug:'owner-edit',price:1234567,image:'missing-old-image',active:false})
 r=await run();assert.equal(r.code,0,r.out);assert.equal(state.records[0].image,'missing-old-image');assert.equal(state.mediaWrites,1)
 r=await run('cleanup-old-media.mjs');assert.notEqual(r.code,0);assert.equal(state.deletes,0)
 r=await run('import-catalog.mjs',['--apply','--refresh-media']);assert.equal(r.code,0,r.out);assert.equal(state.mediaUpdates,181);assert.notEqual(state.records[0].image,'missing-old-image');assert.equal(state.records[0].price,1234567);assert.equal(state.records[0].name,'Owner edit');assert.equal(state.records[0].slug,'owner-edit');assert.equal(state.records[0].active,false);assert.equal(state.writes,181)
 state.stored=state.stored.filter(([p])=>p!==photo.path);state.failUploads=true;const before=state.mediaUpdates
 r=await run('import-catalog.mjs',['--apply','--refresh-media']);assert.notEqual(r.code,0);assert.equal(state.mediaUpdates,before);assert.equal(state.deletes,0);state.failUploads=false;state.stored.push([photo.path,photo.bytes])
 // A legacy product still using an original photo must protect it during cleanup.
 const protectedPath=old.files[0].path;state.records.push({id:1,catalog_source:'legacy',image:`http://127.0.0.1:9999/storage/v1/object/public/sereine-media/${protectedPath}`})
 r=await run('cleanup-old-media.mjs',[]);assert.equal(r.code,0,r.out);assert.equal(state.deletes,0)
 r=await run('cleanup-old-media.mjs',['--apply']);assert.notEqual(r.code,0);assert.equal(state.deletes,0)
 r=await run('cleanup-old-media.mjs',['--apply','--site-updated']);assert.equal(r.code,0,r.out);assert.equal(state.deletes,old.files.length-1);assert(state.stored.some(([p])=>p===protectedPath));assert(manifest.files.every(f=>state.stored.some(([p])=>p===f.path)))
 state.records[1].source_group_id='foreign';r=await run();assert.notEqual(r.code,0);assert.equal(state.writes,181)
 console.log('Passed: upload and 181 inserts; retry; existing-image refresh preserves owner edits; failed uploads prevent media updates; cleanup is read-only by default, checks site deployment confirmation and preserves all live/new assets; identity conflict prevents state.writes.')
}finally{await rm(temp,{recursive:true,force:true})}
