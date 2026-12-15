import {createClient} from 'npm:@supabase/supabase-js@2'
import {responses} from '../_shared/commerce.ts'

const maxImage=8*1024*1024
Deno.serve(async req=>{
 const {json,preflight}=responses(req);if(preflight)return preflight
 if(req.method!=='POST')return json({error:'Method not allowed'},405)
 try{
  const db=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
  const token=req.headers.get('Authorization')?.replace(/^Bearer\s+/i,'')
  if(!token)return json({error:'Sign in required'},401)
  const {data:auth,error:authError}=await db.auth.getUser(token)
  if(authError||!auth.user)return json({error:'Sign in required'},401)
  const {data:role,error:roleError}=await db.from('admin_users').select('user_id').eq('user_id',auth.user.id).maybeSingle()
  if(roleError||!role)return json({error:'Admin access required'},403)
  const contentType=req.headers.get('content-type')||''
  if(!contentType.startsWith('multipart/form-data;'))return json({error:'Choose a JPG, PNG or WebP file.'},400)
  if(Number(req.headers.get('content-length'))>maxImage+65536)return json({error:'Choose an image smaller than 8 MB.'},413)
  const reader=req.body?.getReader();if(!reader)return json({error:'Choose an image.'},400)
  const chunks:Uint8Array[]=[];let length=0
  for(;;){const {done,value}=await reader.read();if(done)break;length+=value.length;if(length>maxImage+65536){await reader.cancel();return json({error:'Choose an image smaller than 8 MB.'},413)}chunks.push(value)}
  const bytes=new Uint8Array(length);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length}
  let form:FormData
  try{form=await new Response(bytes,{headers:{'content-type':contentType}}).formData()}catch{return json({error:'The image upload is incomplete. Choose the file again.'},400)}
  const file=form.get('image')
  if(!file||typeof file==='string'||!file.size||file.size>maxImage)return json({error:'Choose an image smaller than 8 MB.'},400)
  const data=new Uint8Array(await file.arrayBuffer())
  const jpeg=data[0]===255&&data[1]===216&&data[2]===255
  const png=[137,80,78,71,13,10,26,10].every((v,i)=>data[i]===v)
  const webp=[82,73,70,70].every((v,i)=>data[i]===v)&&[87,69,66,80].every((v,i)=>data[i+8]===v)
  const extension=file.type==='image/jpeg'&&jpeg?'jpg':file.type==='image/png'&&png?'png':file.type==='image/webp'&&webp?'webp':null
  if(!extension)return json({error:'The file is not a valid JPG, PNG or WebP image.'},400)
  const path=`images/admin/${auth.user.id}/${crypto.randomUUID()}.${extension}`
  const storage=db.storage.from('sereine-media')
  const {error}=await storage.upload(path,data,{contentType:file.type,cacheControl:'31536000',upsert:false})
  if(error){console.error('Product image upload failed',error.message);return json({error:'The image could not be saved. Please retry; your product details are kept.'},502)}
  const {data:publicImage}=storage.getPublicUrl(path)
  return json({data:{image:publicImage.publicUrl,path}})
 }catch(e){console.error(e);return json({error:'Image upload failed. Please check your connection and retry.'},500)}
})
