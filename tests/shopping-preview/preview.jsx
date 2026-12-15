import LanguageSwitch from '../../src/LanguageSwitch'
import ThemeSwitch from '../../src/ThemeSwitch'
import AdminPanel from '../../src/AdminPanel'
import {Newsletter} from '../../src/StoreDetails'
import '../../src/motion-admin.css'
import SupportChat from '../../src/SupportChat'
import AdminChatbox from '../../src/AdminChatbox'
import React,{useState} from 'react'
import {createRoot} from 'react-dom/client'
import {BrowserRouter,Link,useLocation} from 'react-router-dom'
import AuthPanel from '../../src/AuthPanel'
import Checkout from '../../src/Checkout'
import AfterSales,{AdminAfterSales} from '../../src/AfterSales'
import {PromotionProvider} from '../../src/Promotions'
import {cartPricing} from '../../src/promotion-rules'
import '../../src/original.css'
import '../../src/style.css'
import '../../src/auth-theme.css'
import '../../src/commerce-completion.css'
import '../../src/account-dashboard.css'
import '../../src/mobile-refinements.css'
import '../../src/sereine-contrast.css'
import '../../src/fonts.css'
import '../../src/typography.css'
import '../../src/theme'
import '../../src/dark-theme.css'
import '../../src/commerce-upgrade.css'
const products=[{id:1,name:'Local test piece',slug:'test',price:1000000,active:true,purchase_enabled:true,price_status:'confirmed',image:'/auth-rooms/living-finished.webp'}]
const user={id:'local-test',email:'preview@example.test',user_metadata:{full_name:'Local test customer'}}
const mock={auth:{onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}}),getSession:async()=>({data:{session:null}}),resetPasswordForEmail:async()=>({data:{},error:null}),signInWithOAuth:async()=>({error:{message:"Local preview: Google redirect is simulated. No account was connected."}}),signUp:async input=>input.email==='duplicate@example.test'?{error:{code:'email_exists'}}:{data:{user:{identities:[{}]},session:null}},verifyOtp:async({token})=>token==='123456'?{data:{session:{user}}}:{error:{code:'otp_expired'}},resend:async()=>({data:{}}),signOut:async()=>({error:null}),signInWithPassword:async()=>({error:{code:'invalid_credentials'}})},functions:{invoke:async(_,args)=>{const p=args.body;
 if(_==='ghn-quote')return {data:{rows:p.action==='provinces'?[{id:1,name:'Hà Nội'}]:[{id:2,name:'Phường Hoàn Kiếm'}]}}
 const carrier=p.delivery?.demo?(p.delivery.region==='hcm'?'ahamove':'ghtk'):'ghn'
 const fee=carrier==='ghn'?70000:carrier==='ahamove'?65000:45000
 if(p.mode==='shipping_rates')return {data:{rates:[{carrier,fee,demo:!!p.delivery.demo}]}}
 if(p.mode!=='quote')return {data:{error:'Local preview only. No order was sent.'},error:new Error('Local preview only')};const q=cartPricing(p.items.map(i=>({product:products[0],quantity:i.quantity})),{enabled:false});return {data:{pricingVersion:3,quote:{...q,shippingCarrier:p.delivery?.carrier,shippingFee:p.delivery?.carrier?fee:0,finalTotal:q.total+(p.delivery?.carrier?fee:0),readyToPay:true,directCheckout:true,stockReady:true}}}}}}
