import {dbClient,responses} from '../_shared/commerce.ts'
const hash=async(text:string)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text)))).map(x=>x.toString(16).padStart(2,'0')).join('')
Deno.serve(async req=>{
 const {json,preflight}=responses(req);if(preflight)return preflight
 if(req.method!=='POST')return json({error:'Method not allowed'},405)
 try{
  const raw=await req.text();if(raw.length>6000)return json({error:'Please shorten your message.'},400)
  const input=JSON.parse(raw),{id,token,action}=input
  if(!/^[a-f0-9-]{36}$/i.test(id||'')||!/^[a-f0-9]{64}$/i.test(token||''))return json({error:'Invalid message receipt.'},400)
  const tokenHash=await hash(token),db=dbClient()
  if(action==='read'){
   const {data,error}=await db.from('guest_messages').select('id,subject,body,reply,status,created_at,updated_at').eq('id',id).eq('token_hash',tokenHash).maybeSingle()
   if(error)throw error
   return data?json({message:data}):json({error:'Message not found. Use the original private receipt.'},404)
  }
  if(action!=='submit'||input.website)return json({error:'Message could not be saved.'},400)
  const {topic,subject,body}=input
  if(!['product','other'].includes(topic)||typeof subject!=='string'||subject.trim().length<3||subject.length>160||typeof body!=='string'||body.trim().length<10||body.length>3000)return json({error:'Enter a subject (3–160 characters) and message (10–3,000 characters).'},400)
  const ip=req.headers.get('x-forwarded-for')?.split(',')[0]?.trim()||req.headers.get('cf-connecting-ip')
  if(!ip)return json({error:'Please try again shortly.'},503)
  const rateHash=await hash(`${Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')}:${ip}`)
  const {error}=await db.rpc('submit_guest_message',{p_id:id,p_token:tokenHash,p_rate:rateHash,p_topic:topic,p_subject:subject.trim(),p_body:body.trim()})
  if(error){if(error.message.includes('MESSAGE_LIMIT'))return json({error:'You have reached the message limit. Please check your existing reply or try again tomorrow.'},429);if(error.message.includes('MESSAGE_CONFLICT'))return json({error:'This message changed. Start a new message.'},409);throw error}
  return json({saved:true,id})
 }catch{return json({error:'Your message could not be saved. Your text is kept; please try again.'},400)}
})
