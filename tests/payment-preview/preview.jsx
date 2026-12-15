import React,{useEffect,useState} from 'react'
import {createRoot} from 'react-dom/client'
import {BrowserRouter} from 'react-router-dom'
import Checkout from '../../src/Checkout'
import OrderReceipt from '../../src/OrderReceipt'
import {setLanguage,useLanguage,translate} from '../../src/i18n'
import {receiptHtml} from '../../src/receipt-document'
import OrderPaymentActions from '../../src/OrderPaymentActions'
import {PaymentPage} from '../../src/CommercePages'
import {PromotionProvider} from '../../src/Promotions'
import {cartPricing} from '../../src/promotion-rules'
import '../../src/original.css'
import '../../src/style.css'
import '../../src/commerce-completion.css'
import '../../src/account-dashboard.css'
import '../../src/mobile-refinements.css'
import '../../src/fonts.css'
import '../../src/typography.css'
import '../../src/dark-theme.css'
const product={id:1,name:'Local test piece',slug:'test',price:1000000,active:true,purchase_enabled:true,price_status:'confirmed',image:'/auth-rooms/living-finished.webp'}
const user={id:'local-payment-preview',email:'preview@example.test',user_metadata:{full_name:'Local test customer'}}
const order={orderId:'preview-order',token:'local-test-token',code:'PREVIEW-ONLY',status:'pending',orderState:'awaiting_payment',paymentMethod:'sepay_sandbox',paymentMode:'sepay_sandbox',total:1000000,expiresAt:new Date(Date.now()+1800000).toISOString(),commerceVersion:3,revision:1,isTest:true}
const payment={...order,checkoutAction:'https://pay-sandbox.sepay.vn/v1/checkout/init',checkoutFields:[['order_amount','1000000'],['merchant','LOCAL-TEST'],['currency','VND'],['operation','PURCHASE'],['order_description','Local preview only'],['order_invoice_number',order.code],['payment_method','BANK_TRANSFER'],...['success','error','cancel'].map(result=>[result+'_url',`https://sereine-bc0ac.web.app/payment-return?order_id=${order.orderId}&token=${order.token}&result=${result}`]),['signature','local-preview-not-valid']]}
const receipt={id:'local-receipt',number:'TEST-SR20261208',email_status:'pending',email_requested_at:null,attempts:0,email_language:'vi',einvoice_status:'not_requested',document:{code:'SR20261208',name:'Khách hàng kiểm thử',issuedAt:'2026-12-08T03:30:00Z',before:28870000,savings:2887000,shipping:0,total:25983000,isTest:true,items:[{name:'Aura Sofa 01',quantity:1,price:22401000},{name:'Nest Table Lamp 01',quantity:2,price:1791000}],payment:{orderId:'PAY-LOCAL-PREVIEW',transactionId:'TXN-LOCAL-PREVIEW',verifiedAt:'2026-12-08T03:30:00Z'}}}
let requests=0,emailRequests=0

const client={functions:{invoke:async(name,options={})=>{
 if(name.startsWith('payment-status'))return {data:{...payment,serverTime:new Date().toISOString()}}
 const body=options.body||{}
 if(name==='order-receipt')return{data:{receipt:{...receipt},emailConfigured:true,invoiceConfigured:false,suggestedEmail:receipt.recipient||user.email}}
 if(name==='receipt-mail'){emailRequests++;receipt.recipient=body.recipient;receipt.email_requested_at=new Date().toISOString();receipt.attempts=1;receipt.email_status='sent';return{data:{configured:true,sent:1}}}
 if(body.mode==='quote'){const pricing=cartPricing([{product,quantity:1}],{enabled:false});return {data:{pricingVersion:3,quote:{...pricing,shippingFee:0,finalTotal:pricing.total,readyToPay:true,directCheckout:true,stockReady:true}}}}
 if(name==='order-actions')return{data:payment}
 if(name==='create-order'){requests++;return{data:payment}}
 return{error:Error('Unsupported local preview call')}
}}}
function Preview(){
 const language=useLanguage();const embedded=new URLSearchParams(location.search).has('embedded');const compact=new URLSearchParams(location.search).has('compact');const [width,setWidth]=useState(390);const [submitted,setSubmitted]=useState(null),[mode,setMode]=useState(embedded?'receipt':'checkout')
 useEffect(()=>{
  // Test-only navigation sink. Never loaded by the storefront or production build.
  const nativeSubmit=HTMLFormElement.prototype.submit
  HTMLFormElement.prototype.submit=function(){setSubmitted({action:this.action,method:this.method,target:this.target,fields:[...new FormData(this)],requests})}
  return()=>{HTMLFormElement.prototype.submit=nativeSubmit}
 },[])
 const app={products:[product],cart:{1:1},excluded:[],supabase:client,user,catalogLoading:false,setCart(){},setNotice(){}}
 return <>{!embedded&&<header style={{padding:16,background:'#202020',color:'white'}}>LOCAL TEST ONLY · No orders, payments or emails are sent.<div style={{display:'flex',flexWrap:'wrap',gap:12}}>{['checkout','existing order','return','receipt','compact receipt','email document','responsive'].map(value=><button key={value} onClick={()=>{setMode(value);setSubmitted(null)}}>{value}</button>)}<button onClick={()=>setLanguage(language==='vi'?'en':'vi')}>VI / EN</button><button onClick={()=>document.documentElement.dataset.theme=document.documentElement.dataset.theme==='dark'?'light':'dark'}>Light / Dark</button></div></header>}{mode==='responsive'?<><div>{[360,390,768,1440].map(w=><button key={w} onClick={()=>setWidth(w)}>{w}px</button>)}</div><iframe title="Responsive receipt" style={{display:'block',margin:'20px auto',border:0,width,height:1800}} src="./index.html?embedded=1&compact=1"/></>:submitted?<main className="section page-start"><h1>POST sent directly to SePay</h1><p role="status">One confirmation → same-tab payment. No intermediate Open SePay button.</p><pre style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{JSON.stringify(submitted,null,2)}</pre><button onClick={()=>setSubmitted(null)}>Back to form</button></main>:mode==='checkout'?<Checkout app={app}/>:mode==='existing order'?<main className="section page-start"><OrderPaymentActions supabase={client} order={{id:order.orderId,commerce_version:3,order_state:'awaiting_payment',status:'pending',payment_method:'sepay_sandbox',revision:1,order_items:[{product_id:1,quantity:1}],expires_at:order.expiresAt}}/></main>:(mode==='receipt'||mode==='compact receipt')?<main style={{maxWidth:850,margin:'24px auto',padding:'0 16px'}}><OrderReceipt supabase={client} orderId={order.orderId} paid standalone={mode==='receipt'&&!compact}/></main>:mode==='email document'?<iframe title="Email document preview" style={{border:0,width:'100%',height:'1800px'}} srcDoc={receiptHtml(receipt,{language,translate})}/>:<PaymentPage app={app}/>}</>
}
if(import.meta.env.DEV)createRoot(document.getElementById('root')).render(<BrowserRouter><PromotionProvider><Preview/></PromotionProvider></BrowserRouter>)
