import {useEffect,useRef,useState} from 'react'
import {checkoutRequest} from './checkout-api'
export default function useCheckoutPricing({supabase,userId,items,localPricing,delivery={method:'delivery',region:'hcm'},paymentMethod='sepay_sandbox'}){
 const serialized=JSON.stringify(items.map(({product_id,quantity})=>({product_id,quantity})))
 const deliveryKey=JSON.stringify(delivery),requestKey=serialized+deliveryKey+paymentMethod
 const [state,setState]=useState({quote:null,key:'',loading:true,error:''})
 const [accepted,setAccepted]=useState(null),[revision,setRevision]=useState(0)
 const initial=useRef(true)
 const refresh=()=>setRevision(n=>n+1)
 useEffect(()=>{window.addEventListener('focus',refresh);const timer=setInterval(refresh,60000);return()=>{clearInterval(timer);window.removeEventListener('focus',refresh)}},[])
 useEffect(()=>{
  let live=true
  if(!supabase||!userId||!items.length){setState({quote:null,key:requestKey,loading:false,error:'Current prices could not be verified.'});return}
  setState(s=>({...s,loading:true,error:''}))
  checkoutRequest(supabase,{mode:'quote',items:JSON.parse(serialized),delivery:JSON.parse(deliveryKey),paymentMethod}).then(data=>{
   if(!data?.quote?.fingerprint||data.pricingVersion!==3)throw Error('Checkout is being updated. Please try again shortly.')
   if(!live)return
   setState({quote:data.quote,key:requestKey,loading:false,error:''})
   if(initial.current&&data.quote.fingerprint.split('|shipping:')[0]===localPricing.fingerprint)setAccepted(data.quote.fingerprint)
   initial.current=false
  }).catch(error=>{if(live)setState({quote:null,key:requestKey,loading:false,error:error.message})})
  return()=>{live=false}
 },[supabase,userId,requestKey,localPricing.fingerprint,revision])
 const quote=state.key===requestKey?state.quote:null
 return {
  pricing:quote||localPricing,loading:state.loading,error:state.error,
  needsReview:Boolean(quote&&quote.fingerprint!==accepted),
  ready:Boolean(quote&&!state.loading&&!state.error&&quote.fingerprint===accepted),
  accept:()=>quote&&setAccepted(quote.fingerprint),
  changed:quote=>{setState({quote,key:requestKey,loading:false,error:''});initial.current=false},
  refresh
 }
}
