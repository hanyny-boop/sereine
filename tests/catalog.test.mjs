import assert from 'node:assert/strict'
import {access,readFile,mkdtemp,rm} from 'node:fs/promises'
import {resolve} from 'node:path'
import {pathToFileURL,fileURLToPath} from 'node:url'
import {build} from 'esbuild'
const root=fileURLToPath(new URL('..',import.meta.url))
const products=JSON.parse(await readFile(resolve(root,'data/products.json'),'utf8'))
const manifest=JSON.parse(await readFile(resolve(root,'data/upload-manifest.json'),'utf8'))
const source=JSON.parse(await readFile(resolve(root,'data/image-source-map.json'),'utf8'))
const files=new Set(manifest.files.map(f=>f.path))
const site=JSON.parse(await readFile(resolve(root,'src/site-content.json'),'utf8'))
assert.equal(products.length,317)
assert.equal(new Set(products.map(p=>p.name)).size,products.length)
assert.equal(new Set(products.map(p=>p.slug)).size,products.length)
assert.deepEqual(new Set(site.catalogIds),new Set(products.map(p=>p.id)))
assert.equal(new Set(products.map(p=>p.product_type)).size,23)
assert.equal(new Set(products.map(p=>p.room)).size,4)
assert.equal(new Set(source.map(x=>x.storagePath)).size,357)
assert(manifest.totalBytes<=100000000)
assert(manifest.files.every(f=>f.bytes<=50000000))
assert.equal(manifest.totalBytes,manifest.files.reduce((sum,f)=>sum+f.bytes,0))
assert.equal(Object.keys(site.moodIds).length,6)
assert.equal(Object.keys(site.roomProductIds).length,4)
for(const [mood,ids] of Object.entries(site.moodIds)){
 assert.equal(ids.length,4)
 for(const id of ids){const p=products.find(p=>p.id===id);assert((site.productTags[id]?.mood_tags||p?.mood_tags)?.includes(mood))}
 assert(products.filter(p=>p.mood_tags.includes(mood)&&!ids.includes(p.id)).length>=4)
}
for(const [room,ids] of Object.entries(site.roomProductIds)){
 assert(ids.length>=6)
 for(const id of ids){const p=products.find(p=>p.id===id);assert(p?.cutout_image);assert(p.compatible_rooms.includes(room))}
}
for(const p of [site.heroImage,site.studioImage,...Object.values(site.moodCovers),...Object.values(site.moodAlternate),...Object.values(site.roomCovers),...Object.values(site.homeRoomCovers ?? {})]){
 if(p.startsWith('/')) await access(resolve(root,'public',p.slice(1)))
 else assert(files.has(p), `Missing catalog image: ${p}`)
}
for(const p of products){assert(p.price>0&&Number.isSafeInteger(p.price));assert(p.mood_tags.includes(p.mood));assert(p.compatible_rooms.includes(p.room));assert(files.has(p.image));for(const g of p.gallery)assert(files.has(g.path));if(p.cutout_image)assert(p.gallery.some(g=>g.path===p.cutout_image&&g.transparent))}
const temp=await mkdtemp(resolve(root,'tests/.render-'))
try{
 await build({stdin:{contents:`import React from 'react';import {renderToStaticMarkup} from 'react-dom/server';import {MemoryRouter} from 'react-router-dom';import Shop from './src/ShopPage.jsx';import Room from './src/RoomDesigner.jsx';import Mood from './src/MoodShowcase.jsx';import Gallery from './src/ProductGallery.jsx';import {ProductPreviewProvider} from './src/ProductPreview.jsx';import {normalizeProduct,loadCatalog,rooms,canBuy} from './src/catalog.js';export {normalizeProduct,loadCatalog,rooms,canBuy};export function render(name,ps,path='/shop'){const props={products:ps,wish:[],add:()=>{},toggleWish:()=>{}};const page=name==='shop'?<Shop {...props}/>:name==='room'?<Room {...props}/>:name==='mood'?<Mood/>:<Gallery product={ps[0]}/>;return renderToStaticMarkup(<MemoryRouter initialEntries={[path]}><ProductPreviewProvider {...props}>{page}</ProductPreviewProvider></MemoryRouter>)}` ,resolveDir:root,loader:'jsx'},outfile:resolve(temp,'render.mjs'),bundle:true,platform:'node',format:'esm',packages:'external',loader:{'.css':'empty'},define:{'import.meta.env':JSON.stringify({VITE_MEDIA_BASE_URL:'/media'})},logLevel:'silent'})
 const mod=await import(pathToFileURL(resolve(temp,'render.mjs'))),ps=products.map(mod.normalizeProduct)
 assert(ps.every(mod.canBuy));for(const patch of [{active:false},{purchase_enabled:false},{price_status:'indicative'},{price:0},{price:NaN},{price:Infinity}])assert.equal(mod.canBuy({...ps[0],...patch}),false)
 const managed=mod.normalizeProduct({...products[0],catalog_source:'sereine-admin',compatible_rooms:['bathroom'],mood_tags:['Warm']})
 assert.deepEqual(managed.rooms,['bathroom']);assert.deepEqual(managed.moodTags,['Warm'])
 const newProduct=mod.normalizeProduct({...products[0],id:4321000000,slug:'admin-new-piece',catalog_source:'sereine-admin',compatible_rooms:['bathroom'],mood_tags:['Warm'],image:'https://example.test/new.png',gallery:[{url:'https://example.test/new.png',role:'product'}]})
 assert.equal(newProduct.image,'https://example.test/new.png')
 assert(mod.render('shop',[newProduct],'/shop?room=bathroom&mood=Warm').includes(newProduct.name))
 assert(!mod.render('shop',[newProduct],'/shop?room=bedroom').includes('class="shop-product-v7"'))
 const html=mod.render('shop',ps,'/shop');assert.equal((html.match(/class="shop-product-v7"/g)||[]).length,24);assert(html.includes('Show more'));assert.equal((html.match(/>\+ Add to cart<\/button>/g)||[]).length,24);assert.equal((html.match(/>Buy now<\/button>/g)||[]).length,24);assert(!html.includes('View piece'));assert(!html.includes('Indicative price'))
 const beds=ps.filter(p=>p.product_type==='bed'&&p.rooms.includes('bedroom'))
 assert.equal((mod.render('shop',ps,'/shop?type=bed&room=bedroom').match(/class="shop-product-v7"/g)||[]).length,beds.length)
 for(const r of mod.rooms){const h=mod.render('room',ps,`/rooms/${r.slug}`);assert(h.includes('Find your piece'));assert(h.includes(r.name));assert(!h.includes('src="undefined"'));assert(!h.includes('No pieces available'));assert(h.includes('Add to cart'))}
 assert(mod.render('mood',ps,'/moods').includes('Six atmospheres.'))
 for(const p of ps){const h=mod.render('gallery',[p]);assert(h.includes(p.name));assert(!h.includes('src="undefined"'))}
 const many=Array.from({length:1203},(_,i)=>({...products[0],id:100001+i}));let calls=0
 const client={rpc:async()=>({data:many.map(p=>({product_id:p.id,availability:'unconfirmed'})),error:null}),from:()=>({select(){return this},eq(){return this},in(){return this},order(){return this},async range(a,b){calls++;return{data:many.slice(a,b+1),error:null}}})}
 assert.equal((await mod.loadCatalog(client)).length,products.length);assert.equal(calls,3)
 console.log('Passed: curated image coverage; 317 products; 23 types; 6 moods; 4 rooms with transparent assets; filtered shop, room/mood/gallery rendering; API pagination and curated filtering; purchase state.')
}finally{await rm(temp,{recursive:true,force:true})}
