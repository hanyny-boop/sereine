import {translate as uiText,useLanguage,localeTag} from './i18n'
import {ArrowUpRight} from 'lucide-react'
import React from 'react'
import {Link} from 'react-router-dom'
import {ArrowRight, Heart, ShoppingBag} from 'lucide-react'
import {canBuy, featuredProducts, moods} from './catalog'
import './empty-collection.css'

export function discoveryProducts(products, saved = [], excluded = [], selected = [], limit = 4) {
  const skip = new Set(excluded.map(Number))
  const selectedMoods = new Set(selected.flatMap(p => p.moodTags || [p.mood]))
  const selectedRooms = new Set(selected.flatMap(p => p.rooms || [p.room]))
  const selectedTypes = new Set(selected.map(p => p.product_type))
  const score = p => (saved.includes(p.id) ? 12 : 0)
    + ((p.moodTags || [p.mood]).some(m => selectedMoods.has(m)) ? 4 : 0)
    + ((p.rooms || [p.room]).some(r => selectedRooms.has(r)) ? 3 : 0)
    + (selected.length && !selectedTypes.has(p.product_type) ? 2 : 0)
  const available = featuredProducts(products).filter(p => canBuy(p) && p.image && !skip.has(p.id)).sort((a,b) => score(b)-score(a))
  const picks = []
  for (const p of available) {
    if (picks.length >= limit) break
    if (!picks.some(x => x.id === p.id || x.product_type === p.product_type)) picks.push(p)
  }
  for (const p of available) {
    if (picks.length >= limit) break
    if (!picks.some(x => x.id === p.id)) picks.push(p)
  }
  return picks
}

export function ProductRecommendations({products, wish = [], cart = {}, kind = 'cart', ProductCard, populated = false}) {useLanguage();
  const selectedIds = [...wish, ...Object.keys(cart).map(Number)]
  const selected = products.filter(p => selectedIds.includes(p.id))
  const suggested = discoveryProducts(products, kind === 'cart' && !populated ? wish : [], populated ? selectedIds : [], populated ? selected : [], 6)
  if (!suggested.length) return null
  const titleId = `ec-recommendations-${kind}`
  return <section className={`ec-recommendations ${populated ? 'ec-recommendations-filled' : ''}`} aria-labelledby={titleId}>
    <div className="ec-recommendations-heading"><h2 id={titleId}>{uiText("You may also like.")}</h2><Link to="/shop">{uiText("View all pieces ")}<ArrowUpRight size={17}/></Link></div>
    <div className="ec-product-grid">{suggested.map(p => <ProductCard compact key={p.id} p={p}/>)}</div>
  </section>
}

export default function EmptyCollection({kind = 'cart', products, wish = [], ProductCard}) {useLanguage();
  const isBag = kind === 'cart', Icon = isBag ? ShoppingBag : Heart
  return <div className="empty-collection">
    <section className="ec-story" aria-labelledby="ec-title">
      <div className="ec-copy">
        <div className="ec-state"><Icon size={21} strokeWidth={1.3}/><span>{uiText(isBag ? 'YOUR BAG IS EMPTY' : 'YOUR WISHLIST STARTS HERE')}</span></div>
        <h2 id="ec-title">{isBag ? <>{uiText("A little space.")}<br/>{uiText("So many possibilities.")}</> : <>{uiText("Keep the pieces")}<br/>{uiText("you fall in love with.")}</>}</h2>
        <p>{uiText(isBag ? 'Find the piece that makes your space feel more like you. Start with a mood, or explore our considered collection.' : 'A favourite shape, a softer corner, a future room. Tap the heart on any piece to keep it here for later.')}</p>
        <div className="ec-actions"><Link className="ec-primary" to="/shop">{uiText("Explore the collection ")}<ArrowRight size={18}/></Link><Link className="ec-secondary" to={isBag && wish.length ? '/wishlist' : '/moods'}>{uiText(isBag && wish.length ? 'View your saved pieces' : 'Find your mood')} <ArrowUpRight size={17}/></Link></div>
      </div>
      <Link className="ec-space" to="/mood/Calm" aria-label={uiText("Explore the Calm mood")}>
        <img src={moods.Calm.image} alt={uiText("Soft neutral seating and warm natural light in a Sereine living space")} decoding="async"/>
        <span className="ec-image-caption"><span><small>{uiText("THE CALM EDIT")}</small><strong>{uiText("A softer way to come home.")}</strong></span><ArrowUpRight size={24}/></span>
      </Link>
    </section>
    <nav className="ec-moods" aria-label={uiText("Explore by mood")}><span>{uiText("How would you like your home to feel?")}</span><div>{Object.keys(moods).map(name => <Link key={name} to={`/mood/${name}`}>{uiText(name)}<ArrowUpRight size={13}/></Link>)}</div></nav>
    <ProductRecommendations products={products} wish={wish} kind={kind} ProductCard={ProductCard}/>
  </div>
}
