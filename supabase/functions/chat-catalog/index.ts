import {createClient} from 'npm:@supabase/supabase-js@2'
import {parseFilters,catalogueResult} from './catalog.js'

const headers={'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','Access-Control-Allow-Origin':'*','Access-Control-Allow-Methods':'GET, OPTIONS','Access-Control-Allow-Headers':'content-type','X-Content-Type-Options':'nosniff'}
const json=(value:unknown,status=200)=>new Response(JSON.stringify(value),{status,headers})
// Deliberately use the public anon role: this action can read no private customer data.
const db=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_ANON_KEY')!,{auth:{persistSession:false,autoRefreshToken:false}})
const columns='id,slug,name,sku,category,product_type,mood,mood_tags,room,compatible_rooms,style,colors,price,price_status,purchase_enabled,active,catalog_source,specifications_confirmed,dimensions,material'
Deno.serve(async(req:Request)=>{
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers})
 if(req.method!=='GET')return json({error:'Read-only endpoint. Use GET.'},405)
 let filters
 try{const url=new URL(req.url);if([...url.searchParams.keys()].some(k=>k!=='filters'))throw Error('Only the filters query parameter is accepted');filters=parseFilters(url.searchParams.get('filters')||'')}
 catch(error){return json({error:String((error as Error).message),shop_url:'https://sereine-bc0ac.web.app/shop'},400)}
 try{
  const readProducts=async()=>{
   const rows=[]
   for(let from=0;from<10000;from+=500){
    const {data,error}=await db.from('products').select(columns).eq('active',true).in('catalog_source',['moods-2026','sereine-admin']).order('id').range(from,from+499).abortSignal(AbortSignal.timeout(8000))
    if(error)throw error;rows.push(...data);if(data.length<500)return rows
   }
   throw Error('Catalog exceeds response limit')
  }
  const [rows,promo,stock]=await Promise.all([readProducts(),db.from('store_promotions').select('config').single().abortSignal(AbortSignal.timeout(8000)),db.rpc('catalog_availability').abortSignal(AbortSignal.timeout(8000))])
  if(promo.error||stock.error||!Array.isArray(promo.data?.config?.productIds))throw Error('Catalog pricing or availability unavailable')
  return json(catalogueResult(rows,stock.data||[],promo.data.config,filters))
 }catch{
  return json({error:'Live catalog temporarily unavailable. Do not guess prices or availability. Offer the shop link.',shop_url:'https://sereine-bc0ac.web.app/shop'+(filters.size?'?'+filters.toString():'')},503)
 }
})
