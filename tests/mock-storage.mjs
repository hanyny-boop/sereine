import {readFileSync,writeFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
const file=process.env.MOCK_STATE
const state=JSON.parse(readFileSync(file,'utf8'))
const {manifest,old,photo,records}=state,stored=new Map(state.stored)
process.on('exit',()=>writeFileSync(file,JSON.stringify({...state,stored:[...stored]})))
globalThis.fetch=async(input,init={})=>{try{
 const request=new Request(input,init),req={url:request.url,method:request.method};
 const readBody=async()=>Buffer.from(await request.arrayBuffer())
 const u=new URL(req.url,'http://localhost'),path=u.pathname
 const json=(d,status=200)=>new Response(JSON.stringify(d),{status,headers:{'content-type':'application/json'}})
 if(path==='/rest/v1/products'){
  if(req.method==='GET'){const rows=u.searchParams.has('catalog_source')?records.filter(r=>r.catalog_source===u.searchParams.get('catalog_source').slice(3)):records;const start=Number(u.searchParams.get('offset')||0),limit=Number(u.searchParams.get('limit')||500);return json(rows.slice(start,start+limit))}
  if(req.method==='PATCH'){const row=records.find(r=>String(r.id)===u.searchParams.get('id').slice(3));const fields=JSON.parse(await readBody());assert.deepEqual(Object.keys(fields).sort(),['cutout_image','gallery','image']);Object.assign(row,fields);state.mediaUpdates++;return json({id:row.id})}
  const rows=JSON.parse(await readBody());for(const r of rows)assert(!records.some(p=>p.id===r.id));records.push(...rows);state.writes+=rows.length;return json(null,201)
 }
 if(path==='/storage/v1/bucket/sereine-media')return json({id:'sereine-media',name:'sereine-media',public:true})
 if(path==='/storage/v1/object/list/sereine-media'){const b=JSON.parse(await readBody());return json([...stored].filter(([p])=>p.slice(0,p.lastIndexOf('/'))===b.prefix).slice(b.offset,b.offset+b.limit).map(([p,size])=>({name:p.split('/').at(-1),metadata:{size}})))}
 if(path==='/storage/v1/object/sereine-media'&&req.method==='DELETE'){const b=JSON.parse(await readBody());for(const path of b.prefixes){assert(old.files.some(f=>f.path===path));assert(!manifest.files.some(f=>f.path===path));stored.delete(path);state.deletes++}return json([])}
 if(path.startsWith('/storage/v1/object/sereine-media/')){const p=path.slice('/storage/v1/object/sereine-media/'.length),b=await readBody();if(state.failUploads)return json({message:'Simulated upload failure'},500);assert.equal(createHash('sha256').update(b).digest('hex'),photo.sha256);stored.set(p,b.length);state.mediaWrites++;return json({Key:`sereine-media/${p}`})}
 return json({message:'Unexpected route'},404)
}catch(e){return new Response(JSON.stringify({message:e.message}),{status:500,headers:{'content-type':'application/json'}})}}
