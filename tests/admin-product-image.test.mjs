import test from 'node:test'
import assert from 'node:assert/strict'
import {edgeHandler} from './edge-harness.mjs'
import {validateProductImage,uploadProductImage,MAX_PRODUCT_IMAGE_BYTES} from '../src/admin-product-image.js'

const png=new Uint8Array([137,80,78,71,13,10,26,10,0,0,0,0])
async function fixture({signedIn=true,admin=true,storageError=null}={}){
 const uploads=[]
 const db={auth:{getUser:async()=>({data:{user:signedIn?{id:'00000000-0000-4000-8000-000000000001'}:null},error:null})},from:()=>({select:()=>({eq:()=>({maybeSingle:async()=>({data:admin?{user_id:'admin'}:null})})})}),storage:{from:bucket=>({upload:async(path,data,options)=>{uploads.push({bucket,path,size:data.length,options});return{error:storageError}},getPublicUrl:path=>({data:{publicUrl:`https://example.test/${path}`}})})}}
 return {handler:await edgeHandler('../supabase/functions/admin-product-image/index.ts',db),uploads}
}
function request(bytes=png,type='image/png',headers={}){
 const body=new FormData();body.append('image',new Blob([bytes],{type}),'photo.png')
 return new Request('https://example.test/upload',{method:'POST',headers:{Authorization:'Bearer test',...headers},body})
}
test('only authenticated admins can upload product photos',async()=>{
 for(const options of [{signedIn:false},{admin:false}]){
  const {handler,uploads}=await fixture(options)
  assert.equal((await handler(request())).status,options.signedIn===false?401:403)
  assert.equal(uploads.length,0)
 }
 const {handler}=await fixture()
 assert.equal((await handler(new Request('https://example.test/upload',{method:'POST'}))).status,401)
})
test('upload verifies image signature, enforces size, never overwrites a stored photo',async()=>{
 const {handler,uploads}=await fixture()
 assert.equal((await handler(request(new TextEncoder().encode('<svg></svg>'),'image/png'))).status,400)
 assert.equal((await handler(request(png,'image/jpeg'))).status,400)
 assert.equal((await handler(request(png,'image/png',{'content-length':String(MAX_PRODUCT_IMAGE_BYTES+65537)}))).status,413)
 const result=await handler(request());assert.equal(result.status,200)
 assert.match((await result.json()).data.image,/images\/admin\/.+\.png$/)
 assert.equal(uploads.length,1);assert.equal(uploads[0].bucket,'sereine-media')
 assert.equal(uploads[0].options.upsert,false)
 assert.equal(uploads[0].options.contentType,'image/png')
})
test('storage failures are actionable and never return a saved image',async()=>{
 const {handler}=await fixture({storageError:{message:'test unavailable'}})
 const result=await handler(request());assert.equal(result.status,502)
 const body=await result.json();assert.equal(body.data,undefined);assert.match(body.error,/details are kept/)
})
test('file validation and client upload preserve clear server errors',async()=>{
 assert.throws(()=>validateProductImage({type:'image/heic',size:100}),/Convert HEIC/)
 assert.throws(()=>validateProductImage({type:'image/png',size:MAX_PRODUCT_IMAGE_BYTES+1}),/8 MB/)
 const file=new File([png],'image.png',{type:'image/png'})
 const result=await uploadProductImage({functions:{invoke:async(name,{body})=>{
  assert.equal(name,'admin-product-image');assert.equal(body.get('image').name,'image.png')
  return {data:{data:{image:'https://example.test/photo.png'}}}
 }}},file)
 assert.equal(result.image,'https://example.test/photo.png')
 await assert.rejects(uploadProductImage({functions:{invoke:async()=>({error:{context:new Response(JSON.stringify({error:'Admin access required'}),{status:403})}})}},file),/Admin access required/)
})
