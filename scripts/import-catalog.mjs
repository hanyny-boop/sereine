import {readFile,mkdir,writeFile,stat} from 'node:fs/promises'
import {createReadStream} from 'node:fs'
import {resolve,dirname,extname,sep} from 'node:path'
import {fileURLToPath} from 'node:url'
import {createHash} from 'node:crypto'
import {createClient} from '@supabase/supabase-js'
import {Upload} from 'tus-js-client'
const project=resolve(dirname(fileURLToPath(import.meta.url)),'..')
const args=process.argv.slice(2),apply=args.includes('--apply'),refreshMedia=args.includes('--refresh-media')
const val=name=>{const i=args.indexOf(name);return i<0?undefined:args[i+1]}
const mediaRoot=resolve(val('--media')||'../Sereine-Media')
const manifest=JSON.parse(await readFile(resolve(project,'data/upload-manifest.json'),'utf8'))
const products=JSON.parse(await readFile(resolve(project,'data/products.json'),'utf8'))
const types={'.jpg':'image/jpeg','.jpeg':'image/jpeg','.png':'image/png','.webp':'image/webp','.avif':'image/avif','.mp4':'video/mp4'}
const localPath=p=>{const x=resolve(mediaRoot,p);if(!x.startsWith(mediaRoot+sep))throw Error('Invalid asset path');return x}
const digest=b=>createHash('sha256').update(b).digest('hex')
async function main(){
 // Local validation precedes all network writes, including when rerunning an interrupted import.
 const paths=new Set(manifest.files.map(f=>f.path)),ids=new Set(),slugs=new Set()
 const totalBytes=manifest.files.reduce((n,f)=>n+f.bytes,0)
 if(paths.size!==manifest.files.length)throw Error('Media paths must be unique.')
 if(manifest.files.some(f=>f.bytes>50000000))throw Error('Each media file must stay within the configured 50 MB upload limit.')
 if(totalBytes>100000000)throw Error('This collection exceeds its 100 MB project media budget. Review storage usage before increasing it.')
 for(const p of products){if(ids.has(p.id)||slugs.has(p.slug))throw Error('Duplicate product ID or slug');ids.add(p.id);slugs.add(p.slug);if(!Number.isSafeInteger(p.price)||p.price<=0)throw Error(`Invalid price for ${p.sku}`);for(const path of [p.image,p.cutout_image,...p.gallery.map(g=>g.path)].filter(Boolean))if(!paths.has(path))throw Error(`Unknown image for ${p.sku}`)}
 for(const f of manifest.files){const buf=await readFile(localPath(f.path));if(buf.length!==f.bytes||digest(buf)!==f.sha256)throw Error(`File verification failed: ${f.path}`);if(!types[extname(f.path)])throw Error('Unsupported media type')}
 console.log(`Verified ${products.length} products and ${manifest.files.length} media files (${(manifest.files.reduce((n,f)=>n+f.bytes,0)/1048576).toFixed(1)} MiB).`)
 if(!apply){console.log('Dry run complete. No upload or database changes. Add --apply after configuring .env.import.');return}
 const url=process.env.SUPABASE_URL?.replace(/\/$/,''),secret=process.env.SUPABASE_SECRET_KEY||process.env.SUPABASE_SERVICE_ROLE_KEY,bucket=manifest.bucket
 if(!url||!secret)throw Error('Set SUPABASE_URL and SUPABASE_SECRET_KEY in .env.import (server-only key).')
 const host=new URL(url);if(host.protocol!=='https:'&&!['localhost','127.0.0.1'].includes(host.hostname))throw Error('Use an HTTPS Supabase URL.')
 if(!secret.startsWith('sb_secret_')){let role;try{role=JSON.parse(Buffer.from(secret.split('.')[1],'base64url')).role}catch{}if(role!=='service_role')throw Error('Import requires a secret key or legacy service_role key. Never use an anon key here.')}
 const db=createClient(url,secret,{auth:{persistSession:false,autoRefreshToken:false}})
 const storage=db.storage.from(bucket)
 // Fail before uploading on schema, permissions, or identity conflicts.
 const existing=[]
 for(let start=0;;start+=500){const r=await db.from('products').select('id,slug,source_group_id,catalog_source,image,cutout_image,gallery').order('id').range(start,start+499);if(r.error)throw Error('Database preflight failed. Run 202610180001_image_catalog.sql first and verify your import key.');existing.push(...r.data);if(r.data.length<500)break}
 for(const p of products){const conflicts=existing.filter(x=>x.id===p.id||x.slug===p.slug||x.source_group_id===p.source_group_id);if(conflicts.some(x=>x.id!==p.id||x.source_group_id!==p.source_group_id||x.catalog_source!==p.catalog_source))throw Error(`Existing product conflicts with ${p.sku}. Import stopped without overwriting it.`)}
 const bucketInfo=await db.storage.getBucket(bucket);if(bucketInfo.error||!bucketInfo.data?.public)throw Error('Create the public sereine-media bucket with the supplied SQL first.')
 const stored=new Map()
 for(const folder of new Set(manifest.files.map(f=>f.path.slice(0,f.path.lastIndexOf('/'))))){for(let offset=0;;offset+=1000){const r=await storage.list(folder,{limit:1000,offset,sortBy:{column:'name',order:'asc'}});if(r.error)throw Error(`Cannot list storage folder ${folder}`);for(const f of r.data)stored.set(`${folder}/${f.name}`,Number(f.metadata?.size));if(r.data.length<1000)break}}
 async function standard(f){for(let attempt=0;attempt<4;attempt++){const {error}=await storage.upload(f.path,await readFile(localPath(f.path)),{contentType:types[extname(f.path)],cacheControl:'31536000',upsert:false});if(!error)return;if(attempt===3)throw Error(`Upload failed: ${f.path}. Rerun the same command to retry.`);await new Promise(r=>setTimeout(r,1000*(attempt+1)))}}
 async function large(f){
  // Signed TUS upload: no long-lived secret is sent to the upload endpoint.
  const signed=await storage.createSignedUploadUrl(f.path);if(signed.error)throw Error('Could not prepare video upload.')
  const direct=new URL(url);if(/^[a-z0-9-]+\.supabase\.co$/.test(direct.hostname))direct.hostname=direct.hostname.replace('.supabase.co','.storage.supabase.co')
  await new Promise((done,fail)=>{const upload=new Upload(createReadStream(localPath(f.path)),{endpoint:`${direct.origin}/storage/v1/upload/resumable`,uploadSize:f.bytes,chunkSize:6*1024*1024,retryDelays:[0,3000,5000,10000,20000],headers:{'x-signature':signed.data.token},uploadDataDuringCreation:true,removeFingerprintOnSuccess:true,metadata:{bucketName:bucket,objectName:f.path,contentType:types[extname(f.path)],cacheControl:'31536000'},onError:()=>fail(Error('Video upload failed. Rerun the import to retry.')),onSuccess:done});upload.start()})
 }
 let next=0,done=0,skipped=0
 async function worker(){while(next<manifest.files.length){const f=manifest.files[next++];if(stored.has(f.path)){if(stored.get(f.path)!==f.bytes)throw Error(`Storage file size conflict: ${f.path}`);skipped++}else if(f.bytes>6*1024*1024)await large(f);else await standard(f);done++;if(done%100===0||done===manifest.files.length)console.log(`Media ${done}/${manifest.files.length} (${skipped} already present)`)} }
 const result=await Promise.allSettled(Array.from({length:4},worker));const failed=result.find(r=>r.status==='rejected');if(failed)throw failed.reason
 // Never reset prices, copy or publishing choices that the owner has edited after the first import.
 const known=new Set(existing.filter(p=>p.catalog_source==='moods-2026').map(p=>p.id))
 const absolute=path=>path?storage.getPublicUrl(path).data.publicUrl:null
 const mediaFields=p=>({image:absolute(p.image),cutout_image:absolute(p.cutout_image),gallery:p.gallery.map(g=>({...g,path:absolute(g.path)}))})
 const fresh=products.filter(p=>!known.has(p.id)).map(p=>({...p,image:absolute(p.image),cutout_image:absolute(p.cutout_image),gallery:p.gallery.map(g=>({...g,path:absolute(g.path)}))}))
 let updatedMedia=0
 if(refreshMedia){
  const targets=products.filter(p=>known.has(p.id))
  if(targets.length){
   const backup=existing.filter(p=>targets.some(x=>x.id===p.id))
   await mkdir(resolve(project,'reports'),{recursive:true})
   await writeFile(resolve(project,`reports/media-before-${Date.now()}.json`),JSON.stringify({project:url,bucket,products:backup},null,2),{flag:'wx'})
  }
  for(const p of targets){
   // Update only media, including rows created by an earlier incomplete import.
   const r=await db.from('products').update(mediaFields(p)).eq('id',p.id).eq('source_group_id',p.source_group_id).eq('catalog_source',p.catalog_source).select('id').single()
   if(r.error||r.data?.id!==p.id)throw Error(`Media update failed for ${p.sku}. Previous files are retained; rerun the same command.`)
   updatedMedia++
  }
 }
 for(let i=0;i<fresh.length;i+=100){const r=await db.from('products').insert(fresh.slice(i,i+100));if(r.error)throw Error('Product insert failed. Media is retained. Rerun to continue; existing products will not be overwritten.')}
 // Verify every imported row and URL, not just the last insert response.
 const verify=[];for(let from=0;;from+=500){const r=await db.from('products').select('id,image,cutout_image,gallery').eq('catalog_source','moods-2026').order('id').range(from,from+499);if(r.error)throw Error('Final catalogue verification failed.');verify.push(...r.data);if(r.data.length<500)break}
 if(!products.every(p=>verify.some(x=>x.id===p.id)))throw Error('Final verification: one or more products are missing.')
 for(const p of products.filter(p=>refreshMedia||!known.has(p.id))){
  const row=verify.find(x=>x.id===p.id),expected=mediaFields(p)
  if(row.image!==expected.image||row.cutout_image!==expected.cutout_image||row.gallery?.length!==expected.gallery.length||row.gallery.some((g,i)=>g.path!==expected.gallery[i].path))throw Error(`Final media verification failed for ${p.sku}.`)
 }
 const report={completedAt:new Date().toISOString(),project:url,bucket,mediaFiles:done,skippedMedia:skipped,newProducts:fresh.length,existingProducts:known.size,updatedMedia,verifiedProducts:verify.length,totalBytes}
 await mkdir(resolve(project,'reports'),{recursive:true});await writeFile(resolve(project,'reports/import-result.json'),JSON.stringify(report,null,2))
 console.log(`Done: ${fresh.length} products added; ${updatedMedia} existing products had media refreshed. Prices and other existing product fields preserved. Set VITE_CATALOG_MODE=supabase and rebuild the website.`)
}
main().catch(e=>{console.error(e.message);process.exitCode=1})
