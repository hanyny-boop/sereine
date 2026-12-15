import {createClient} from 'npm:@supabase/supabase-js@2'
const encoder=new TextEncoder()
const received=()=>new Response(JSON.stringify({success:true}),{headers:{'Content-Type':'application/json'}})
function hex(bytes:ArrayBuffer){return [...new Uint8Array(bytes)].map(b=>b.toString(16).padStart(2,'0')).join('')}
Deno.serve(async req=>{
 if(req.method!=='POST')return new Response('Method not allowed',{status:405})
 const secret=Deno.env.get('SEPAY_WEBHOOK_SECRET');if(!secret)return new Response('Missing configuration',{status:503})
 const raw=await req.text(),stamp=req.headers.get('X-SePay-Timestamp')||'',sig=req.headers.get('X-SePay-Signature')||''
 if(!/^\d+$/.test(stamp)||Math.abs(Date.now()/1000-Number(stamp))>300)return new Response('Expired',{status:401})
 const key=await crypto.subtle.importKey('raw',encoder.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign'])
 const expected='sha256='+hex(await crypto.subtle.sign('HMAC',key,encoder.encode(`${stamp}.${raw}`)))
 const a=encoder.encode(expected),b=encoder.encode(sig);let mismatch=a.length^b.length;for(let i=0;i<a.length;i++)mismatch|=a[i]^(b[i]||0)
 if(mismatch)return new Response('Unauthorized',{status:401})
 let data;try{data=JSON.parse(raw)}catch{return new Response('Invalid JSON',{status:400})}
 const event=data.data||data,code=String(event.code||event.orderCode||''),eventId=String(event.id||event.referenceCode||'')
 const amount=Number(event.transferAmount||event.amount||0)
 if(event.transferType!=='in')return received()
 const expectedAccount=Deno.env.get('SEPAY_ACCOUNT')
 if(expectedAccount&&String(event.accountNumber||'')!==expectedAccount)return received()
 if(!code||!eventId||!Number.isSafeInteger(amount)||amount<=0)return received()
 const db=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
 const {data:order}=await db.from('orders').select('id,total,status,payment_mode').eq('payment_code',code).maybeSingle()
 if(!order||order.payment_mode!=='bank_transfer'||order.total!==amount||order.status==='cancelled')return received()
 const {error:insertError}=await db.from('payment_events').insert({id:eventId,order_id:order.id,payload:data})
 if(insertError&&insertError.code!=='23505')return new Response('Retry',{status:500})
 const {error:updateError}=await db.from('orders').update({status:'paid',paid_at:new Date().toISOString()}).eq('id',order.id).eq('status','pending')
 if(updateError)return new Response('Retry',{status:500})
 return received()
})
