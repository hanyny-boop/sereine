import {translate as uiText,useLanguage,localeTag} from './i18n'
import {useEffect} from 'react'
import {useLocation} from 'react-router-dom'
import {journalGuides,journalAliases} from './journal-guides'
export default function PageMetadata({products}){const language=useLanguage();
  const {pathname}=useLocation()
  useEffect(()=>{
    const product=products.find(p=>pathname===`/product/${p.slug}`)
    const titles={'/':'Emotion-led interiors','/shop':'Shop furniture & lighting','/moods':'Find your mood','/rooms':'Shop the room','/cart':'Your shopping bag','/checkout':'Checkout','/account':'Your account','/login':'Sign in','/register':'Create an account','/forgot-password':'Reset your password','/reset-password':'Choose a new password','/wishlist':'Your saved pieces','/quiz':'Find your mood','/about':'About Sereine','/contact':'Contact & help','/inspiration':'The Sereine journal','/privacy':'Your privacy','/terms':'Shopping information','/delivery-returns':'Delivery & returns','/payment-return':'Your payment','/admin':'Store administration'}
    const slug=pathname.startsWith('/inspiration/')?pathname.split('/').pop():null
    const article=journalGuides[journalAliases[slug]||slug]
    const title=article?.title||product?.name||titles[pathname]||pathname.split('/').filter(Boolean).pop()?.replaceAll('-',' ')||'Sereine'
    document.title=`${uiText(title)} — Sereine`
    const description=document.querySelector('meta[name="description"]')
    if(description)description.content=article?uiText(article.intro):product?`${product.name}. ${uiText(product.description)}`:uiText('Furniture, lighting and thoughtful details for a home that feels like you. Explore Sereine by mood, room or product.')
    let robots=document.querySelector('meta[name="robots"]')
    if(!robots){robots=document.createElement('meta');robots.name='robots';document.head.append(robots)}
    robots.content=['/account','/login','/register','/forgot-password','/reset-password','/checkout','/payment-return','/admin','/cart','/wishlist'].includes(pathname)?'noindex,nofollow':'index,follow'
  },[pathname,products,language])
  return null
}
