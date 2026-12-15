import {estimateParcel} from './parcel-estimates'
import site from './site-content.json'
import enrichment from './product-enrichment.json'
import extraMedia from './product-extra-media.json'
import {uniqueProductImages} from './product-gallery'
import {productAttributes} from './product-attributes'
export const CATALOG_SOURCE='moods-2026'
const env=import.meta.env
const base=(env.VITE_MEDIA_BASE_URL||(env.VITE_SUPABASE_URL?`${env.VITE_SUPABASE_URL}/storage/v1/object/public/${env.VITE_MEDIA_BUCKET||'sereine-media'}`:'/media')).replace(/\/$/,'')
export const mediaUrl=path=>!path?'':/^(https?:|data:|blob:|\/)/.test(path)?path:`${base}/${path}`
export const siteMedia={heroVideo:mediaUrl(site.heroVideo),heroVideoHls:mediaUrl(site.heroVideoHls),heroImage:mediaUrl(site.heroImage),studioImage:mediaUrl(site.studioImage)}
const selectedIds=new Set(site.catalogIds||[])
const isSelected=p=>p.catalog_source==='sereine-admin'||!selectedIds.size||selectedIds.has(Number(p.id))
export const roomProducts=(products,slug)=>(site.roomProductIds?.[slug]||[]).map(id=>products.find(p=>p.id===id)).filter(p=>p&&p.cutoutImage&&p.rooms.includes(slug))
export const demoProducts=[]
export const typeLabels={'sofa':'Sofa','armchair':'Armchair','dining-chair':'Dining Chair','rocking-chair':'Rocking Chair','stool':'Stool','ottoman':'Ottoman','coffee-table':'Coffee Table','side-table':'Side Table','dining-table':'Dining Table','desk':'Desk','bedside-table':'Bedside Table','chest-of-drawers':'Chest of Drawers','tv-console':'TV Console','shelving':'Shelving','bed':'Bed','mirror':'Mirror','rug':'Rug','bathroom-vanity':'Bathroom Vanity','pendant-light':'Pendant Light','wall-light':'Wall Light','ceiling-light':'Ceiling Light','table-lamp':'Table Lamp','floor-lamp':'Floor Lamp'}
export const normalizeProduct=raw=>{
 const notes=enrichment[raw.id]||{},tags=site.productTags?.[raw.id]||{},p={...raw,...tags,...(raw.catalog_source==='sereine-admin'?{compatible_rooms:raw.compatible_rooms,mood_tags:raw.mood_tags}:{})}
 const gallery=[...(p.gallery||[])],seen=new Set(gallery.map(g=>g.path||g.url))
 for(const photo of extraMedia[p.id]||[])if(!seen.has(photo.path)){gallery.push(photo);seen.add(photo.path)}
 const primary=gallery.find(g=>g.role==='product')?.path||gallery.find(g=>g.role==='product')?.url||(gallery[0]?.role==='lifestyle'&&p.cutout_image?p.cutout_image:p.image)
 if(primary&&!gallery.some(g=>(g.path||g.url)===primary))gallery.unshift({path:primary,role:'product'})
 gallery.sort((a,b)=>Number((b.path||b.url)===primary)-Number((a.path||a.url)===primary))
 return({...p,...productAttributes(p,notes),appearance:notes.appearance,estimated_dimensions:notes.estimated_dimensions||p.estimated_size,care:notes.care,
  description:!p.description||p.description.includes('Contact Sereine to confirm')?notes.description||p.description:p.description,
  id:Number(p.id),price:Number(p.price),typeLabel:typeLabels[p.product_type]||p.type_label||p.category,image:mediaUrl(primary),cutoutImage:mediaUrl(p.cutout_image),gallery:uniqueProductImages(gallery).map(x=>({...x,url:mediaUrl(x.path||x.url)})),rooms:p.compatible_rooms?.length?p.compatible_rooms:[p.room].filter(Boolean),moodTags:p.mood_tags?.length?p.mood_tags:[p.mood]})
}
export const canBuy=p=>Boolean(p&&p.active!==false&&p.availability!=='sold_out'&&p.purchase_enabled!==false&&p.price_status!=='indicative'&&Number.isFinite(Number(p.price))&&Number(p.price)>0)
export const productMeta=p=>[p.typeLabel,p.style].filter(Boolean).join(' · ')
export const featuredProducts=products=>[...site.featuredIds.map(id=>products.find(p=>p.id===id)).filter(Boolean),...products.filter(p=>!site.featuredIds.includes(p.id))]
export async function loadCatalog(client){
 if(!client){const r=await fetch('/catalog-preview.json');if(!r.ok)throw Error('The catalogue could not be loaded. Please try again.');return (await r.json()).filter(p=>p.active!==false).filter(isSelected).map(p=>normalizeProduct({...estimateParcel(p,enrichment[p.id]),...p}))}
 const all=[]
 for(let from=0;;from+=500){const {data,error}=await client.from('products').select('*').eq('active',true).in('catalog_source',[CATALOG_SOURCE,'sereine-admin']).order('id').range(from,from+499);if(error)throw Error('The catalogue is temporarily unavailable. Please try again.');all.push(...data);if(data.length<500)break}
 const {data:availability,error:stockError}=await client.rpc('catalog_availability');if(stockError)throw Error('Availability could not be refreshed. Please try again.');const status=new Map((availability||[]).map(x=>[Number(x.product_id),x.availability]));return all.filter(isSelected).map(p=>normalizeProduct({...p,availability:status.get(Number(p.id))||'unconfirmed'}))
}
const definitions={
 Calm:{copy:'Airy neutrals, soft daylight and tactile natural materials.',accent:'#6D7D72',name:'The Quiet Morning Room'},
 Cozy:{copy:'Warm light, plush textures and corners that invite you to stay.',accent:'#9C7B61',name:'The Soft Evening Room'},
 Minimal:{copy:'Clear lines, quiet color and objects chosen with intention.',accent:'#8B8E88',name:'The Clear Line Room'},
 Warm:{copy:'Honeyed woods, tactile surfaces and a gentle lived-in glow.',accent:'#A9784E',name:'The Golden Hour Room'},
 Romantic:{copy:'Soft curves, layered textiles and light that feels cinematic.',accent:'#A47772',name:'The Afterglow Room'},
 Energetic:{copy:'Confident accents, playful shapes and brighter visual rhythm.',accent:'#C5963E',name:'The Bright Ideas Room'}}
export const moods=Object.fromEntries(Object.entries(definitions).map(([name,data])=>[name,{...data,image:mediaUrl(site.moodCovers[name]),alternateImage:mediaUrl(site.moodAlternate[name]),ids:site.moodIds[name]}]))
export const rooms=[{slug:'living-room',name:'Living Room',copy:'Relax · Gather · Belong',mood:'Calm'},{slug:'bedroom',name:'Bedroom',copy:'Rest · Recharge · Be You',mood:'Romantic'},{slug:'dining-room',name:'Dining Room',copy:'Share · Dine · Together',mood:'Warm'},{slug:'bathroom',name:'Bathroom',copy:'Refresh · Restore · Reset',mood:'Calm'}].map(r=>({...r,image:mediaUrl(site.roomCovers[r.slug]),homeImage:mediaUrl(site.homeRoomCovers?.[r.slug]||site.roomCovers[r.slug])}))
export const vnd=n=>new Intl.NumberFormat('vi-VN',{style:'currency',currency:'VND'}).format(n)
