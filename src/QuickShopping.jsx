import {translate as uiText,useLanguage,localeTag} from './i18n'
import {trapDialogFocus} from './dialog-focus'
import React,{useContext,useEffect,useLayoutEffect,useRef,useState} from 'react'
import {Link,useLocation,useNavigate} from 'react-router-dom'
import {ShoppingBag,X,Plus,Minus,Trash2} from 'lucide-react'
import {canBuy,vnd} from './catalog'
import {ProductImage} from './ProductPreview'
import {usePromotion,Price} from './Promotions'
import {cartPricing} from './promotion-rules'
import {PurchaseOwnerContext} from './useCart'
import {selectedCart,writePurchaseIntent} from './purchase-selection'
export function BuyNow({product,quantity=1}){useLanguage();
 const owner=useContext(PurchaseOwnerContext),navigate=useNavigate(),[error,setError]=useState('')
 return <><button className="button quick-buy" disabled={!owner||!canBuy(product)} onClick={()=>{try{navigate(writePurchaseIntent(sessionStorage,{[product.id]:quantity},'buy_now',owner))}catch{setError('Your browser could not save this checkout. Please enable site storage and retry.')}}}>{uiText("Buy now")}</button>{error&&<p role="alert">{uiText(error)}</p>}</>
}
export default function QuickShopping({app}){useLanguage();
 const {cart,products,setQty,setCart,excluded=[],setExcluded}=app,location=useLocation(),navigate=useNavigate()
 const [open,setOpen]=useState(false),[removed,setRemoved]=useState(null),[error,setError]=useState(''),dialog=useRef(null),trigger=useRef(null)
 const entries=Object.entries(cart),chosen=selectedCart(cart,excluded),{config,now}=usePromotion()
 const pricing=cartPricing(Object.entries(chosen).map(([id,quantity])=>({product:products.find(p=>p.id===Number(id)),quantity})).filter(x=>canBuy(x.product)),config,now)
 const visible=open&&entries.length>0&&location.pathname!=='/admin'
 useLayoutEffect(()=>setOpen(false),[location.pathname,location.search])
 useLayoutEffect(()=>{
  if(!visible)return
  const el=dialog.current,root=document.documentElement,body=document.body,opener=trigger.current
  const overflow=body.style.overflow,gutter=root.style.scrollbarGutter
  // Reserve the existing scrollbar space before locking scroll, in the same paint.
  // This keeps fixed controls and the dialog anchored to the same right edge.
  if(window.innerWidth>root.clientWidth)root.style.scrollbarGutter='stable'
  body.style.overflow='hidden'
  el.showModal()
  return()=>{
   el.close()
   body.style.overflow=overflow
   root.style.scrollbarGutter=gutter
   if(opener?.isConnected)opener.focus({preventScroll:true})
  }
 },[visible])
 useEffect(()=>{if(!entries.length)setOpen(false)},[entries.length])
 if(location.pathname==='/admin')return null
 if(!entries.length)return removed?<div className="quick-bag-undo" role="status">{uiText("Piece removed. ")}<button onClick={()=>{setCart(v=>({...v,[removed.id]:removed.qty}));setRemoved(null)}}>{uiText("Undo")}</button><button aria-label={uiText("Dismiss bag update")} onClick={()=>setRemoved(null)}>×</button></div>:null
 function checkout(){try{navigate(writePurchaseIntent(sessionStorage,Object.fromEntries(pricing.lines.map(l=>[l.productId,l.quantity])),'cart',app.cartOwner));setOpen(false)}catch(e){setError(e.message)}}
 return <><button ref={trigger} className="floating-bag" aria-label={uiText(`Quick bag, ${entries.reduce((s,[,q])=>s+q,0)} pieces`)} aria-haspopup="dialog" onClick={()=>setOpen(true)}><ShoppingBag size={22}/><span>{uiText(entries.reduce((s,[,q])=>s+q,0))}</span></button>{visible&&<dialog ref={dialog} className="quick-bag-panel" onKeyDown={trapDialogFocus} aria-labelledby="quick-bag-title" onCancel={()=>setOpen(false)} onClick={e=>{if(e.target===e.currentTarget){const r=e.currentTarget.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)setOpen(false)}}}><header><div><small>{uiText("YOUR SELECTION")}</small><h2 id="quick-bag-title">{uiText("Your bag.")}</h2></div><button autoFocus aria-label={uiText("Close quick bag")} onClick={()=>setOpen(false)}><X/></button></header><p>{uiText("Select the pieces you want to purchase.")}</p><div className="quick-bag-items">{entries.map(([id,qty])=>{const p=products.find(p=>p.id===Number(id));return <article key={id}><input type="checkbox" aria-label={uiText(`Select ${p?.name||'unavailable product'}`)} disabled={!canBuy(p)} checked={canBuy(p)&&!excluded.includes(Number(id))} onChange={e=>setExcluded(v=>e.target.checked?v.filter(n=>n!==Number(id)):[...v,Number(id)])}/>{p&&<ProductImage product={p}/>}<div><Link to={p?`/product/${p.slug}`:'/shop'}>{uiText(p?.name||'Unavailable product')}</Link>{p&&<Price product={p} compact/>}<div className="quick-bag-quantity"><button aria-label={uiText(`Decrease ${p?.name}`)} disabled={qty<=1} onClick={()=>setQty(id,qty-1)}><Minus size={14}/></button><span>{uiText(qty)}</span><button aria-label={uiText(`Increase ${p?.name}`)} disabled={qty>=99||!canBuy(p)} onClick={()=>setQty(id,qty+1)}><Plus size={14}/></button><button aria-label={uiText(`Remove ${p?.name}`)} onClick={()=>{setRemoved({id,qty});setQty(id,0)}}><Trash2 size={15}/></button></div></div></article>})}</div>{removed&&<button onClick={()=>{setCart(v=>({...v,[removed.id]:Math.min(99,(v[removed.id]||0)+removed.qty)}));setRemoved(null)}}>{uiText("Undo last removal")}</button>}<footer><div><span>{uiText("Selected subtotal")}</span><strong>{uiText(vnd(pricing.total))}</strong></div><small>{uiText("Delivery is calculated at checkout.")}</small>{error&&<p role="alert">{uiText(error)}</p>}<button className="button dark" disabled={!pricing.lines.length} onClick={checkout}>{uiText("Checkout selected (")}{uiText(pricing.lines.length)}) ↗</button><Link to="/cart">{uiText("View full bag")}</Link></footer></dialog>}</>
}
