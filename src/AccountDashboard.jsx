import Warranty from './Warranty'
import {eligibleCare} from './after-sales'
import {Shield} from 'lucide-react'
import {translate as uiText,useLanguage,localeTag} from './i18n'
import {ArrowUpRight} from 'lucide-react'
import {CustomerCareCases} from './AfterSales'
import OrderTracking from './OrderTracking'
import OrderPaymentActions from './OrderPaymentActions'
import OrderCancellation from './OrderCancellation'
import {orderFilters,matchesOrderFilter,normalizeOrderFilter,isClosedOrder} from './order-display'
import React,{useEffect,useState} from 'react'
import {hasPaymentSnapshot,syncPaidOrderCart} from './payment-cart'
import {Link,useSearchParams} from 'react-router-dom'
import {ArrowRight,Check,ChevronDown,Heart,LayoutDashboard,LogOut,MapPin,Package,RefreshCw,ShieldCheck,ShoppingBag,UserRound} from 'lucide-react'
import {vnd} from './catalog'
import {SHIPPING_NOTE} from './commerce-utils'
import Shipment from './Shipment'
import {deliveryLabels} from './DeliveryEditor'
import useOrderHistory from './useOrderHistory'

const sections=[['overview','Overview',LayoutDashboard],['orders','My orders',ShoppingBag],['care','Returns & care',RefreshCw],['warranty','Warranty',Shield],['profile','Profile & address',UserRound],['security','Security',ShieldCheck]]
const paymentLabels={paid:'Payment received',pending:'Awaiting payment',cancelled:'Cancelled',failed:'Payment unsuccessful',expired:'Expired'}
const dateLabel=value=>{const date=new Date(value);return Number.isNaN(date.getTime())?'Date unavailable':new Intl.DateTimeFormat(localeTag(),{day:'numeric',month:'short',year:'numeric',timeZone:'Asia/Ho_Chi_Minh'}).format(date)}
const profileFor=user=>({full_name:user.user_metadata?.full_name||'',phone:user.user_metadata?.phone||user.phone||'',address:user.user_metadata?.address||''})

