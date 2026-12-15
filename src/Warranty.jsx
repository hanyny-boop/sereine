import React,{useEffect,useRef,useState} from 'react'
import {Link} from 'react-router-dom'
import {useLanguage,translate as t,localeTag} from './i18n'
import {eligibleCare,closedCase,careError} from './after-sales'
import {useCarePolicies} from './CarePolicy'
import {CaseHistory} from './AfterSales'
import './warranty.css'

export default function Warranty({orders,products,userId,supabase,orderId,loading,error,refresh}){
 const vi=useLanguage()==='vi'
 const {data:policy}=useCarePolicies(supabase)
 const order=orders.find(o=>o.id===orderId)
 const delivered=orders.filter(o=>eligibleCare(o).includes('warranty'))
 const [cases,setCases]=useState(null),[issue,setIssue]=useState(''),[busy,setBusy]=useState(false)
 const [revision,reload]=useState(0),[notice,say]=useState(''),[item,setItem]=useState(''),[reason,setReason]=useState('')
 const retry=useRef(null)
 useEffect(()=>{
  let live=true,seq=0
  async function read(){
   const current=++seq
   try{
    const {data,error}=await supabase.from('after_sales_cases').select('*,after_sales_events(*)').eq('user_id',userId).order('updated_at',{ascending:false})
    if(error)throw error
    if(live&&seq===current){setCases(data||[]);setIssue('')}
   }catch{if(live&&seq===current)setIssue('Your requests could not be refreshed. Please retry.')}
  }
  read()
  const tick=()=>{if(!document.hidden)read()}
  const timer=setInterval(tick,30000)
  window.addEventListener('focus',tick)
  return()=>{live=false;clearInterval(timer);window.removeEventListener('focus',tick)}
 },[userId,supabase,revision])
 const selected=order?.order_items?.find(i=>String(i.product_id)===item)
 const name=id=>products.find(p=>p.id===id)?.name||'#'+id
 const history=(cases||[]).filter(c=>c.kind==='warranty'&&(!orderId||c.order_id===orderId))
 const active=cases?.find(c=>c.order_id===orderId&&!closedCase(c))
 async function send(e){
  e.preventDefault()
  if(!selected||busy||active||!delivered.includes(order)||reason.trim().length<10)return
  const body='#'+item+' · '+name(selected.product_id).slice(0,250)+'\n'+reason.trim()
  if(retry.current?.body!==body)retry.current={id:crypto.randomUUID(),body}
  await change('request_after_sales',{p_id:retry.current.id,p_order:orderId,p_kind:'warranty',p_reason:body})
 }
 async function change(action,args){
  setBusy(true);say('')
  try{
   const {error}=await supabase.rpc(action,args)
   if(error)throw error
   retry.current=null;setItem('');setReason('');setCases(null)
   say(action==='request_after_sales'?(vi?'Đã gửi yêu cầu bảo hành.':'Warranty request received.'):t('Withdrawn'))
  }catch(e){say(t(careError(e)))}finally{reload(v=>v+1);setBusy(false)}
 }
 return <section className="warranty">
 <Link className="text-link" to={orderId?'/account?section=warranty':'/account?section=orders&status=delivered'}>← {t(orderId?'Warranty':'My orders')}</Link>
 <h2>{vi?'Bảo hành sản phẩm':'Product warranty'}</h2>
 {policy?.warranty_days&&<p>{vi?'Thời hạn bảo hành kể từ khi nhận hàng':'Warranty from delivery'} · {policy.warranty_days} {vi?'ngày':'days'}</p>}
 {order&&<Link to={'/account?section=orders&order='+order.id}>{t('Order ')}{order.payment_code||order.id}</Link>}
 {(issue||error)&&<p role="alert">{t(issue||error)} <button onClick={()=>{refresh();reload(v=>v+1)}}>{t('Retry')}</button></p>}
 {notice&&<p role="status">{notice}</p>}
 {(loading||!cases)&&!issue&&!error&&<p role="status">{t('Loading…')}</p>}
 {!orderId&&!loading&&!error&&<><h3>{vi?'Chọn đơn đã giao':'Choose a delivered order'}</h3>
 {delivered.map(o=><Link className="warranty-row" key={o.id} to={'/account?section=warranty&order='+o.id}><strong>{o.payment_code||o.id}</strong><span>{o.order_items?.map(i=>name(i.product_id)).join(', ')}</span>→</Link>)}
 {!delivered.length&&<p>{vi?'Bạn chưa có đơn đã giao.':'No delivered orders yet.'}</p>}</>}
 {orderId&&!loading&&!error&&!delivered.includes(order)&&<p>{vi?'Chỉ nhận yêu cầu cho đơn đã giao của bạn.':'Select one of your delivered orders to request service.'}</p>}
 {active&&active.kind!=='warranty'&&<Link to="/account?section=care">{t('There is already an open request for this order.')} →</Link>}
 {cases&&!issue&&!error&&order&&delivered.includes(order)&&!active&&<form onSubmit={send}>
 <label>{vi?'Sản phẩm cần bảo hành':'Product to service'}<select required value={item} onChange={e=>setItem(e.target.value)}>
 <option value="">{vi?'Chọn sản phẩm':'Select a product'}</option>
 {order.order_items?.map(i=><option key={i.product_id} value={i.product_id}>{name(i.product_id)} × {i.quantity}</option>)}</select></label>
 <label>{vi?'Mô tả sự cố':'Describe the issue'}<textarea required minLength={10} maxLength={2600} rows={4} value={reason} onChange={e=>setReason(e.target.value)} placeholder={vi?'Vị trí, dấu hiệu lỗi và số lượng bị ảnh hưởng (tối thiểu 10 ký tự)':'Describe the fault and affected quantity (minimum 10 characters)'}/></label>
 <p>{order.is_test&&t('This order is a sandbox simulation.')} {vi?'Vui lòng đợi cửa hàng xác nhận trước khi gửi sản phẩm.':'Wait for approval before shipping the product.'}</p>
 <button className="button dark" disabled={busy||!selected||reason.trim().length<10}>{busy?t('Sending…'):vi?'Gửi yêu cầu bảo hành':'Submit warranty request'}</button></form>}
 {cases&&<><h3>{vi?'Tình trạng bảo hành':'Warranty status'}</h3>
 {!history.length&&<p>{vi?'Chưa có yêu cầu bảo hành.':'No warranty requests yet.'}</p>}
 {history.map(c=><article key={c.id}>
 {!orderId&&<Link to={'/account?section=warranty&order='+c.order_id}>{orders.find(o=>o.id===c.order_id)?.payment_code||c.order_id} →</Link>}
 <small>{new Date(c.updated_at).toLocaleString(localeTag())}</small><CaseHistory value={c}/>
 {['requested','reviewing'].includes(c.status)&&<button className="text-link" disabled={busy} onClick={()=>window.confirm(vi?'Rút yêu cầu bảo hành này?':'Withdraw this warranty request?')&&change('withdraw_after_sales',{p_id:c.id,p_revision:c.revision})}>{t('Withdraw request')}</button>}</article>)}</>}
 <Link className="text-link" to="/care-policy#policy-warranty">{vi?'Điều kiện bảo hành':'Warranty terms'} ↗</Link>
 </section>
}
