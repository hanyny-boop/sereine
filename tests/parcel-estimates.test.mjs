import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {estimateParcel} from '../src/parcel-estimates.js'
const read=path=>JSON.parse(readFileSync(new URL(path,import.meta.url)))
test('catalogue has positive whole parcel measurements and separate net weight',()=>{
 const notes=read('../src/product-enrichment.json')
 for(const p of read('../public/catalog-preview.json')){
  const v=estimateParcel(p,notes[p.id])
  assert.equal(v.package_estimated,true,p.name)
  assert.ok(v.estimated_weight_g>0&&v.estimated_weight_g<v.package_g,p.name)
  assert.ok([v.package_g,v.package_cm_l,v.package_cm_w,v.package_cm_h].every(n=>Number.isSafeInteger(n)&&n>0),p.name)
  assert.equal(v.estimated_size,notes[p.id].estimated_dimensions)
 }
})
test('rug is rolled, and unknown types have no invented parcel',()=>{
 const rug=estimateParcel({product_type:'rug'})
 assert.deepEqual([rug.package_cm_l,rug.package_cm_w,rug.package_cm_h],[165,20,20])
 assert.deepEqual(estimateParcel({product_type:'unknown'}),{})
})