export function AccountOrder({order:o,products,supabase,onChanged,onNotice,highlight=false}){const vi=useLanguage()==='vi'
 const closed=isClosedOrder(o)
 const track=o.shipping_method!=='exam'&&!!(o.tracking_number||o.shipping_carrier||['processing','shipped','delivered','on_hold'].includes(o.fulfillment_status))&&!closed&&o.shipping_method!=='pickup'&&o.order_state!=='payment_review'
 const items=o.order_items||[],first=products.find(p=>p.id===items[0]?.product_id),reference=o.payment_code||String(o.id).slice(0,8)
 const itemCount=items.reduce((sum,item)=>sum+item.quantity,0)
 const delivery=o.shipping_method==='exam'?(vi?'Mô phỏng':'Simulated'):closed?'No delivery scheduled':deliveryLabels[o.fulfillment_status]||'Awaiting confirmation'
 return <article className="ad-order-card" id={`order-${o.id}`}><details className="ad-order" open={highlight&&!track||undefined}><summary>
  <span className="ad-order-thumb">{first?.image?<img src={first.image} alt="" loading="lazy"/>:<Package size={22}/>}</span>
  <span className="ad-order-reference"><strong>{uiText(reference)}</strong><small>{uiText(dateLabel(o.created_at))} · {uiText(itemCount)} {uiText(itemCount===1?'item':'items')}</small><small className="ad-delivery-current">{vi?"Giao hàng: ":"Delivery: "}{uiText(delivery==='Not yet confirmed'?'Awaiting confirmation':delivery)}</small>{o.payment_mode==='sepay_sandbox'&&<span className="ad-test-label">{uiText("Test order")}</span>}</span>
  <span className={`ad-status ad-status-${o.status==='paid'?'paid':o.status==='pending'?'pending':'other'}`}>{uiText(isClosedOrder(o)?(['cancelled'].includes(o.status)||o.order_state==='cancelled'||o.fulfillment_status==='cancelled'?(o.cancellation_reason==='payment_timeout'?'Cancelled · Payment timed out':o.status==='paid'&&o.refund_status==='pending'?'Cancelled · Awaiting refund':o.status==='paid'&&o.refund_status==='refunded'?(o.is_test?'Cancelled · Simulated refund completed':'Cancelled · Refunded'):'Cancelled'):o.status==='failed'?'Payment unsuccessful':'Expired'):o.cancellation_requested?'Cancellation requested':o.order_state==='payment_review'?'Payment under review':o.order_state==='awaiting_details'?'Awaiting confirmation':o.order_state==='ready_for_review'?'Review total':o.payment_method==='cod_sandbox'&&o.status==='pending'?'COD · unpaid':paymentLabels[o.status]||'Status unavailable')}</span>
  <span className="ad-order-total"><strong>{uiText(vnd(o.total))}</strong><span>{uiText(!track&&!closed?'Track order':'View details')} <ChevronDown size={14}/></span></span>
 </summary><div className="ad-order-body">
  {o.payment_mode==='sepay_sandbox'&&<p className="ad-sandbox">{uiText("Sandbox order · Simulated payment. No real payment or delivery is due.")}</p>}

  <ul className="ad-order-items">{items.map((item,index)=>{const product=products.find(p=>p.id===item.product_id);return <li key={`${item.product_id}-${index}`}><span>{product?<Link to={`/product/${product.slug}`}>{product.name} <ArrowUpRight size={13}/></Link>:`Product #${item.product_id}`}<small>{uiText("Quantity ")}{uiText(item.quantity)} · {uiText(vnd(item.unit_price))}{uiText(" each")}</small></span><strong>{uiText(vnd(item.unit_price*item.quantity))}</strong></li>})}</ul>
  <div className="ad-order-delivery"><div><span className="ad-label">{uiText("Delivery details")}</span><strong>{o.customer_name||uiText('Recipient not provided')}</strong><p>{o.customer_phone}</p><p>{o.delivery_address||uiText('Address not provided')}</p></div>{!o.shipping_region&&o.shipping_fee==null&&<p>{uiText(SHIPPING_NOTE)}</p>}</div>
  {eligibleCare(o).includes('warranty')&&<Link className="button dark" to={'/account?section=warranty&order='+o.id}><Shield size={16}/> {uiText("Warranty")}</Link>}
  <OrderTracking order={o} supabase={supabase} onChanged={onChanged} showProgress={o.shipping_method!=='exam'&&(!track||o.status!=='paid')} showPaymentActions={false} showCancellation={false}/><p className="ad-order-id">{uiText("Order ID: ")}{uiText(o.id)}</p>
 </div></details>{track&&<Shipment order={o} expanded={highlight} supabase={supabase}/>}<OrderPaymentActions order={o} supabase={supabase} onChanged={onChanged}/><OrderCancellation order={o} supabase={supabase} onChanged={onChanged} onNotice={onNotice}/></article>
}

