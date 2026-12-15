import React,{useEffect,useState} from 'react'
import {localeTag,useLanguage} from './i18n'

const captions={
 pending:['Chờ hãng tiếp nhận hoặc điều phối','Awaiting carrier or dispatch'],
 accepted:['Hãng đã tiếp nhận','Accepted by carrier'],
 in_transit:['Đang vận chuyển','In transit'],
 out_for_delivery:['Đang giao hàng','Out for delivery'],
 delivered:['Đã giao hàng','Delivered'],
 cancelled:['Hãng đã hủy vận đơn','Shipment cancelled by carrier'],
 pickup_failed:['Chưa lấy được hàng','Pickup failed'],
 delivery_failed:['Giao chưa thành công','Delivery failed'],
 delayed:['Vận chuyển chậm hơn dự kiến','Shipment delayed'],
 returning:['Đang hoàn hàng','Returning to sender'],
 returned:['Đã hoàn hàng','Returned to sender'],
 compensation:['Hãng đang xử lý bồi hoàn','Carrier compensation'],
 completed_review:['Chuyến giao đã kết thúc, chờ xác nhận kết quả giao','Trip completed, delivery result pending confirmation'],
 unknown:['Hãng đã cập nhật trạng thái','Status updated by carrier'],
}

export default function CarrierTracking({client,orderId}){
 const vi=useLanguage()==='vi'
 const [latest,setLatest]=useState(null),[failed,setFailed]=useState(false)
 useEffect(()=>{
  let live=true,pending=false
  async function refresh(){
   if(pending||document.visibilityState==='hidden')return
   pending=true
   try{
    const {data,error}=await client.functions.invoke('carrier-tracking',{body:{orderId}})
    if(!live)return
    if(error)throw error
    setLatest(data?.status?data:null);setFailed(false)
   }catch{if(live)setFailed(true)}
   finally{pending=false}
  }
  refresh()
  const timer=window.setInterval(refresh,60000)
  document.addEventListener('visibilitychange',refresh)
  return()=>{live=false;window.clearInterval(timer);document.removeEventListener('visibilitychange',refresh)}
 },[client,orderId])
 if(!latest&&!failed)return null
 return <div role="status">
  {latest&&<p><strong>{vi?'Trạng thái từ hãng (thử nghiệm)':'Carrier status (staging)'}</strong>{' · '}
   {(captions[latest.status]||captions.unknown)[vi?0:1]}{' · '}
   <time dateTime={latest.checkedAt}>{new Date(latest.checkedAt).toLocaleTimeString(localeTag(),{timeZone:'Asia/Ho_Chi_Minh',hour:'2-digit',minute:'2-digit'})}</time>
  </p>}
  {failed&&<small>{vi?'Chưa lấy được cập nhật mới từ hãng.':'A new carrier update is currently unavailable.'}</small>}
 </div>
}
