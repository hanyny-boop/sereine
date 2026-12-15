import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
import assert from 'node:assert/strict'
import {transform} from 'esbuild'
import {edgeHandler} from './edge-harness.mjs'
let handler,paymentStatus='pending',updated,productSaved,visibility,foundProduct=true,logs=[],productError=null,insertCount=0
const db={
  rpc:async(name,params)=>{assert.equal(name,'admin_commerce_action');if(paymentStatus!=='paid')return{error:{message:'PAYMENT_REQUIRED'}};updated={...params.p_record};return{data:{saved:true}}},
  auth:{getUser:async()=>({data:{user:{id:'admin-test'}}})},
  from:table=>{
    if(table==='admin_users')return{select:()=>({eq:()=>({maybeSingle:async()=>({data:{user_id:'admin-test'}})})})}
    if(table==='orders')return{
      select:()=>({eq:()=>({maybeSingle:async()=>({data:{id:'order-test',status:paymentStatus}})})}),
      update:record=>({eq:async()=>{updated=record;return{error:null}}})
    }
    if(table==='products')return{
     select:()=>({eq:()=>({maybeSingle:async()=>({data:foundProduct?{id:100001,image:'images/table/product.webp',gallery:[{path:'images/table/product.webp',role:'product'},{path:'images/table/lifestyle.webp',role:'lifestyle'}],catalog_source:'moods-2026'}:null})})}),
     insert:record=>({select:()=>({single:async()=>{insertCount++;productSaved=record;return{data:{id:record.id},error:productError}}})}),
     update:record=>({eq:()=>({select:()=>({maybeSingle:async()=>{if(Object.keys(record).length===1)visibility=record;else productSaved=record;return{data:foundProduct?{id:100001,...record}:null,error:productError}}})})})
    }
    if(table==='admin_activity')return{insert:async record=>{logs.push(record);return{error:null}}}
    throw Error(`Unexpected table ${table}`)
  }
}
handler=await edgeHandler('../supabase/functions/admin-api/index.ts',db)
const request=(action,record)=>handler(new Request('https://example.test',{method:'POST',headers:{Authorization:'Bearer test'},body:JSON.stringify({action,record})}))
assert.equal((await request('update-delivery',{id:'order-test',fulfillment_status:'delivered'})).status,409)
assert.equal(updated,undefined)
assert.equal((await request('update-delivery',{id:'order-test',fulfillment_status:'invalid'})).status,400)
paymentStatus='paid'
assert.equal((await request('update-delivery',{id:'order-test',fulfillment_status:'shipped',shipping_carrier:'Test carrier',tracking_number:'DEMO-123'})).status,200)
assert.equal(updated.fulfillment_status,'shipped')
assert.equal(updated.tracking_number,'DEMO-123')
assert.equal(updated.status,undefined,'Delivery changes must never mark payment as paid')
assert.equal(logs[0].action,'update-delivery')
const product={id:100001,price:10000,slug:'sample',name:'Sample',category:'Tables',mood:'Calm',material:'Confirmed wood',product_type:'side-table',room:'living-room',image:'images/table/product.webp',price_status:'confirmed',purchase_enabled:true,active:true,dimensions:'60 × 40 × 45 cm',delivery_estimate:'Store-confirmed estimate'}
assert.equal((await request('save-product',product)).status,200)
assert.equal(productSaved.dimensions,product.dimensions)
assert.equal(productSaved.image,product.image)
assert.equal((await request('save-product',{...product,image:'javascript:alert(1)'})).status,400)
assert.equal((await request('save-product',{...product,image:'images/../private'})).status,400)
console.log('Passed: admin delivery changes require verified payment, preserve payment status, log updates; confirmed specs and catalogue asset paths save correctly.')

assert.equal((await request('set-product-visibility',{id:100001,active:false})).status,200)
assert.deepEqual(JSON.parse(JSON.stringify(visibility)),{active:false},'Visibility must not overwrite prices, images or purchase settings')
assert.equal(logs.at(-1).action,'set-product-visibility')
assert.equal((await request('set-product-visibility',{id:100001,active:true})).status,200)
assert.equal(visibility.active,true)
for(const record of [{id:100001,active:'false'},{id:-1,active:false},{id:1.5,active:false},{}])assert.equal((await request('set-product-visibility',record)).status,400)
foundProduct=false
assert.equal((await request('set-product-visibility',{id:100001,active:false})).status,404)
console.log('Passed: hide/show only changes visibility, validates input, handles missing products and records admin activity.')

foundProduct=true
assert.equal((await request('save-product',{...product,image:'https://example.test/new.webp',compatible_rooms:['bedroom'],mood_tags:['Warm']})).status,200)
assert.equal(productSaved.gallery[0].url,'https://example.test/new.webp')
assert.equal(productSaved.gallery.length,3,'Changing the cover preserves the existing gallery')
assert.deepEqual(Array.from(productSaved.compatible_rooms),['living-room','bedroom'])
assert.deepEqual(Array.from(productSaved.mood_tags),['Calm','Warm'])
assert.equal((await request('save-product',{...product,room:'typo-room'})).status,400)
assert.equal((await request('save-product',{...product,mood_tags:['typo-mood']})).status,400)
assert.equal((await request('save-product',{...product,product_type:'unknown'})).status,400)
foundProduct=false
assert.equal((await request('save-product',product)).status,404)
assert.equal((await request('create-product',{...product,id:100001})).status,200)
assert.notEqual(productSaved.id,100001,'Creating never overwrites the supplied existing reference')
assert(Number.isSafeInteger(productSaved.id))
assert.equal(productSaved.catalog_source,'sereine-admin')
assert.equal(logs.at(-1).action,'create-product')
productError={code:'23505',message:'duplicate key value violates unique constraint products_slug_key'}
const duplicate=await request('create-product',product)
assert.equal(duplicate.status,409);assert.match((await duplicate.json()).error,/slug is already in use/)
console.log('Passed: product creation uses a new reference, update requires an existing record, duplicate slugs are rejected, cover gallery and room/mood placements are preserved.')
