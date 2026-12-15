import React,{useEffect,useState} from 'react'
import {localeTag,useLanguage} from './i18n'
import {AdminCase} from './AfterSales'
import './admin-approvals.css'

const categories={
 confirm:['Xác nhận đơn','Confirm order'],quote:['Duyệt cước và tồn kho','Delivery & stock'],
 address:['Đổi địa chỉ','Address change'],cancel:['Hủy đơn','Cancellation'],cancel_paid:['Hủy và hoàn tiền','Cancellation & refund'],
 repay:['Chờ hoàn tiền','Awaiting refund'],return:['Trả hàng','Return'],refund:['Hoàn tiền','Refund'],
 exchange:['Đổi hàng','Exchange'],warranty:['Bảo hành','Warranty']
}
export function useApprovals(client,enabled,revision,userId){
 const [state,set]=useState({rows:[],loading:true}),[tick,refresh]=useState(0)
 useEffect(()=>{
  if(!enabled){set({rows:[],loading:true});return}
  let stopped=false,running=false
  async function load(){
   if(running||stopped)return
   running=true
   try{
    const rows=[]
    for(let start=0;;start+=500){
     const {data,error}=await client.rpc('admin_pending_tasks').order('submitted').order('task_id').range(start,start+499)
     if(error)throw error
     rows.push(...data)
     if(data.length<500)break
    }
    if(!stopped)set({rows,loading:false})
   }catch{if(!stopped)set({rows:[],error:true,loading:false})}
   finally{running=false}
  }
  const onFocus=()=>{if(!document.hidden)load()}
  load()
  const timer=setInterval(onFocus,60000)
  window.addEventListener('focus',onFocus)
  return()=>{stopped=true;clearInterval(timer);window.removeEventListener('focus',onFocus)}
 },[client,enabled,revision,tick,userId])
 return {...state,reload:()=>refresh(x=>x+1)}
}
function CaseReview({client,task,reload}){
 const vi=useLanguage()==='vi'
 const [value,set]=useState(null)
 useEffect(()=>{
  let active=true
  client.from('after_sales_cases').select('*,after_sales_events(*),orders(payment_code,total,customer_name,refund_status)').eq('id',task.task_id).single()
   .then(({data,error})=>{if(active)set(error?false:data)})
  return()=>{active=false}
 },[client,task.task_id,task.submitted])
 if(value===false)return <p role="alert">{vi?'Không tải được yêu cầu. Hãy làm mới danh sách.':'Could not load the request. Refresh the list.'}</p>
 return value?<AdminCase key={value.revision} value={value} supabase={client} reload={reload} expanded/>:<p>…</p>
}
export default function AdminApprovals({queue,client,openOrder}){
 const vi=useLanguage()==='vi',t=(a,b)=>vi?a:b
 const [kind,filter]=useState('all'),[query,search]=useState(''),[opened,show]=useState(null)
 const label=k=>categories[k]?.[vi?0:1]||k
 const shown=queue.rows.filter(r=>(kind==='all'||r.kind===kind)&&[r.code,r.customer].join(' ').toLowerCase().includes(query.trim().toLowerCase()))
 return <section className="approval-list">
  <header><h2>{t('Yêu cầu chờ xử lý','Pending requests')}</h2>
   <button type="button" className="button" onClick={queue.reload}>{t('Làm mới','Refresh')}</button>
  </header>
  <div className="approval-tools">
   <input type="search" value={query} onChange={e=>search(e.target.value)} placeholder={t('Mã đơn hoặc tên khách hàng','Order number or customer')} aria-label={t('Tìm yêu cầu','Find a request')}/>
   <select value={kind} aria-label={t('Loại yêu cầu','Request type')} onChange={e=>filter(e.target.value)}>
    <option value="all">{t('Tất cả','All')} ({queue.rows.length})</option>
    {Object.keys(categories).map(k=><option key={k} value={k}>{label(k)} ({queue.rows.filter(x=>x.kind===k).length})</option>)}
   </select>
  </div>
  {queue.error?<p role="alert">{t('Không tải được danh sách. Vui lòng làm mới.','Could not load requests. Please refresh.')}</p>:queue.loading?<p>…</p>:!shown.length?<p>{t('Không có yêu cầu phù hợp.','No matching requests.')}</p>:<small>{t('Yêu cầu cũ nhất hiển thị trước','Oldest requests first')}</small>}
  {shown.map(r=>{
   const care=['refund','return','exchange','warranty'].includes(r.kind)
   return <article key={r.task_id}>
    <div className="approval-row">
     <div><strong>{label(r.kind)}</strong><small>{r.test?t('Mô phỏng','Test'):t('Đơn thật','Live')} · {new Date(r.submitted).toLocaleString(localeTag(),{timeZone:'Asia/Ho_Chi_Minh',dateStyle:'short',timeStyle:'short'})}</small></div>
     <div>{r.customer}<small>{r.code}</small></div>
     <button className="button" type="button" onClick={()=>care?show(opened===r.task_id?null:r.task_id):openOrder(r.code)}>{care?(opened===r.task_id?t('Thu gọn','Close'):t('Xử lý','Review')):t('Mở đơn hàng','Open order')}</button>
    </div>
    {care&&opened===r.task_id&&<CaseReview client={client} task={r} reload={()=>{show(null);queue.reload()}}/>}
   </article>
  })}
 </section>
}
