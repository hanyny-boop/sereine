import {actor,dbClient,responses,orderItems} from '../_shared/commerce.ts'

import {ghnClient,stagingFee} from '../_shared/ghn.ts'
const positive=(x:unknown)=>Number.isSafeInteger(x)&&Number(x)>0
Deno.serve(async req=>{
 const {json,preflight}=responses(req)
 if(preflight)return preflight
 if(req.method!=='POST')return json({error:'POST_ONLY'},405)
 try{
  const db=dbClient(),user=await actor(db,req)
  if(!user)return json({error:'SIGN_IN_REQUIRED'},401)
  const p=await req.json()
  const call=ghnClient()
  if(p.action==='provinces'||p.action==='wards'){
   const wards=p.action==='wards'
   if(wards&&!positive(p.province))return json({error:'INVALID_AREA'},400)
   const rows=[]
   for(let offset=0;offset<1000;offset+=200){
    const list=await call('v3/master-data/'+(wards?'ward/all-by-province-id?province_id='+p.province+'&':'province/all?')+'offset='+offset+'&limit=200')
    if(!Array.isArray(list))throw Error('Invalid list')
    for(const r of list)if(positive(r._id)&&r.name)rows.push({id:r._id,name:r.name})
    if(list.length<200)break
   }
   return json({rows})
  }
  if(p.action!=='fee'||!positive(p.ward)||typeof p.address!=='string'||p.address.trim().length<12||p.address.length>300)return json({error:'INVALID_ADDRESS'},400)
  let lines
  try{lines=orderItems(p.items)}catch{return json({error:'INVALID_ITEMS'},400)}
  return json({fee:await stagingFee(db,lines,p),mode:'staging'})
 }catch(e){
  if(e instanceof Error&&e.message==='PACKING_REQUIRED')return json({error:e.message},422)
  return json({error:'QUOTE_UNAVAILABLE'},502)
 }
})
