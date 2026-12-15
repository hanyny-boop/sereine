import {createClient} from 'npm:@supabase/supabase-js@2'
import {responses,commerceError} from '../_shared/commerce.ts'
import {parseAdminOrderQuery} from '../_shared/admin-order-query.ts'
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
 const {action,record,page=1,filters}=await req.json()
 let data:unknown
 if(action==='commerce-read'){
 const results=await Promise.all(['commerce_settings','store_promotions','journal_posts','inventory','products','customer_messages','guest_messages'].map(table=>db.from(table).select('*')))
 if(results.some(r=>r.error))throw results.find(r=>r.error).error
 const reserved=await db.from('stock_reservations').select('product_id,quantity,expires_at').eq('state','held');if(reserved.error)throw reserved.error
 data={settings:results[0].data[0],promotion:results[1].data[0],posts:results[2].data,inventory:results[3].data,reserved:reserved.data,products:results[4].data,messages:[...results[5].data,...results[6].data.map(({token_hash,rate_hash,...m})=>({...m,guest:true}))].sort((a,b)=>b.created_at.localeCompare(a.created_at))}
 }else if(action==='reply-message'){
 if(!record||typeof record.id!=='string'||!Number.isInteger(record.revision)||typeof record.reply!=='string'||record.reply.trim().length<3||record.reply.length>3000||!['open','answered','closed'].includes(record.status))return json({error:'Check the reply and message status.'},400)
 const result=await db.from(record.guest===true?'guest_messages':'customer_messages').update({reply:record.reply.trim(),status:record.status,revision:record.revision+1,updated_at:new Date().toISOString()}).eq('id',record.id).eq('revision',record.revision).select('id');if(result.error)throw result.error;if(!result.data?.length)return json({error:'Message changed. Reload before replying.'},409)
 await db.from('admin_activity').insert({actor_id:auth.user.id,action:'reply-message',target:record.id});data={saved:true}
 }else if(action==='commerce-action'){
 const result=await db.rpc('admin_commerce_action',{p_actor:auth.user.id,p_action:record.action,p_record:record.value});if(result.error)return json(commerceError(result.error),409);data=result.data
 }else if(action==='save-post'){
 if(!record||!/^([a-z0-9]+-)*[a-z0-9]+$/.test(record.slug)||!record.title?.trim()||!record.image_alt?.trim()||!/^https:\/\//.test(record.image)||!Array.isArray(record.paragraphs)||record.paragraphs.length>50)return json({error:'Check the article title, slug, HTTPS image, alt text and paragraphs.'},400)
 const post={slug:record.slug,title:String(record.title).slice(0,160),label:String(record.label||'Journal').slice(0,50),intro:String(record.intro||'').slice(0,1000),image:record.image,image_alt:String(record.image_alt).slice(0,300),paragraphs:record.paragraphs.map(x=>String(x).slice(0,5000)),published:record.published===true,revision:Number(record.revision||0)+1,updated_at:new Date().toISOString()}
 const existing=await db.from('journal_posts').select('revision').eq('slug',record.slug).maybeSingle();if(existing.error)throw existing.error
 if(existing.data&&existing.data.revision!==record.revision)return json({error:'Article changed. Reload before saving.'},409)
 const result=existing.data?await db.from('journal_posts').update(post).eq('slug',record.slug).eq('revision',record.revision).select('slug'):await db.from('journal_posts').insert(post).select('slug')
 if(result.error)throw result.error;if(!result.data?.length)return json({error:'Article changed. Reload before saving.'},409)
 await db.from('admin_activity').insert({actor_id:auth.user.id,action:'save-post',target:record.slug});data={saved:true}
 }else if(action==='accounts'){
 const result=await db.auth.admin.listUsers({page:Math.max(1,Number(page)||1),perPage:100});if(result.error)throw result.error
 const roles=await db.from('admin_users').select('user_id');if(roles.error)throw roles.error
 data=result.data.users.map(u=>({id:u.id,email:u.email,phone:u.phone,name:u.user_metadata?.full_name||'',created_at:u.created_at,last_sign_in_at:u.last_sign_in_at,banned_until:u.banned_until,is_admin:roles.data.some(r=>r.user_id===u.id)}))
 }else if(action==='orders'){
 let search
 try{search=parseAdminOrderQuery(filters,page)}catch(e){return json({error:e.message},400)}
 const payment=search.params.p_payment
 if(['refund_requested','refund_pending','refunded'].includes(payment))search.params.p_payment='paid'
 let orders=db.rpc('admin_search_orders',search.params,{count:'exact'})
  .select('*,order_items(product_id,quantity,unit_price),order_requests(*),order_history(*)')
 if(payment==='refund_requested')orders=orders.eq('cancellation_requested',true)
 if(payment==='refund_pending'||payment==='refunded')orders=orders.eq('refund_status',payment==='refunded'?'refunded':'pending')
 const result=await orders.order('created_at',{ascending:false}).order('id',{ascending:false}).range(search.from,search.to)
 if(result.error)throw result.error
 data=filters===undefined?(result.data||[]):{rows:result.data||[],total:result.count||0,page:search.page,pageSize:100}
 }else if(['products','transactions','activity'].includes(action)){
 const table={products:'products',orders:'orders',transactions:'payment_events',activity:'admin_activity'}[action]!
 const columns={products:'*',orders:'*,order_items(product_id,quantity,unit_price),order_requests(*),order_history(*)',transactions:'id,order_id,created_at',activity:'*'}[action]!
 const result=await db.from(table).select(columns).order('created_at',{ascending:false}).range((Math.max(1,Number(page)||1)-1)*100,Math.max(1,Number(page)||1)*100-1);if(result.error)throw result.error;data=result.data
 }else if(action==='save-product'||action==='create-product'){
 const creating=action==='create-product'
 if(!record||(!creating&&(!Number.isSafeInteger(Number(record.id))||Number(record.id)<1))||!Number.isSafeInteger(Number(record.price))||Number(record.price)<0)return json({error:'Enter a valid product reference and price.'},400)
 for(const field of ['slug','name','category','mood','material','image'])if(typeof record[field]!=='string'||!record[field].trim())return json({error:`Missing ${field}`},400)
 if(!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(record.slug)||record.slug.length>160)return json({error:'Use lowercase letters, numbers and hyphens for the product URL slug.'},400)
 if(!/^https:\/\//.test(record.image)&&!/^\/(?!\/)/.test(record.image)&&!(/^(images|site|room-backgrounds)\/[\w./-]+$/.test(record.image)&&!record.image.includes('..')))return json({error:'Use an HTTPS image URL or a catalogue asset path'},400)
 const roomNames=['living-room','bedroom','dining-room','bathroom'],moodNames=['Calm','Cozy','Minimal','Warm','Romantic','Energetic']
 const productTypes=['sofa','armchair','dining-chair','rocking-chair','stool','ottoman','coffee-table','side-table','dining-table','desk','bedside-table','chest-of-drawers','tv-console','shelving','bed','mirror','rug','bathroom-vanity','pendant-light','wall-light','ceiling-light','table-lamp','floor-lamp']
 if(!roomNames.includes(record.room)||!moodNames.includes(record.mood)||!productTypes.includes(record.product_type))return json({error:'Choose a valid product type, primary room and mood.'},400)
 if((record.compatible_rooms!==undefined&&(!Array.isArray(record.compatible_rooms)||record.compatible_rooms.some(x=>!roomNames.includes(x))))||(record.mood_tags!==undefined&&(!Array.isArray(record.mood_tags)||record.mood_tags.some(x=>!moodNames.includes(x)))))return json({error:'Choose valid rooms and moods for this product.'},400)
 if(record.purchase_enabled===true&&(record.price_status==='indicative'||Number(record.price)<=0))return json({error:'Confirm a positive selling price before enabling purchase'},400)
 let existing=null
 if(!creating){const lookup=await db.from('products').select('id,image,gallery,catalog_source').eq('id',Number(record.id)).maybeSingle();if(lookup.error)throw lookup.error;existing=lookup.data;if(!existing)return json({error:'This product no longer exists. Reload the product list.'},404)}
 const image=record.image.trim(),imageChanged=!existing||existing.image!==image
 const gallery=Array.isArray(existing?.gallery)?existing.gallery:[]
 if(record.specifications_confirmed===true&&(!String(record.dimensions||'').trim()||/not confirmed|not yet confirmed|details on request/i.test(record.dimensions+' '+record.material)))return json({error:'Check dimensions and material before verification.'},400)
 const packing:Record<string,number|null>={}
 const keys=['package_g','package_cm_l','package_cm_w','package_cm_h']
 if(keys.some(k=>k in record)){
  const values=keys.map(k=>record[k]==null||record[k]===''?null:Number(record[k]))
  if(!values.every(x=>x===null)&&!values.every((x,i)=>x!==null&&Number.isInteger(x)&&x>=1&&x<=(i?1000:1000000)))return json({error:'Invalid parcel measurements.'},400)
  keys.forEach((k,i)=>packing[k]=values[i])
 }
 const product={...packing,price:Number(record.price),slug:record.slug.trim(),name:record.name.trim().slice(0,300),category:record.category.trim().slice(0,100),mood:record.mood,material:record.material.trim().slice(0,1000),image,description:String(record.description||'').slice(0,10000),colors:Array.isArray(record.colors)?record.colors.map(x=>String(x).trim()).filter(Boolean).slice(0,30):[],active:record.active===true,catalog_source:'sereine-admin',product_type:record.product_type,type_label:record.type_label||null,room:record.room,compatible_rooms:[...new Set([record.room,...(record.compatible_rooms||[])])],mood_tags:[...new Set([record.mood,...(record.mood_tags||[])])],price_status:record.price_status==='indicative'?'indicative':'confirmed',purchase_enabled:record.purchase_enabled===true,
 dimensions:String(record.dimensions||'').trim().slice(0,300)||null,delivery_estimate:String(record.delivery_estimate||'').trim().slice(0,300)||null,specifications_confirmed:record.specifications_confirmed===true,
 ...(imageChanged?{gallery:[{url:image,role:'product'},...gallery.filter(g=>(g.url||g.path)!==image)]}:{})}
 let result
 if(creating){
  for(let attempt=0;attempt<3;attempt++){
   const id=parseInt(crypto.randomUUID().replaceAll('-','').slice(0,12),16)||1
   result=await db.from('products').insert({...product,id}).select('id').single()
   if(result.error?.code==='23505'&&String(result.error.message).includes('products_pkey'))continue
   break
  }
 }else result=await db.from('products').update(product).eq('id',Number(record.id)).select('id').maybeSingle()
 if(result.error?.code==='23505')return json({error:'This product URL slug is already in use. Choose a different slug.'},409)
 if(result.error)throw result.error
 if(!result.data)return json({error:'This product no longer exists. Reload the product list.'},404)
 record.id=result.data.id;data={saved:true,id:result.data.id}
 }else if(action==='set-product-visibility'){
 if(!Number.isSafeInteger(record?.id)||record.id<1||typeof record.active!=='boolean')return json({error:'Invalid product visibility update'},400)
 const result=await db.from('products').update({active:record.active}).eq('id',record.id).select('id,active').maybeSingle()
 if(result.error)throw result.error
 if(!result.data)return json({error:'Product not found'},404)
 data={saved:true,product:result.data}
 }else if(action==='update-delivery'){
 if(typeof record?.id!=='string'||!['unconfirmed','processing','shipped','delivered','on_hold'].includes(record.fulfillment_status))return json({error:'Invalid delivery update'},400)
 const result=await db.rpc('admin_commerce_action',{p_actor:auth.user.id,p_action:'delivery',p_record:record});if(result.error)return json(commerceError(result.error),409);data=result.data
 }else if(action==='set-account-status'){
 if(typeof record?.id!=='string'||typeof record?.banned!=='boolean')return json({error:'Invalid account'},400)
 const {data:admin,error}=await db.from('admin_users').select('user_id').eq('user_id',record.id).maybeSingle();if(error)throw error
 if(admin)return json({error:'Admin accounts cannot be suspended here'},400)
 const result=await db.auth.admin.updateUserById(record.id,{ban_duration:record.banned?'876000h':'none'});if(result.error)throw result.error;data={saved:true}
 }else return json({error:'Unknown action'},400)
 if(['create-product','save-product','set-product-visibility','set-account-status','update-delivery'].includes(action)){
 const log=await db.from('admin_activity').insert({actor_id:auth.user.id,action,target:String(record.id)});if(log.error)throw log.error
 }
 return json({data})
 }catch(e){console.error(e);return json({error:e?.code==='42703'||e?.code==='PGRST204'?'The store database needs the latest delivery and product update. Please contact the site administrator.':'Admin request failed. Please try again or contact the site administrator.'},500)}
})
