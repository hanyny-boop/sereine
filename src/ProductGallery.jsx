import {translate as uiText,useLanguage,localeTag} from './i18n'
import React,{useEffect,useState} from 'react'
const roleNames={cutout:'Room styling cutout',product:'Product view',alternate:'Alternate view',detail:'Detail',lifestyle:'Room inspiration',styling:'Styled visualisation','finish-reference':'Finish reference','dimension-reference':'Reference drawing'}
export default function ProductGallery({product,compact=false}){useLanguage();
 const [index,setIndex]=useState(0)
 useEffect(()=>setIndex(0),[product.id])
 const images=product.gallery?.length?product.gallery:[{url:product.image,role:'product'}],current=images[index]||images[0]
 return <div className={`product-gallery ${compact?'is-compact':''}`}><figure><img src={current.url} alt={`${product.name} — ${uiText(roleNames[current.role]||'View')} ${index+1}`} decoding="async"/><figcaption>{uiText(roleNames[current.role]||'View')}{uiText(current.role==='lifestyle'?' · Styling reference; exact pieces may vary.':current.role==='styling'?' · AI styling illustration; see product views for the original piece.':current.role==='finish-reference'?' · Alternative finish shown for reference; availability on request.':'')}</figcaption></figure>{images.length>1&&<div className="gallery-thumbnails" aria-label={uiText("Product images")}>{images.map((im,i)=><button key={`${im.url}-${i}`} aria-label={`${uiText(roleNames[im.role]||'View')} ${i+1}`} aria-pressed={i===index} onClick={()=>setIndex(i)}><img src={im.url} alt="" loading="lazy"/></button>)}</div>}</div>
}
