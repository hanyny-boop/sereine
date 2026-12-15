import React,{useState} from 'react'
import {Copy,Truck,ChevronDown,MapPin,Check} from 'lucide-react'
import {useLanguage,localeTag} from './i18n'
import {vnd} from './catalog'
import './shipment.css'
import CarrierTracking from './CarrierTracking'

export const checkpoints={
 picked:['Đã lấy hàng','Parcel collected'],
 arrived:['Đã đến kho trung chuyển','Arrived at sorting centre'],
 departed:['Đã rời kho trung chuyển','Departed sorting centre'],
 local:['Đã đến kho giao hàng','Arrived at delivery depot'],
 courier:['Shipper đang giao hàng','Out for delivery'],
 retry:['Giao chưa thành công, chờ giao lại','Delivery attempt unsuccessful']
}
const labels={
 processing:['Đang đóng gói','Packing'],shipped:['Đang vận chuyển','In transit'],
 delivered:['Giao hàng thành công','Delivered'],on_hold:['Tạm dừng giao hàng','Delivery on hold'],
 unconfirmed:['Chờ xác nhận','Awaiting confirmation']
}
export function shipmentEvents(o){
 return (o.order_history||[]).filter(e=>e.event==='admin_delivery'&&Number.isFinite(Date.parse(e.created_at)))
  .sort((a,b)=>Date.parse(b.created_at)-Date.parse(a.created_at)||b.id-a.id)
}
export default function Shipment({order:o,expanded=false,supabase}){
 const vi=useLanguage()==='vi',lang=vi?0:1
 const [copied,setCopied]=useState(null),[open,setOpen]=useState(expanded)
 const code=o.tracking_number?.trim()
 const demo=code?.startsWith('DEMO-')||o.is_test||o.payment_mode==='sepay_sandbox'
 const canLookup=supabase&&o.is_test&&o.payment_mode==='sepay_sandbox'&&o.status==='paid'&&code&&
  !code.toUpperCase().startsWith('DEMO-')&&['ghtk','ghtk bbs','ahamove'].includes(o.shipping_carrier?.trim().toLowerCase())
 const events=shipmentEvents(o)
 const label=e=>e.stage==='shipped'&&Object.hasOwn(checkpoints,e.checkpoint)?checkpoints[e.checkpoint][lang]:
  Object.hasOwn(labels,e.stage)?labels[e.stage][lang]:vi?'Thông tin vận chuyển đã cập nhật':'Shipment updated'
 const current=events.find(e=>e.stage===o.fulfillment_status)
 const title=label(current===events[0]&&current?current:{stage:o.fulfillment_status||'unconfirmed'})
 const carrier=o.shipping_carrier||(o.shipping_region==='hcm'&&o.shipping_fee===0?'SEREINE':vi?'Chờ chọn đơn vị vận chuyển':'Carrier pending')
 const stamp=(date,opts)=>new Date(date).toLocaleString(localeTag(),{timeZone:'Asia/Ho_Chi_Minh',...opts})
 async function copy(){
  try{await navigator.clipboard.writeText(code);setCopied(code)}
  catch{setCopied(false)}
 }
 return <details className="shipment" open={expanded||undefined} onToggle={event=>setOpen(event.currentTarget.open)}>
  <summary><Truck size={21}/><span><strong>{title}</strong><small>{carrier}{demo?(vi?' · Mô phỏng':' · Simulation'):''}</small></span>
   <span>{vi?'Theo dõi vận chuyển':'Track shipment'} <ChevronDown size={16}/></span></summary>
  <div className="shipment-body">
   <div className="shipment-code"><span>{vi?'Mã vận đơn':'Tracking number'}</span>
    {code?<><strong>{code}</strong><button type="button" onClick={copy}><Copy size={14}/><span aria-live="polite">{copied===code?(vi?'Đã sao chép':'Copied'):vi?'Sao chép':'Copy'}</span></button>{copied===false&&<small role="status">{vi?'Vui lòng chọn mã để sao chép thủ công.':'Select the code to copy it manually.'}</small>}</>:<strong>{vi?'Chưa cấp mã':'Not assigned'}</strong>}
   </div>
   {open&&canLookup&&<CarrierTracking key={o.id+code} client={supabase} orderId={o.id}/>}
   {o.delivery_estimate&&o.fulfillment_status!=='delivered'&&<p>{vi?'Dự kiến giao':'Estimated delivery'} · {o.delivery_estimate}</p>}
   {o.shipping_fee!=null&&<p>{vi?'Phí vận chuyển':'Delivery fee'} · {o.shipping_fee===0?(vi?'Miễn phí':'Free'):vnd(o.shipping_fee)}</p>}
   <h3>{vi?'Hành trình kiện hàng':'Parcel journey'} <small>GMT+7</small></h3>
   {events.length?<ol>{events.map((e,i)=><li key={e.id}>
    <time dateTime={e.created_at}>{stamp(e.created_at,{day:'2-digit',month:'2-digit',year:'2-digit'})}<b>{stamp(e.created_at,{hour:'2-digit',minute:'2-digit',hour12:false})}</b></time>
    <i>{i===0&&e.stage==='delivered'&&<Check size={12}/>}</i>
    <div><strong>{label(e)}</strong>{e.location&&<small><MapPin size={13}/>{e.location}</small>}</div>
   </li>)}</ol>:<p>{vi?'Chưa có cập nhật hành trình. Các mốc vận chuyển sẽ hiện tại đây.':'No tracking events yet. Shipment updates will appear here.'}</p>}
   <small>{demo?(vi?'Hành trình mô phỏng do SEREINE cập nhật. Không có giao hàng thực tế.':'Simulated updates from SEREINE. No physical shipment.'):(vi?'Trạng thái do SEREINE cập nhật.':'Delivery updates are provided by SEREINE.')}</small>
  </div>
 </details>
}
