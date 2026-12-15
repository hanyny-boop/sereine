import assert from 'node:assert/strict'
import test from 'node:test'
import {readFile,mkdtemp,rm} from 'node:fs/promises'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {build} from 'esbuild'
import {uniqueProductImages} from '../src/product-gallery.js'
import {colorOptions,materialOptions,productAttributes,matchesAttributes} from '../src/product-attributes.js'
const products=JSON.parse(await readFile(new URL('../data/products.json',import.meta.url)))
const notes=JSON.parse(await readFile(new URL('../src/product-enrichment.json',import.meta.url)))
test('317 products have display dimensions, valid colours and visible finishes',()=>{
 for(const p of products){const n=notes[p.id];assert.match(n.estimated_dimensions,/\d+.*cm$/);assert(n.color_groups.length);assert(n.material_groups.length);for(const id of n.color_groups)assert(colorOptions.some(c=>c.id===id),`${p.id}: ${id}`);for(const id of n.material_groups)assert(materialOptions.some(c=>c.id===id),`${p.id}: ${id}`)}
 assert.deepEqual(productAttributes({colors:['White']},{color_groups:['brown']}).colorGroups,['white'])
})
test('same product/cutout pose appears once; other views and room cutouts survive',()=>{
 const p=products.find(p=>p.id===100009),before=structuredClone(p)
 assert.equal(uniqueProductImages(p.gallery).length,1);assert.deepEqual(p,before)
 const hash='a'.repeat(64),first={path:`products/${hash}.webp`,role:'product'},same={path:`copy/${hash}.webp`,role:'alternate'},other={path:'views/side.webp',role:'alternate'}
 assert.deepEqual(uniqueProductImages([first,same,other,other]),[first,other])
 assert.equal(uniqueProductImages([{path:'only-cutout.webp',role:'cutout'}]).length,1)
})
test('colour alternatives combine with material, category and type filters',async()=>{
 const root=process.cwd(),tmp=await mkdtemp(resolve(root,'tests/.attributes-'))
 try{
  await build({stdin:{contents:`import React from 'react';import {renderToStaticMarkup} from 'react-dom/server';import {MemoryRouter} from 'react-router-dom';import Shop from './src/ShopPage.jsx';import {normalizeProduct} from './src/catalog.js';export {normalizeProduct};export const render=(ps,path)=>renderToStaticMarkup(<MemoryRouter initialEntries={[path]}><Shop products={ps} wish={[]} add={()=>{}} toggleWish={()=>{}}/></MemoryRouter>);`,resolveDir:root,loader:'jsx'},outfile:resolve(tmp,'render.mjs'),bundle:true,platform:'node',format:'esm',packages:'external',loader:{'.css':'empty'},define:{'import.meta.env':'{}'},logLevel:'silent'})
  const {render,normalizeProduct}=await import(pathToFileURL(resolve(tmp,'render.mjs'))),ps=products.map(normalizeProduct)
  const url='/shop?color=brown&color=white&material=wood-look&type=dining-chair'
  const expected=ps.filter(p=>p.product_type==='dining-chair'&&matchesAttributes(p,['brown','white'],['wood-look']))
  assert(expected.length>0)
  let html=render(ps,url);assert.equal((html.match(/class="shop-product-v7"/g)||[]).length,expected.length);assert(html.includes('Colour'));assert(html.includes('Material &amp; finish'))
  for(const p of expected)assert(html.includes(p.name))
  html=render(ps,'/shop?color=purple&material=glass-look');assert(html.includes('No pieces found.'))
  const premium=normalizeProduct({...products[0],id:900000000001,slug:'qa-premium',name:'QA premium piece',price:75000000,catalog_source:'sereine-admin'})
  assert(render([premium],'/shop').includes('QA premium piece'),'New products above 50 million must appear without a price filter')
  assert(render([premium],'/shop?max_price=50000000').includes('No pieces found.'),'An explicit maximum still filters expensive products')
 }finally{await rm(tmp,{recursive:true,force:true})}
})
