import {readFile,mkdir,writeFile} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import {resolve,dirname} from 'node:path'
import {createClient} from '@supabase/supabase-js'
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..')
const read=async p=>JSON.parse(await readFile(resolve(root,p),'utf8'))
const args=process.argv.slice(2)
async function main(){
 const apply=args.includes('--apply')
 if(apply&&!args.includes('--site-updated'))throw Error('Rebuild and deploy the updated website first, then add --site-updated to confirm it uses the new image paths.')
 const url=process.env.SUPABASE_URL?.replace(/\/$/,''),secret=process.env.SUPABASE_SECRET_KEY||process.env.SUPABASE_SERVICE_ROLE_KEY
 if(!url||!secret)throw Error('Configure .env.import first.')
 const host=new URL(url)
 if(host.protocol!=='https:'&&!['localhost','127.0.0.1'].includes(host.hostname))throw Error('Use HTTPS.')
 const manifest=await read('data/upload-manifest.json'),old=await read('data/media-original-manifest.json'),site=await read('src/site-content.json'),products=await read('data/products.json')
 const imported=await read('reports/import-result.json')
 if(imported.project!==url||imported.bucket!==manifest.bucket||imported.verifiedProducts<products.length)throw Error('A successful import into this project is required before cleanup.')
 const db=createClient(url,secret,{auth:{persistSession:false,autoRefreshToken:false}}),storage=db.storage.from(manifest.bucket)
 const rows=[]
 for(let from=0;;from+=500){const r=await db.from('products').select('*').order('id').range(from,from+499);if(r.error)throw Error('Could not read products. No cleanup performed.');rows.push(...r.data);if(r.data.length<500)break}
 const absolute=p=>p?storage.getPublicUrl(p).data.publicUrl:null
 for(const p of products){const row=rows.find(r=>r.id===p.id);if(!row||row.catalog_source!==p.catalog_source||row.image!==absolute(p.image)||row.cutout_image!==absolute(p.cutout_image)||row.gallery?.length!==p.gallery.length||row.gallery.some((g,i)=>g.path!==absolute(p.gallery[i].path)))throw Error(`Product ${p.sku} has not been fully updated. Rerun import with --refresh-media before cleanup.`)}
 const used=new Set(manifest.files.map(f=>f.path)),prefix=`${url}/storage/v1/object/public/${manifest.bucket}/`
 function collect(value){if(typeof value==='string'){used.add(value);if(value.startsWith(prefix))used.add(decodeURIComponent(value.slice(prefix.length).split('?')[0]))}else if(value&&typeof value==='object')Object.values(value).forEach(collect)}
 collect(site);collect(rows)
 const stored=new Map()
 for(const folder of new Set([...manifest.files,...old.files].map(f=>f.path.slice(0,f.path.lastIndexOf('/'))))){for(let offset=0;;offset+=1000){const r=await storage.list(folder,{limit:1000,offset,sortBy:{column:'name',order:'asc'}});if(r.error)throw Error('Could not list storage. No cleanup performed.');for(const f of r.data)stored.set(`${folder}/${f.name}`,Number(f.metadata?.size));if(r.data.length<1000)break}}
 for(const f of manifest.files)if(stored.get(f.path)!==f.bytes)throw Error(`New image is missing or incomplete: ${f.path}. No cleanup performed.`)
 // Only the supplied original catalogue is eligible. Unknown/user uploads and site assets are untouched.
 const candidates=old.files.filter(f=>!used.has(f.path)&&stored.get(f.path)===f.bytes)
 const plan={project:url,bucket:manifest.bucket,files:candidates,bytes:candidates.reduce((n,f)=>n+f.bytes,0)}
 await mkdir(resolve(root,'reports'),{recursive:true});await writeFile(resolve(root,'reports/cleanup-plan.json'),JSON.stringify(plan,null,2))
 console.log(`${candidates.length} unused original files, ${(plan.bytes/1e6).toFixed(2)} MB. Plan: reports/cleanup-plan.json`)
 if(!apply){console.log('Read-only check complete. To remove this list after deploying the updated website, add --apply --site-updated.');return}
 for(let i=0;i<candidates.length;i+=100){const r=await storage.remove(candidates.slice(i,i+100).map(f=>f.path));if(r.error)throw Error('Cleanup interrupted. Rerun to check remaining files.')}
 console.log('Old catalogue images removed. New images, live product references, unrelated uploads and site/ assets were retained.')
}
main().catch(e=>{console.error(e.message);process.exitCode=1})
