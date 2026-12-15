import {translate as uiText,useLanguage,localeTag} from './i18n'
import {MotionWords} from './HomeMotion'
import {Price} from './Promotions'
import {ProductLink,useProductPreview} from './ProductPreview'
import React,{useEffect,useState} from 'react'
import {Link} from 'react-router-dom'
import {Plus} from 'lucide-react'
import {vnd,canBuy} from './catalog'
import './home-concept.css'
export default function HomeConcept({products,add}){useLanguage();
 const {isOpen}=useProductPreview()
 const pieces=products.slice(0,8),[index,setIndex]=useState(0),[paused,setPaused]=useState(()=>window.matchMedia('(prefers-reduced-motion: reduce)').matches)
 useEffect(()=>{if(paused||isOpen||pieces.length<2)return;const timer=setInterval(()=>setIndex(i=>(i+1)%pieces.length),3000);return()=>clearInterval(timer)},[paused,isOpen,pieces.length,index])
 if(!pieces.length)return null
 const current=index%pieces.length,p=pieces[current]
 const move=n=>setIndex(i=>(i+n+pieces.length)%pieces.length)
 return <section className="home-concept" aria-label={uiText("Curated product carousel")} aria-roledescription="carousel">
  <header className="hc-editorial-heading"><Link to="/shop"><p className="hc-eyebrow">{uiText("SEREINE / THE CONSIDERED EDIT")}</p><h2><MotionWords>{uiText("EVERY OBJECT TELLS")}</MotionWords><br/><MotionWords>{uiText("A STORY OF ITS OWN.")}</MotionWords></h2></Link><p>{uiText("Discover pieces with presence. Natural materials, thoughtful details and a feeling that is entirely yours.")}</p></header>
  <div className="hc-gallery">
   <div className="hc-track">{pieces.map((item,i)=>{const offset=(i-current+pieces.length)%pieces.length;const slot=offset===0?'active':offset===1?'next':offset===2?'far':offset===pieces.length-1?'previous':'hidden';return <ProductLink key={item.id} className={`hc-slide hc-slide-${slot}`} to={`/product/${item.slug}`} tabIndex={slot==='hidden'?-1:0} aria-hidden={slot==='hidden'} aria-label={uiText(`View ${item.name}`)}><img decoding="async" loading="lazy" fetchPriority="low" src={item.image} alt={uiText(item.name)}/></ProductLink>})}</div>
   <div className="hc-details"><div className="hc-controls"><span>{uiText(String(current+1).padStart(2,'0'))} / {uiText(String(pieces.length).padStart(2,'0'))}</span><div><button type="button" onClick={()=>move(-1)} aria-label={uiText("Previous product")}>←</button><button type="button" onClick={()=>move(1)} aria-label={uiText("Next product")}>→</button></div></div><ProductLink className="hc-product-copy" to={`/product/${p.slug}`}><h3>{p.name}</h3><p>{uiText(p.description)}</p><Price product={p}/>{p.price_status==='indicative'&&<small className="price-note">{uiText("Indicative price")}</small>}</ProductLink><button className="hc-add" type="button" disabled={!canBuy(p)} onClick={()=>add(p.id)}>{uiText(canBuy(p)?'Add to cart':'Unavailable')} <Plus size={18} aria-hidden="true"/></button><div className="hc-detail-footer"><Link to="/shop">{uiText("Explore the shop ↗")}</Link><button type="button" onClick={()=>setPaused(v=>!v)} aria-label={uiText(paused?'Resume automatic product slideshow':'Pause automatic product slideshow')}>{uiText(paused?'Play':'Pause')}</button></div></div>
  </div>
 </section>
}
