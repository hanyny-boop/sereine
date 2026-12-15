import {setLanguage} from '../../src/i18n'
import React,{useState} from 'react'
import {createRoot} from 'react-dom/client'
import {BrowserRouter,useLocation,Link} from 'react-router-dom'
import AccountDashboard from '../../src/AccountDashboard'
import {canCancelOrder} from '../../src/order-display'
import {normalizeProduct} from '../../src/catalog'
import rawProducts from '../../public/catalog-preview.json'
import '../../src/tailwind.css'
import '../../src/original.css'
import '../../src/style.css'
import '../../src/readability.css'
import '../../src/auth-theme.css'
import '../../src/white-surfaces.css'
import '../../src/ux-improvements.css'
import '../../src/commerce-completion.css'
import '../../src/button-theme.css'
import '../../src/account-dashboard.css'
import '../../src/mobile-refinements.css'
import '../../src/sereine-contrast.css'
import '../../src/fonts.css'
import '../../src/typography.css'
import '../../src/theme'
import '../../src/dark-theme.css'
if(new URLSearchParams(location.search).get('lang')==='vi'){
 const saved=localStorage.getItem('sereine:language')
 setLanguage('vi')
 if(saved===null)localStorage.removeItem('sereine:language')
 else localStorage.setItem('sereine:language',saved)
}
const products=rawProducts.map(normalizeProduct)
const base={customer_cancellation_locked:false,commerce_version:3,status:'pending',payment_mode:'sepay_sandbox',payment_method:'sepay_sandbox',is_test:true,created_at:new Date().toISOString(),expires_at:new Date(Date.now()+86400000).toISOString(),total:4000000,subtotal_before_discounts:4000000,promotion_savings:0,shipping_fee:0,fulfillment_status:'unconfirmed',revision:1,customer_name:'Sereine Preview',delivery_address:'Sample address for local testing',order_items:[{product_id:products[0].id,quantity:1,unit_price:4000000}],order_history:[],order_requests:[]}
const orders=[['review','ready_for_review'],['pay','awaiting_payment'],['waiting','awaiting_details'],['confirmed','confirmed'],['shipped','confirmed'],['delivered','confirmed'],['cancelled','cancelled'],['expired','expired']].map(([id,state])=>({...base,id,payment_code:'PREVIEW-'+id.toUpperCase(),order_state:state,...(['confirmed','shipped','delivered'].includes(id)?{status:'paid',customer_cancellation_locked:true,fulfillment_status:id==='confirmed'?'processing':id,expires_at:null}:{}),...(['cancelled','expired'].includes(id)?{status:id}:{})}))
const ago=hours=>new Date(Date.now()-hours*3600000).toISOString()
Object.assign(orders.find(o=>o.id==='shipped'),{
 shipping_carrier:'GHN',tracking_number:'DEMO-GHN-150126',delivery_address:'Phường Vườn Lài, TP. Hồ Chí Minh',
 created_at:ago(30),shipping_fee:45000,total:4045000,delivery_estimate:'16/12/2026',
 order_history:[[24,'processing','','SEREINE · TP. Hồ Chí Minh'],[20,'shipped','picked','Vườn Lài, TP. Hồ Chí Minh'],[12,'shipped','arrived','Kho phân loại Tân Bình'],[6,'shipped','departed','Kho phân loại Tân Bình'],[3,'shipped','local','Kho giao hàng Vườn Lài'],[1,'shipped','courier','Phường Vườn Lài']].map(([hours,stage,checkpoint,location],i)=>({id:i+1,event:'admin_delivery',stage,checkpoint,location,created_at:ago(hours)}))
})
const quote={before:4000000,savings:0,total:4000000,merchandiseTotal:4000000,shippingFee:0,finalTotal:4000000,readyToPay:true,fingerprint:'fixture-current',lines:[]}
let failRead=true,changed=true,calls=[]
const claims=[]
const client={async rpc(action,args){
 if(action==='request_after_sales')claims.unshift({id:args.p_id,order_id:args.p_order,kind:args.p_kind,reason:args.p_reason,status:'requested',revision:0,updated_at:new Date().toISOString(),after_sales_events:[]})
 else if(action==='withdraw_after_sales')claims.find(c=>c.id===args.p_id).status='withdrawn'
 else return {error:new Error('Unsupported preview action')}
 return {error:null}
},from(table){
 if(table==='care_policies')return {select(){return this},async single(){return {data:{}}}}
 if(table==='after_sales_cases')return {select(){return this},eq(){return this},async order(){return {data:[...claims]}}}
 return {select(){return this},eq(){return this},order(){return this},async abortSignal(){return {data:[...orders],error:null}}}},functions:{async invoke(name,{body}){calls.push(body);if(body.action==='cancel'){
 const i=orders.findIndex(o=>o.id===body.id),o=orders[i];
 if(!o||!canCancelOrder(o))return {error:{context:new Response(JSON.stringify({error:'The store has already confirmed this order. It can no longer be cancelled.'}))}};
 orders[i]={...o,status:o.status==='paid'?'paid':'cancelled',order_state:'cancelled',expires_at:null,revision:o.revision+1,order_history:[...o.order_history,{id:Date.now(),event:'customer_cancelled',created_at:new Date().toISOString()}]};
 return {data:{orderId:o.id,orderState:'cancelled'}}
 }if(body.action==='read'&&failRead){failRead=false;return {error:{context:new Response(JSON.stringify({error:'Test response: please try again.'}))}}}if(body.action==='review')return {data:{quote}};if(body.action==='accept'&&changed){changed=false;return {data:{code:'PRICE_CHANGED',quote:{...quote,shippingFee:100000,finalTotal:4100000,fingerprint:'fixture-updated'}}}}return {data:{orderId:body.id,orderState:'awaiting_payment',paymentMethod:'sepay_sandbox',token:'local-fixture',status:'pending'}}}},auth:{updateUser:async()=>({}),signOut:async()=>({})}}
const user={id:'local-test',email:'preview@example.invalid',user_metadata:{full_name:'Sereine Preview'}}
function Preview(){const route=useLocation();const [notice,setNotice]=useState('');return <><p style={{padding:12,margin:0,background:'#f2eee6',color:'#252525',fontSize:12,textAlign:'center'}}>SEREINE · Bản xem trước · Dữ liệu mô phỏng</p>{route.pathname==='/payment-return'?<main className="section"><h1>Payment resumed</h1><p>Existing order: {new URLSearchParams(route.search).get('order_id')}</p><pre>{JSON.stringify(calls.map(c=>({action:c.action,id:c.id,fingerprint:c.record.fingerprint})),null,2)}</pre><Link to="/tests/order-preview/index.html?section=orders&status=confirmation">Back to sample orders</Link></main>:<><p role="status" style={{textAlign:'center',margin:notice?'16px 0':0}}>{notice}</p><AccountDashboard app={{user,supabase:client,products,wish:[],setNotice}}/></>}</>}
createRoot(document.getElementById('root')).render(<BrowserRouter><Preview/></BrowserRouter>)
