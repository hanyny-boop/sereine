import {translate as uiText,useLanguage,localeTag} from './i18n'
import {MotionWords} from './HomeMotion'
import React,{createContext,useContext,useEffect,useState} from 'react'
import {Link} from 'react-router-dom'
import config from '../supabase/functions/_shared/promotion-config.json'
import {promotionActive,productPrice} from './promotion-rules'
import {vnd} from './catalog'
import './promotions.css'
import {useStoreConfig} from './StoreConfig'

const Context=createContext({config,now:Date.now()})
export function PromotionProvider({children}){useLanguage();
  const {promotion:config}=useStoreConfig()
  const [now,setNow]=useState(Date.now)
  useEffect(()=>{
    let timer
    const tick=()=>{
      const current=Date.now();setNow(current)
      const next=[Date.parse(config.startsAt),Date.parse(config.endsAt)].filter(t=>t>current)
      clearTimeout(timer);timer=setTimeout(tick,Math.min(60000,...next.map(t=>t-current+5)))
    }
    tick();window.addEventListener('focus',tick)
    return()=>{clearTimeout(timer);window.removeEventListener('focus',tick)}
  },[config])
  return <Context.Provider value={{config,now}}>{uiText(children)}</Context.Provider>
}
export const usePromotion=()=>useContext(Context)
export function offerDates(promo=config){
  const format=new Intl.DateTimeFormat(localeTag(),{day:'numeric',month:'short',year:'numeric',timeZone:promo.timeZone})
  return `${format.format(new Date(promo.startsAt))} – ${format.format(new Date(Date.parse(promo.endsAt)-1))} (${uiText("Vietnam time")})`
}
export function Price({product,details=false,compact=false,className=''}){useLanguage();
  const {config,now}=usePromotion(),p=productPrice(product,config,now)
  return <div className={`sr-price ${className}`}><div className="sr-price-values"><strong><span className="sr-only">{uiText(p.onSale?'Offer price: ':'Price: ')}</span>{uiText(vnd(p.price))}</strong>{!compact&&p.onSale&&<del><span className="sr-only">{uiText("Regular price: ")}</span>{uiText(vnd(p.base))}</del>}</div>{!compact&&p.onSale&&<small className="sr-price-saving">{uiText("Save {0}",[vnd(p.saving)])}</small>}{details&&<div className="sr-price-terms">{p.onSale&&<p>{uiText("10% off selected pieces · ")}{uiText(offerDates(config))}{uiText(". One offer per piece; no code needed.")}</p>}<p>{uiText("Free delivery within Ho Chi Minh City. Other destinations: fee confirmed before payment.")}</p></div>}</div>
}
export function SaleBadge({product}){useLanguage();
  const {config,now}=usePromotion()
  return productPrice(product,config,now).onSale?<span className="sr-sale-badge">{uiText("Sale −10%")}</span>:null
}
export function OfferBar(){useLanguage();
  const {config,now}=usePromotion(),{loading}=useStoreConfig()
  if(loading)return <div className="sr-offer-bar" aria-hidden="true">{uiText("SEREINE · Considered living")}</div>
  return promotionActive(config,now)?<div className="sr-offer-bar"><span>{uiText("Save 10% on selected pieces")}</span><Link to="/shop?on_sale=1">{uiText("Explore offers ")}<span aria-hidden="true">↗</span></Link></div>:null
}
export function HomeOffer({products}){useLanguage();
  const {config,now}=usePromotion()
  if(!promotionActive(config,now))return null
  const pieces=config.productIds.map(id=>products.find(p=>p.id===id)).filter(Boolean).slice(0,3)
  return <section className="sr-home-offer section-pad" aria-labelledby="home-offer-title"><div className="sr-home-offer-copy"><p className="eyebrow">{uiText("THE SEREINE OFFER")}</p><h2 id="home-offer-title"><MotionWords>{uiText("Refresh your space")}</MotionWords></h2><p>{uiText("Enjoy 10% off selected furniture and finishing touches.")}</p><p className="sr-offer-dates">{uiText(offerDates(config))}</p><Link className="button dark" to="/shop?on_sale=1">{uiText("Shop the offers ")}<span aria-hidden="true">↗</span></Link></div><div className="sr-offer-pieces">{pieces.map(p=><Link key={p.id} to={`/product/${p.slug}`}><div><img src={p.image} alt={p.name} loading="lazy"/><SaleBadge product={p}/></div><h3>{p.name}</h3><Price product={p}/></Link>)}</div></section>
}
export function OrderTotals({pricing}){useLanguage();
 const fee=pricing.shippingFee,known=Number.isFinite(fee),total=pricing.finalTotal??(known?pricing.total+fee:null)
 return <div className="sr-order-totals"><div><span>{uiText("Subtotal before discounts")}</span><strong>{uiText(vnd(pricing.before))}</strong></div><div className="sr-savings-row"><span>{uiText("Promotion savings")}</span><strong>{uiText(pricing.savings>0?'−':'')}{uiText(vnd(pricing.savings))}</strong></div><div><span>{uiText("Subtotal after discounts")}</span><strong>{uiText(vnd(pricing.merchandiseTotal??pricing.total))}</strong></div><div><span>{uiText("Delivery")}</span><strong>{uiText(known?(fee===0?'Free':vnd(fee)):'To be confirmed')}</strong></div><div className="summary-total"><span>{uiText(known?'Final total':'Total before delivery')}</span><strong>{uiText(vnd(total??pricing.total))}</strong></div>{!known&&<small>{uiText("The final total will be shown for your approval before payment.")}</small>}</div>
}
