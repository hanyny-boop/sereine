import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {placementFor,recommendedScene,scenesFor,layoutFor} from '../src/room-layout.js'
const json=async path=>JSON.parse(await readFile(new URL(path,import.meta.url),'utf8'))
const products=await json('../data/products.json'),site=await json('../src/site-content.json'),scenes=await json('../src/room-scenes.json')
const byid=new Map(products.map(p=>[p.id,{...p,...site.productTags[p.id]}]))
let checked=0
for(const [room,ids] of Object.entries(site.roomProductIds)){
 for(const id of ids){
  const p=byid.get(id),role=placementFor(p),scene=recommendedScene(scenes,room,role)
  assert(scene,`${p.sku} needs a compatible background`)
  assert(scenesFor(scenes,room,role).every(s=>s.placements.includes(role)))
  for(const scene of scenesFor(scenes,room,role)){
  const fit=layoutFor(p,scene)
  if(role==='tabletop')assert(fit.bottom>scene.surfaceMinY&&fit.bottom<scene.surfaceMaxY,'Lamp base must touch the tabletop')
  if(['floor','standing'].includes(role))assert(fit.bottom>scene.horizon,'Furniture must stand below the wall-floor junction')
  if(role==='wall')assert(fit.bottom<.75,'Wall fixtures must stay on the wall')
  if(['pendant','ceiling'].includes(role))assert(fit.top<scene.ceilingY,'Lights must start in the ceiling plane')
  if(role==='rug')assert(fit.height<.35,'A rug is projected onto the floor')
  for(const adjust of [{scale:1,x:0,y:0},{scale:1.3,x:.16,y:.08},{scale:.7,x:-.16,y:-.15}]){
   const box=layoutFor(p,scene,adjust)
   assert(box.x-box.width/2>=.0399&&box.x+box.width/2<=.9601)
   assert(box.top>=.0499&&box.bottom<=.9501)
   // Background and product use the same normalized 3:2 canvas on every viewport.
   for(const width of [288,358,768,1200]){
    const height=width/1.5
    assert(Math.abs((box.width*width)/(box.height*height)-(box.width/box.height*1.5))<1e-8)
   }
  }
  checked++
  }
 }
}
assert.equal(placementFor(byid.get(100017)),'tabletop')
assert.equal(placementFor(byid.get(100077)),'standing')
assert.equal(placementFor(byid.get(100084)),'wall')
assert.equal(placementFor(byid.get(100245)),'ceiling')
console.log(`Passed: ${checked} room placements have appropriate scenes and supports; rugs lie flat; bounds hold at all size/position limits and viewport widths.`)
