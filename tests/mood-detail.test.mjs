import {readFile, mkdtemp, rm} from 'node:fs/promises'
import {resolve, dirname} from 'node:path'
import {fileURLToPath, pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'
import {build} from 'esbuild'
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..')
const products=JSON.parse(await readFile(resolve(root,'data/products.json'),'utf8'))
const scenes=JSON.parse(await readFile(resolve(root,'src/mood-scenes.json'),'utf8'))
const temp=await mkdtemp(resolve(root,'tests/.mood-'))
try {
  await build({
    stdin:{contents:`import React from 'react';import {renderToStaticMarkup} from 'react-dom/server';import {MemoryRouter} from 'react-router-dom';import MoodDetail from './src/MoodDetail.jsx';import {moods,normalizeProduct} from './src/catalog.js';import {moodPieces,moodPhotos} from './src/mood-product-media.js';export {moods,normalizeProduct,moodPieces,moodPhotos};export function render(name,products,space='',cart={}){return renderToStaticMarkup(<MemoryRouter initialEntries={['/mood/'+name+'?space='+space]}><MoodDetail products={products} cart={cart} wish={[]} add={()=>{}} toggleWish={()=>{}} ProductCard={({p})=><span>{p.name}</span>}/></MemoryRouter>)}`,resolveDir:root,loader:'jsx'},
    outfile:resolve(temp,'render.mjs'),bundle:true,platform:'node',format:'esm',packages:'external',loader:{'.css':'empty'},
    define:{'import.meta.env':JSON.stringify({VITE_MEDIA_BASE_URL:'/media'})},logLevel:'silent'
  })
  const mod=await import(pathToFileURL(resolve(temp,'render.mjs'))), ps=products.map(mod.normalizeProduct)
  let choices=0,photos=0
  for(const [name,mood] of Object.entries(mod.moods)){
    assert.equal(scenes[name].length,2)
   for(const scene of scenes[name]){
    const pieces=scene.pieces.map(item=>ps.find(p=>p.id===item.id))
    assert.equal(pieces.length,4)
    assert(pieces.every(Boolean))
    const html=mod.render(name,ps,scene.id)
    assert(html.includes(scene.src))
    assert(html.includes(scene.title))
    assert(html.includes(`Add ${pieces[0].name} to cart`))
    assert(html.includes(`/product/${pieces[0].slug}`))
    assert(html.includes('md-hotspot'))
    assert(!html.includes('Suggested pairings'))
    for(const product of pieces){
      choices++
      assert(html.includes(`Select ${product.name}`))
      for(const photo of mod.moodPhotos(product)){
        photos++
        assert(photo.url===product.image||product.gallery.some(g=>g.url===photo.url))
      }
    }
  }
  }
  const complete=mod.render('Warm',ps)
  assert(complete.includes('Add the whole room'))
  assert(complete.includes('Adds all 7 pieces listed below'))
  const unavailable=mod.render('Warm',ps.map(p=>p.id===100194?{...p,availability:'sold_out'}:p))
  assert.match(unavailable,/<button\b(?=[^>]*class="md-add-edit")(?=[^>]*disabled="")[^>]*>/)
  assert(unavailable.includes('The complete room is currently unavailable.'))
  const missing=mod.render('Warm',ps.filter(p=>p.id!==100194))
  assert.match(missing,/<button\b(?=[^>]*class="md-add-edit")(?=[^>]*disabled="")[^>]*>/)
  const overLimit=mod.render('Warm',ps,'',{100194:96})
  assert.match(overLimit,/<button\b(?=[^>]*class="md-add-edit")(?=[^>]*disabled="")[^>]*>/)
  assert(overLimit.includes('exceed the cart limit'))
  assert(!scenes.Energetic[1].pieces.some(p=>p.id===100567),'The patterned rug must not be paired with the patterned chair')
  assert(scenes.Energetic[1].pieces.some(p=>p.id===100038))
  for(const p of ps){assert(p.appearance&&p.estimated_dimensions&&p.care);assert.equal(new Set(p.gallery.map(g=>g.url)).size,p.gallery.length)}
  const sofa=ps.find(p=>p.id===100095)
  assert.equal(mod.moodPhotos(sofa).length,1,'Mismatched sofa lifestyle image must not be offered')
  assert.equal(mod.moodPhotos({...ps.find(p=>p.id===100092),gallery:[{url:'/unreviewed-photo.webp'}]}).length,1)
  assert.equal(choices,48)
  console.log(`Passed: 12 shoppable room scenes, ${choices} product choices; selected product links and actions agree.`)
} finally {await rm(temp,{recursive:true,force:true})}