const sampleOrder={id:'local-order',payment_code:'TEST-CARE-01',status:'paid',order_state:'confirmed',fulfillment_status:'delivered',is_test:true,total:2000000}
const sampleCase={id:'11111111-1111-4111-8111-111111111111',order_id:'local-order',user_id:user.id,kind:'return',status:'refund_processing',reason:'Local demonstration: one piece arrived with a damaged surface.',reply:'The return has been received. Your simulated refund is being processed.',refund_amount:1000000,is_test:true,revision:5,orders:{payment_code:'TEST-CARE-01',total:2000000,customer_name:'Local test customer'},after_sales_events:[{id:1,status:'requested',created_at:'2026-12-07T02:00:00Z',message:'Request received.'},{id:2,status:'reviewing',created_at:'2026-12-07T03:00:00Z',message:'Review in progress.'},{id:3,status:'refund_processing',created_at:'2026-12-07T04:00:00Z',message:'Simulated refund is being processed.'}]}
const careMock={from:()=>{const q={select:()=>q,eq:()=>q,order:async()=>({data:[structuredClone(sampleCase)]})};return q},rpc:async()=>({error:{message:'LOCAL_PREVIEW'}})}
const chatStorage='sereine:preview:chat'
const initialChat=[{id:1,user_id:user.id,author:'customer',body:'Can you confirm how to follow my order?',created_at:new Date(Date.now()-60000).toISOString()},{id:2,user_id:user.id,author:'admin',body:'Open My orders and select View details. Your payment and delivery updates appear separately there.',created_at:new Date(Date.now()-30000).toISOString()}]
function readPreviewChat(){try{return JSON.parse(sessionStorage.getItem(chatStorage))||initialChat}catch{return initialChat}}
const chatMock={from:()=>({select:()=>({single:async()=>({data:{returns:'Local preview: contact the store for review before returning a piece.',warranty:''}})})}),rpc:async(name,p={})=>{
 const messages=readPreviewChat()
 if(name==='get_support_chat')return{data:{messages,hasMore:false,unread:0}}
 if(name==='mark_support_read')return{data:null}
 if(name==='admin_support_inbox')return{data:{threads:[{user_id:user.id,name:'Local test customer',contact:'preview@example.test',preview:messages.at(-1)?.body,last_author:messages.at(-1)?.author,updated_at:messages.at(-1)?.created_at,unread:messages.at(-1)?.author==='customer'?1:0}],hasMore:false}}
 if(name==='send_support_message'){
  if(p.p_body==='simulate failure')return{error:{message:'LOCAL_NETWORK_ERROR'}}
  const existing=messages.find(m=>m.request_id===p.p_request_id);if(existing)return{data:existing}
  const m={id:(messages.at(-1)?.id||0)+1,user_id:user.id,author:p.p_customer_id?'admin':'customer',body:p.p_body,created_at:new Date().toISOString(),request_id:p.p_request_id}
  sessionStorage.setItem(chatStorage,JSON.stringify([...messages,m]));return{data:m}
 }
 return{error:{message:'LOCAL_PREVIEW'}}
}}
const adminMock={from:()=>({select:()=>({eq:()=>({maybeSingle:async()=>({data:{user_id:'preview-admin'}})})})}),functions:{invoke:async(_, {body})=>{
 if(body.action!=='orders')return{data:{data:[]}}
 const filters=body.filters||{}
 if(filters.query==='failure')return{error:{}}
 const rows=filters.query&&filters.query!=='TEST-CARE-01'?[]:[{...sampleOrder,customer_name:'Khách hàng xem trước',customer_email:'preview@example.test',customer_phone:'090 000 0000',created_at:'2026-12-09T00:00:00Z',payment_mode:'sepay_sandbox',commerce_version:3,shipping_fee:0,order_items:[],order_requests:[],order_history:[]}]
 return{data:{data:{rows,total:rows.length,page:body.page,pageSize:100}}}
}}}
const newsletterMock={rpc:async(_,body)=>body.subscriber_email==='failure@example.test'?{error:{message:'Test failure'}}:{data:null}}
function Preview(){const location=useLocation(),[page,setPage]=useState(new URLSearchParams(location.search).get('panel')||'auth');return <><header style={{padding:14,background:'#25251e',color:'#fff',font:'14px Arial'}}>LOCAL TEST PREVIEW · No real accounts, messages, payment or orders. Test OTP: 123456. <div style={{display:'flex',flexWrap:'wrap',gap:16,marginTop:12}}>{['auth','checkout','customer care','admin care','admin orders','newsletter','chat customer','chat admin','chat guest'].map(p=><button key={p} onClick={()=>setPage(p)}>{p}</button>)}<LanguageSwitch/><ThemeSwitch/><Link to="/register">Register</Link><Link to="/login">Login</Link></div></header>{page==='admin orders'?<AdminPanel supabase={adminMock} user={user} products={products}/>:page==='newsletter'?<footer className="footer-main section" style={{background:'#1e1e1e',color:'white'}}><Newsletter supabase={newsletterMock}/></footer>:page.startsWith('chat')?<main className="section page-start"><h1>Local chat preview</h1><p>Messages here are test data stored in this browser only. No message is sent to the live store.</p>{page==='chat admin'?<AdminChatbox supabase={chatMock} user={{id:'preview-admin'}}/>:<SupportChat key={page} supabase={chatMock} user={page==='chat customer'?user:null}/>}</main>:page==='checkout'?<Checkout app={{products,cart:{1:2},excluded:[],supabase:mock,user,catalogLoading:false}}/>:page==='customer care'?<main className="section page-start" style={{maxWidth:900,margin:'auto'}}><h1>My orders</h1><p>TEST-CARE-01 · Delivered · Payment received</p><AfterSales supabase={careMock} order={sampleOrder}/></main>:page==='admin care'?<main className="section page-start admin-commerce"><AdminAfterSales supabase={careMock}/></main>:<AuthPanel supabase={mock} providerSettings={{google:true}}/>}</>}
if(import.meta.env.DEV)createRoot(document.getElementById('root')).render(<BrowserRouter><PromotionProvider><Preview/></PromotionProvider></BrowserRouter>)
