import React,{useEffect,useState} from 'react'
import {Link} from 'react-router-dom'
import {useLanguage} from './i18n'
import {vnd} from './catalog'
import {checkoutRequest} from './checkout-api'
import {shippingCarriers} from './shipping-carriers'

export function DeliveryAreas({supabase,fields,onArea,onChange}){
 const vi=useLanguage()==='vi'
 const [areas,setAreas]=useState([]),[wards,setWards]=useState([])
 const [province,selectProvince]=useState(''),[ward,selectWard]=useState('')
 const [failed,fail]=useState(false),[retry,reload]=useState(0)
 useEffect(()=>{
  let live=true
  const savedCity=fields.city,savedWard=fields.ward
  fail(false)
  const body=province?{action:'wards',province:Number(province)}:{action:'provinces'}
  async function load(){
   try{
    const {data,error}=await supabase.functions.invoke('ghn-quote',{body})
    if(!live)return
    if(error||!data?.rows?.length)throw Error()
    data.rows.sort((a,b)=>a.name.localeCompare(b.name,'vi',{numeric:true}))
    if(province){
     setWards(data.rows)
     const saved=data.rows.find(r=>r.name===savedWard)
     if(saved){selectWard(String(saved.id));onArea(savedCity,saved.name,saved.id)}
     else if(savedWard)onArea(savedCity,'',null)
    }else{
     const cities=data.rows.filter(r=>!/(ho chi minh|hồ chí minh|hcm)/i.test(r.name))
     setAreas(cities)
     const saved=cities.find(r=>r.name===savedCity)
     if(saved)selectProvince(String(saved.id))
     else if(savedCity)onArea('','',null)
    }
   }catch{if(live)fail(true)}
  }
  load()
  return()=>{live=false}
 },[province,supabase,retry])
 const options=rows=>rows.map(r=><option key={r.id} value={r.id}>{r.name}</option>)
 const city=areas.find(r=>String(r.id)===province)?.name||''
 if(failed)return <>
  <label>{vi?'Tỉnh / thành phố':'City / province'}<input maxLength={120} value={fields.city} onChange={e=>onChange('city',e.target.value)}/></label>
  <label>{vi?'Phường / xã':'Ward / commune'}<input maxLength={120} value={fields.ward} onChange={e=>onChange('ward',e.target.value)}/></label>
  <div className="checkout-address-wide"><button type="button" className="text-link" onClick={()=>{selectProvince('');selectWard('');setWards([]);reload(n=>n+1)}}>{vi?'Tải lại danh mục GHN':'Retry GHN area list'}</button></div>
 </>
 return <>
 <label>{vi?'Tỉnh / thành phố':'City / province'}
 <select value={province} disabled={!areas.length} onChange={e=>{
  selectProvince(e.target.value);selectWard('');setWards([]);onArea(areas.find(r=>String(r.id)===e.target.value)?.name||'','',null)
 }}><option value="">{!areas.length?(vi?'Đang tải…':'Loading…'):vi?'Chọn tỉnh thành':'Choose a province'}</option>{options(areas)}</select></label>
 <label>{vi?'Phường / xã':'Ward / commune'}
 <select value={ward} disabled={!wards.length} onChange={e=>{
  selectWard(e.target.value);onArea(city,wards.find(r=>String(r.id)===e.target.value)?.name||'',Number(e.target.value)||null)
 }}><option value="">{province&&!wards.length?(vi?'Đang tải…':'Loading…'):vi?'Chọn phường xã':'Choose a ward'}</option>{options(wards)}</select></label>
 </>
}

export default function DeliveryQuote({trial=false,supabase,items,delivery,selected,selectedDemo,onSelect,ready,missing}){
 const vi=useLanguage()==='vi',local=delivery.region==='hcm'
 const [result,setResult]=useState({rates:[],loading:false,error:false,packingRequired:false})
 const request=React.useRef(0)
 useEffect(()=>()=>{request.current++},[])
 async function getRates(demo=false){
  const id=++request.current
  setResult(r=>({...r,loading:true,error:false,packingRequired:false}))
  try{
   const data=await checkoutRequest(supabase,{mode:'shipping_rates',...(trial?{paymentMethod:'sepay_exam'}:{}),delivery:demo?{...delivery,demo:true}:delivery,
    items:items.map(({product_id,quantity})=>({product_id,quantity}))})
   if(id!==request.current)return
   if(!Array.isArray(data?.rates))throw Error()
   setResult(r=>({rates:[...r.rates.filter(item=>!!item.demo!==demo),...data.rates],loading:false,error:!data.rates.length,packingRequired:data.packingRequired}))
   if(selected&&selected!=='store'&&selectedDemo===demo){
    const previous=result.rates.find(r=>r.carrier===selected&&!!r.demo===demo)
    if(!data.rates.some(r=>r.carrier===selected&&r.fee===previous?.fee))onSelect(null,false)
   }
  }catch{if(id===request.current)setResult(r=>({...r,loading:false,error:true,packingRequired:false}))}
 }
 const options=local?[{carrier:'store',fee:0},...result.rates]:result.rates
 return <fieldset className="checkout-carrier-rates">
  <legend>{vi?'Phương án giao hàng':'Delivery options'}</legend>
  {!ready?<p className="field-hint" role="status">{missing}</p>:<>
   <div className="rate-actions">
    <button type="button" className="rate-check" onClick={()=>getRates()} disabled={result.loading}>{vi?'Xem phí giao hàng':'Check delivery fees'}</button>
    <button type="button" className="rate-demo" onClick={()=>getRates(true)} disabled={result.loading}>{vi?'Xem cước demo':'Show demo rates'}</button>
   </div>
   <p className="field-hint" role="status">{result.loading?(vi?'Đang lấy cước…':'Checking rates…'):(vi?'Dùng địa chỉ mẫu. Khi xem phí, địa chỉ và thông số kiện hàng được gửi cho hãng.':'Use a sample address. Checking rates shares the address and parcel details with carriers.')}{!result.loading&&items.some(i=>i.product?.package_estimated)&&(vi?' Số đo kiện là ước tính.':' Parcel measurements are estimated.')}</p>
  </>}
  {options.map(({carrier,fee,demo})=><label className="checkout-carrier-option" key={carrier+(demo?'-demo':'')}>
   <input type="radio" name="shipping-carrier" disabled={result.loading} checked={selected===carrier&&Boolean(selectedDemo)===Boolean(demo)} onChange={()=>onSelect(carrier,Boolean(demo))}/>
   <span>{carrier==='store'?(vi?'SEREINE giao tiêu chuẩn':'SEREINE standard delivery'):shippingCarriers[carrier]}{demo&&<small> · {vi?'Cước demo':'Demo rate'}</small>}</span>
   <strong>{fee===0?(vi?'Miễn phí':'Free'):vnd(fee)}</strong>
  </label>)}
  {(result.error||result.packingRequired)&&<p role="status">
   {result.packingRequired?(vi?'Cửa hàng cần xác nhận kích thước và khối lượng kiện hàng.':'The store needs to confirm parcel measurements.'):(vi?'Chưa có cước từ hãng cho địa chỉ và kiện hàng này.':'Carrier rates are unavailable for this address and parcel.')}
   {' '}<Link to="/contact#contact-form">{vi?'Liên hệ cửa hàng':'Contact the store'}</Link>
  </p>}
 </fieldset>
}
