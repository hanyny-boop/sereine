import {translate as uiText,useLanguage,localeTag} from './i18n'
import {ArrowUpRight} from 'lucide-react'
import {BuyNow} from './QuickShopping'
import {Price} from './Promotions'
import React,{createContext,useContext,useEffect,useRef,useState} from 'react'
import {createPortal} from 'react-dom'
import {Link,useLocation} from 'react-router-dom'
import {Heart,Minus,Plus,X} from 'lucide-react'
import {vnd,canBuy,productMeta} from './catalog'
import ProductGallery from './ProductGallery'
import {ProductFacts} from './StoreDetails'
import './product-preview.css'
const PreviewContext=createContext(null)
export const useProductPreview=()=>useContext(PreviewContext)

const placeholder='data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="600" height="600"><rect width="600" height="600" fill="#eeeae3"/><text x="300" y="300" text-anchor="middle" fill="#726c61" font-family="sans-serif" font-size="22">SEREINE</text></svg>')
export function ProductImage({product,...props}){useLanguage();
 const [fallback,setFallback]=useState(0)
 useEffect(()=>setFallback(0),[product.image,product.slug])
 return <img {...props} src={!fallback?product.image:placeholder} alt={uiText(props.alt??product.name)} onError={()=>setFallback(n=>Math.min(2,n+1))} style={{...props.style,...(fallback?{objectFit:'contain'}:{})}}/>
}
export function ProductLink({to,onClick,children,...props}){useLanguage();
 const preview=useProductPreview(),location=useLocation()
 const path=typeof to==='string'?to:to?.pathname
 const slug=path?.startsWith('/product/')?decodeURIComponent(path.slice(9).split(/[?#]/)[0]):null
 return <Link {...props} state={{from:location.pathname+location.search}} to={to} aria-haspopup={slug?'dialog':undefined} onClick={e=>{
  onClick?.(e)
  if(!e.defaultPrevented&&slug&&preview&&e.button===0&&!e.metaKey&&!e.ctrlKey&&!e.shiftKey&&!e.altKey&&(!props.target||props.target==='_self')&&preview.openProduct(slug,e.currentTarget))e.preventDefault()
 }}>{uiText(children)}</Link>
}
export function ProductPreviewProvider({products,add,toggleWish,wish,children}){useLanguage();
 const [slug,setSlug]=useState(null),opener=useRef(null),location=useLocation()
 function openProduct(value,trigger){const p=products.find(p=>p.slug===value||p.id===value);if(!p)return false;opener.current=trigger||document.activeElement;setSlug(p.slug);return true}
 const close=()=>setSlug(null)
 useEffect(()=>{setSlug(null)},[location.pathname,location.search])
 const product=products.find(p=>p.slug===slug)
 return <PreviewContext.Provider value={{openProduct,close,isOpen:Boolean(product)}}>{uiText(children)}{product&&createPortal(<ProductDialog from={location.pathname+location.search} key={product.slug} product={product} add={add} toggleWish={toggleWish} saved={wish.includes(product.id)} close={close} opener={opener}/>,document.body)}</PreviewContext.Provider>
}
function ProductDialog({product:p,add,toggleWish,saved,close,opener,from}){useLanguage();
 const dialog=useRef(null),[qty,setQty]=useState(1),[added,setAdded]=useState(false)
 useEffect(()=>{
  const el=dialog.current,previousOverflow=document.body.style.overflow,previousFocus=opener.current
  el.showModal();document.body.style.overflow='hidden'
  return()=>{el.close();document.body.style.overflow=previousOverflow;if(previousFocus?.isConnected)previousFocus.focus({preventScroll:true})}
 },[])
 return <dialog ref={dialog} className="product-preview-dialog" aria-labelledby="preview-product-title" onCancel={e=>{e.preventDefault();close()}} onClose={close} onKeyDown={e=>{if(e.key!=='Tab')return;const items=[...e.currentTarget.querySelectorAll('button:not([disabled]),a[href],input:not([disabled]),[tabindex="0"]')].filter(el=>el.getClientRects().length);const first=items[0],last=items[items.length-1];if(e.shiftKey&&document.activeElement===first){e.preventDefault();last?.focus()}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first?.focus()}}} onClick={e=>{if(e.target!==e.currentTarget)return;const r=e.currentTarget.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)close()}}>
  <button className="pp-close" type="button" onClick={close} aria-label={uiText("Close product details")} autoFocus><X size={22}/></button>
  <div className="pp-layout"><div className="pp-image"><ProductGallery product={p} compact/></div><div className="pp-info">
   <p className="pp-eyebrow">{uiText(p.typeLabel)} · {uiText(p.mood)}</p><h2 id="preview-product-title">{p.name}</h2><Price product={p} details className="pp-price"/>{p.price_status==='indicative'&&<p className="price-note">{uiText("Indicative price · final specifications and availability on request.")}</p>}<div className="pp-purchase"><div className="pp-quantity" aria-label={uiText("Quantity")}><button type="button" disabled={!canBuy(p)||qty<=1} onClick={()=>setQty(n=>n-1)} aria-label={uiText("Decrease quantity")}><Minus size={16}/></button><output aria-live="polite">{uiText(qty)}</output><button type="button" disabled={!canBuy(p)||qty>=99} onClick={()=>setQty(n=>n+1)} aria-label={uiText("Increase quantity")}><Plus size={16}/></button></div><button className="pp-add" type="button" disabled={!canBuy(p)} onClick={()=>setAdded(add(p.id,qty)===true)}>{uiText(canBuy(p)?'Add to cart':'Unavailable')} <Plus size={18}/></button></div>
   <BuyNow product={p} quantity={qty}/><p className="pp-feedback" role="status">{uiText(added?'Added to your cart.':'')}</p>
   <button className="pp-save" type="button" onClick={()=>toggleWish(p.id)} aria-pressed={saved}><Heart size={18} fill={saved?'currentColor':'none'}/>{uiText(saved?'Saved to wishlist':'Save to wishlist')}</button>
   <p className="pp-description">{uiText(p.description)}</p>
   <dl><div><dt>{uiText("Type / style")}</dt><dd>{uiText(productMeta(p))}</dd></div><div><dt>{uiText("Reference")}</dt><dd>{uiText(p.sku)}</dd></div><div><dt>{uiText("Mood")}</dt><dd><Link to={`/mood/${p.mood}`} onClick={close}>{uiText(p.mood)} ↗</Link></dd></div></dl>
   <details className="pp-facts" open><summary>{uiText("Specifications & care")}</summary><ProductFacts product={p}/></details>
   <Link className="pp-full-page" state={{from}} to={`/product/${p.slug}`} onClick={close}>{uiText("View full product page ")}<ArrowUpRight size={17}/></Link>
  </div></div>
 </dialog>
}