export default function AccountDashboard({app,adminLink}){useLanguage();
 const {user,supabase,setNotice,setCart,products=[],wish=[],wishLoading,wishError}=app
 const [params,setParams]=useSearchParams(),section=sections.some(([id])=>id===params.get('section'))?params.get('section'):'overview'
 const [profile,setProfile]=useState(()=>profileFor(user)),[savedProfile,setSavedProfile]=useState(()=>profileFor(user))
 const {orders,loading,error,refreshing,refresh}=useOrderHistory(supabase,user.id)
 useEffect(()=>{
  let live=true
  for(const order of orders){
   if(!setCart||!hasPaymentSnapshot(sessionStorage,order.id))continue
   syncPaidOrderCart({orderId:order.id,payment:{status:order.status,orderState:order.order_state,checkoutSource:order.checkout_source},snapshot:{orderId:order.id,items:order.order_items},storage:localStorage,session:sessionStorage,setCart,isCurrent:()=>live}).catch(()=>{})
  }
  return()=>{live=false}
 },[orders,setCart])
 const [busy,setBusy]=useState(false),[saveError,setSaveError]=useState(''),[saved,setSaved]=useState(false),[signingOut,setSigningOut]=useState(false),[signOutError,setSignOutError]=useState('')
 const filter=normalizeOrderFilter(params.get('status')),[visible,setVisible]=useState(6)
 const setFilter=value=>{setParams({section:'orders',...(value==='all'?{}:{status:value})});setVisible(6)}

 const dirty=Object.keys(profile).some(key=>profile[key]!==savedProfile[key]),name=savedProfile.full_name.trim()||'Your Sereine',initials=savedProfile.full_name.trim().split(/\s+/).filter(Boolean).slice(0,2).map(s=>s[0]).join('').toUpperCase()
 const filterCounts=Object.fromEntries(orderFilters.map(([id])=>[id,orders.filter(o=>matchesOrderFilter(o,id)).length])),filtered=orders.filter(o=>matchesOrderFilter(o,filter)).sort((a,b)=>Number(b.id===params.get('order'))-Number(a.id===params.get('order'))),shown=section==='overview'?orders.slice(0,3):filtered.slice(0,visible)
 const orderCount=loading||(error&&!orders.length)?'—':orders.length,wishCount=wishLoading||wishError?'—':wish.length
 const edit=(key,value)=>{setProfile(p=>({...p,[key]:value}));setSaved(false);setSaveError('')}
 async function save(e){
  e.preventDefault();if(busy||!dirty)return;setBusy(true);setSaveError('');setSaved(false)
  const clean=Object.fromEntries(Object.entries(profile).map(([key,value])=>[key,value.trim()]))
  if(clean.full_name.length<2){setSaveError('Please enter your full name.');setBusy(false);return}
  try{const {error}=await supabase.auth.updateUser({data:clean});if(error)throw error;setProfile(clean);setSavedProfile(clean);setSaved(true);setNotice('Profile saved')}catch{setSaveError('Your profile could not be saved. Please try again.')}finally{setBusy(false)}
 }
 async function signOut(){if(signingOut)return;setSigningOut(true);setSignOutError('');try{const {error}=await supabase.auth.signOut();if(error)throw error;setNotice('Signed out')}catch{setSignOutError('Could not sign out. Please try again.');setSigningOut(false)}}
 const ordersContent=loading?<div className="ad-state" role="status"><RefreshCw size={22}/><p>{uiText("Loading your orders…")}</p></div>:error&&!orders.length?<div className="ad-state" role="alert"><Package size={26}/><p>{uiText(error)}</p><button className="ad-outline" onClick={()=>refresh()}>{uiText("Try again ")}<RefreshCw size={15}/></button></div>:shown.length?<>{shown.map(order=><AccountOrder key={order.id} order={order} highlight={order.id===params.get('order')} products={products} supabase={supabase} onChanged={refresh} onNotice={setNotice}/>)}{section==='orders'&&filtered.length>visible&&<button className="ad-load-more" onClick={()=>setVisible(n=>n+6)}>{uiText("Show more orders ")}<ChevronDown size={16}/></button>}</>:<div className="ad-state"><ShoppingBag size={30} strokeWidth={1.2}/><h3>{uiText(orders.length?'No orders in this view.':'Your next favourite starts here.')}</h3><p>{uiText(orders.length?'Choose another filter to see your orders.':'When you place an order, you can follow it here.')}</p>{!orders.length&&<Link className="ad-primary" to="/shop">{uiText("Explore the collection ")}<ArrowUpRight size={16}/></Link>}</div>
 return <main className="account-dashboard">
  <header className="ad-page-heading"><div><p className="ad-eyebrow">{uiText("YOUR SEREINE")}</p><h1>{uiText("A space of your own.")}</h1><p>{uiText("Your details, saved pieces and orders, all in one place.")}</p></div><Link className="ad-back-shop" to="/shop">{uiText("Continue exploring ")}<ArrowUpRight size={17}/></Link></header>
  <div className="ad-layout"><aside className="ad-sidebar"><div className="ad-identity"><span className="ad-avatar" aria-hidden="true">{initials||<UserRound size={23}/>}</span><div><strong>{uiText(name)}</strong><span>{uiText(user.email||'Account')}</span></div></div>
   <nav aria-label={uiText("Account sections")}>{sections.map(([id,label,Icon])=><Link key={id} to={id==='overview'?'/account':`/account?section=${id}`} aria-current={section===id?'page':undefined}><Icon size={18}/><span>{uiText(label)}</span><ArrowRight className="ad-nav-arrow" size={14}/></Link>)}<Link className="ad-wishlist-link" to="/wishlist"><Heart size={18}/><span>{uiText("Saved pieces")}</span><span className="ad-nav-count">{uiText(wishCount)}</span></Link></nav>
   <div className="ad-sidebar-bottom">{uiText(adminLink)}<button className="ad-signout" onClick={signOut} disabled={signingOut}><LogOut size={17}/>{uiText(signingOut?'Signing out…':'Sign out')}</button>{signOutError&&<p className="ad-error" role="alert">{uiText(signOutError)}</p>}</div>
  </aside><div className="ad-content">
   {section==='overview'&&<><div className="ad-section-heading"><div><p className="ad-eyebrow">{uiText("AT A GLANCE")}</p><h2>{uiText("Welcome back")}{uiText(savedProfile.full_name?`, ${savedProfile.full_name.trim().split(/\s+/)[0]}`:'')}.</h2></div></div><div className="ad-stats"><Link to="/account?section=orders"><ShoppingBag size={19}/><strong>{uiText(orderCount)}</strong><span>{uiText("Orders ")}<ArrowUpRight size={13}/></span></Link><Link to="/account?section=orders&status=confirmation"><Package size={19}/><strong>{uiText(loading||(error&&!orders.length)?'—':filterCounts.confirmation)}</strong><span>{uiText("Awaiting confirmation ")}<ArrowUpRight size={13}/></span></Link><Link to="/wishlist"><Heart size={19}/><strong>{uiText(wishCount)}</strong><span>{uiText("Saved pieces ")}<ArrowUpRight size={13}/></span></Link></div>
    <section className="ad-card" aria-labelledby="ad-recent-title"><div className="ad-card-heading"><h2 id="ad-recent-title">{uiText("Recent orders")}</h2><Link to="/account?section=orders">{uiText("View all ")}<ArrowRight size={15}/></Link></div>{error&&orders.length>0&&<p className="ad-refresh-error" role="status">{uiText(error)}{uiText(" Showing the last received update. ")}<button onClick={refresh}>{uiText("Retry")}</button></p>}{uiText(ordersContent)}</section>
    <section className="ad-address-summary"><MapPin size={22}/><div><h3>{uiText("Your delivery address")}</h3><p>{savedProfile.address||uiText('Add your details once for an easier checkout next time.')}</p></div><Link to="/account?section=profile">{uiText(savedProfile.address?'Edit details':'Add address')} <ArrowUpRight size={15}/></Link></section>
   </>}
   {section==='orders'&&<><div className="ad-section-heading"><div><p className="ad-eyebrow">{uiText("YOUR COLLECTION, ON ITS WAY")}</p><h2>{uiText("My orders.")}</h2><p>{uiText("Track delivery, review your order total or continue payment here.")}</p></div><button className="ad-icon-action" aria-label={uiText("Refresh orders")} disabled={loading||refreshing} onClick={()=>refresh()}><RefreshCw size={18}/></button></div><div className="ad-order-filters" role="group" aria-label={uiText("Filter orders")}>{orderFilters.map(([id,label])=><button key={id} aria-pressed={filter===id} onClick={()=>setFilter(id)}>{uiText(label)}{id!=='all'&&!loading&&filterCounts[id]>0&&<span className="ad-filter-count">{uiText(filterCounts[id])}</span>}</button>)}</div><section className="ad-card ad-orders-list" aria-label={uiText("Order history")}>{error&&orders.length>0&&<p className="ad-refresh-error" role="status">{uiText(error)}{uiText(" Showing the last received update. ")}<button onClick={refresh}>{uiText("Retry")}</button></p>}{uiText(ordersContent)}</section></>}
   {section==='profile'&&<><div className="ad-section-heading"><div><p className="ad-eyebrow">{uiText("THE EVERYDAY DETAILS")}</p><h2>{uiText("Profile & address.")}</h2><p>{uiText("Save your details for a smoother checkout.")}</p></div></div><section className="ad-card ad-profile-card"><form onSubmit={save}>
    <div className="ad-form-heading"><UserRound size={19}/><h3>{uiText("Personal information")}</h3></div><div className="ad-form-grid"><label htmlFor="profile-name">{uiText("Full name")}<input id="profile-name" autoComplete="name" required minLength={2} maxLength={100} value={profile.full_name} onChange={e=>edit('full_name',e.target.value)}/></label><label htmlFor="profile-phone">{uiText("Phone number ")}<span>{uiText("(optional)")}</span><input id="profile-phone" type="tel" autoComplete="tel" maxLength={30} value={profile.phone} onChange={e=>edit('phone',e.target.value)}/></label></div>
    <div className="ad-readonly-email"><span>{uiText("Email address")}</span><strong>{uiText(user.email||'Account')}</strong><small>{uiText("Your verified sign-in identity.")}</small></div>
    <div className="ad-form-heading ad-form-divider"><MapPin size={19}/><h3>{uiText("Default delivery address")}</h3></div><label htmlFor="profile-address">{uiText("Street address, ward, district and city")}<textarea id="profile-address" autoComplete="street-address" maxLength={300} rows={3} value={profile.address} onChange={e=>edit('address',e.target.value)}/></label><p className="ad-field-help">{uiText("You can choose a different delivery address at checkout.")}</p>
    {saveError&&<p className="ad-error" role="alert">{uiText(saveError)}</p>}{saved&&<p className="ad-success" role="status"><Check size={16}/>{uiText(" Your details have been saved.")}</p>}
    <div className="ad-form-actions"><button className="ad-primary" disabled={busy||!dirty}>{uiText(busy?'Saving…':'Save changes')} <Check size={16}/></button><button type="button" className="ad-outline" disabled={busy||!dirty} onClick={()=>{setProfile(savedProfile);setSaveError('');setSaved(false)}}>{uiText("Discard changes")}</button></div>
   </form></section></>}
   {section==='warranty'&&<Warranty key={user.id+':'+params.get('order')} orderId={params.get('order')} {...{orders,products,supabase,loading,error,refresh}} userId={user.id}/>}
   {section==='care'&&<CustomerCareCases supabase={supabase} userId={user.id}/>}
   {section==='security'&&<><div className="ad-section-heading"><div><p className="ad-eyebrow">{uiText("PEACE OF MIND")}</p><h2>{uiText("Account security.")}</h2><p>{uiText("Manage how you access your Sereine account.")}</p></div></div><section className="ad-card ad-security-card"><ShieldCheck size={25} strokeWidth={1.4}/><div><h3>{uiText("Password")}</h3><p>{uiText("Recover access with an email reset link, then choose a new password.")}</p><Link className="ad-outline" to="/forgot-password">{uiText("Reset password ")}<ArrowUpRight size={16}/></Link></div></section><section className="ad-card ad-security-card"><UserRound size={25} strokeWidth={1.4}/><div><h3>{uiText("Signed in with")}</h3><p className="ad-email-wrap">{uiText(user.email||'Account')}</p><Link className="ad-inline-link" to="/privacy">{uiText("How we protect your information ")}<ArrowUpRight size={14}/></Link></div></section></>}
  </div></div>
 </main>
}
