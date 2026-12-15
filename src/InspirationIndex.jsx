import React, {useEffect, useRef, useState} from 'react'
import {Link} from 'react-router-dom'
import {ArrowRight, ArrowUpRight, ChevronLeft, ChevronRight, Play} from 'lucide-react'
import {translate as uiText,useLanguage} from './i18n'
import {rooms, siteMedia} from './catalog'
import {Newsletter} from './StoreDetails'
import './inspiration-index.css'

const chapters = [
  {title: 'Colour & atmosphere', description: 'Build a palette around the pieces you already love.', image: '/journal/colour.webp', topic: 'colour'},
  {title: 'Materials & everyday life', description: 'Choose textures and finishes that fit the way you live.', image: '/journal/fabric.webp', topic: 'materials'},
  {title: 'Shape & space', description: 'Use scale and proportion to make the whole room work.', image: '/journal/table.webp', topic: 'shape'},
]

const collections = [
  {label: 'Sofas', image: '/journal/room.webp', to: '/shop?type=sofa'},
  {label: 'Dining tables', image: '/auth-rooms/dining-finished.webp', to: '/shop?type=dining-table'},
  {label: 'Chairs', image: '/journal/detail.webp', to: '/shop?type=dining-chair'},
  {label: 'Armchairs', image: '/journal/chair.webp', to: '/shop?type=armchair'},
  {label: 'Lighting', image: '/journal/light.webp', to: '/shop?category=Lighting'},
]

const roomFallbacks = {
  'living-room': '/auth-rooms/living-finished.webp',
  bedroom: '/journal/light.webp',
  'dining-room': '/auth-rooms/dining-finished.webp',
  bathroom: '/auth-rooms/bathroom-finished.webp',
}

function ImageRail({id, title, items, more}) {
  const rail = useRef(null)
  const [edges, setEdges] = useState({start: true, end: false})

  useEffect(() => {
    const track = rail.current
    const measure = () => {
      const start = track.scrollLeft <= 2
      const end = track.scrollWidth - track.clientWidth - track.scrollLeft <= 2
      setEdges(previous => previous.start === start && previous.end === end ? previous : {start, end})
    }
    measure()
    track.addEventListener('scroll', measure, {passive: true})
    const observer = new ResizeObserver(measure)
    observer.observe(track)
    return () => {
      track.removeEventListener('scroll', measure)
      observer.disconnect()
    }
  }, [])

  function move(direction) {
    const track = rail.current
    const step = track.children[1].offsetLeft - track.children[0].offsetLeft
    track.scrollBy({left: direction * step, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth'})
  }

  return <section className="inspiration-rail" aria-labelledby={`${id}-title`}>
    <div className="inspiration-section-head">
      <h2 id={`${id}-title`}>{uiText(title)}</h2>
      <div className="inspiration-rail-controls" hidden={edges.start && edges.end}>
        <button type="button" aria-controls={id} aria-label={uiText('Previous images')} onClick={() => move(-1)} disabled={edges.start}><ChevronLeft aria-hidden="true" size={19}/></button>
        <button type="button" aria-controls={id} aria-label={uiText('Next images')} onClick={() => move(1)} disabled={edges.end}><ChevronRight aria-hidden="true" size={19}/></button>
      </div>
    </div>
    <ul id={id} ref={rail} className="inspiration-rail-track">
      {items.map(({label, image, fallback, to}) => <li key={to}>
        <Link className="inspiration-image-link" to={to}>
          <div className="inspiration-rail-image">
            <img src={image} loading="lazy" alt="" onError={fallback ? event => {
              const imageElement = event.currentTarget
              if (imageElement.getAttribute('src') !== fallback) imageElement.src = fallback
            } : undefined}/>
          </div>
          <span>{uiText(label)} <ArrowUpRight size={16} aria-hidden="true"/></span>
        </Link>
      </li>)}
    </ul>
    <Link className="inspiration-text-link" to={more.to}>{uiText(more.label)}<ArrowRight size={16} aria-hidden="true"/></Link>
  </section>
}

function StudioFeature() {
  const [playing, setPlaying] = useState(false)
  return <section className="inspiration-studio-feature" aria-labelledby="inspiration-studio-title">
    <div className="inspiration-feature-copy">
      <h2 id="inspiration-studio-title">{uiText('Bring an idea home.')}</h2>
      <p>{uiText('Tell us about your room and what you would like to change. We can help you explore pieces, finishes and layouts.')}</p>
      <Link className="inspiration-solid-link" to="/contact">{uiText('Talk to Sereine')}<ArrowRight size={17} aria-hidden="true"/></Link>
    </div>
    <div className="inspiration-film">
      {playing
        ? <video src={siteMedia.heroVideo} poster="/editorial/living-light.webp" controls playsInline autoPlay muted aria-label={uiText('Sereine interior film')}/>
        : <button type="button" onClick={() => setPlaying(true)}>
          <img src="/editorial/living-light.webp" loading="lazy" alt=""/>
          <span><Play size={17} fill="currentColor" aria-hidden="true"/>{uiText('Play the interior film')}</span>
        </button>}
    </div>
  </section>
}

export default function InspirationIndex({supabase, topics, topic, onTopicChange, storyCount, children, sources}) {
  useLanguage()
  const roomItems = rooms.map(room => ({
    label: room.name, image: room.homeImage, fallback: roomFallbacks[room.slug],
    to: `/rooms/${room.slug}`,
  }))
  return <main className="inspiration-index" id="top">
    <header className="inspiration-index-hero">
      <p className="inspiration-kicker">{uiText('THE SEREINE JOURNAL')}</p>
      <h1>{uiText('Inspiration for')} <em>{uiText('the way you live.')}</em></h1>
      <p>{uiText('Practical guides and thoughtful interiors to help you shape a home that feels like you.')}</p>
    </header>

    <nav className="inspiration-chapters" aria-label={uiText('Explore inspiration by theme')}>
      {chapters.map(({title, description, image, topic: chapter}) => <a
        className="inspiration-image-link" href={`/inspiration?topic=${chapter}#reading-list`} key={chapter}
        onClick={event => {
          if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
          event.preventDefault()
          onTopicChange(chapter, '#reading-list')
        }}
      >
        <div className="inspiration-chapter-image"><img src={image} alt=""/></div>
        <div className="inspiration-chapter-copy">
          <h2>{uiText(title)}</h2>
          <p>{uiText(description)}</p>
          <span className="inspiration-text-link">{uiText('Explore the guides')} <ArrowUpRight size={16} aria-hidden="true"/></span>
        </div>
      </a>)}
    </nav>

    <ImageRail id="inspiration-rooms" title="Explore by room" items={roomItems} more={{to:'/rooms',label:'View all rooms'}}/>

    <section className="inspiration-reading jr-reading-list" id="reading-list" aria-labelledby="jr-reading-title">
      <div className="inspiration-section-head">
        <h2 id="jr-reading-title">{uiText('Design guides')}</h2>
        <p role="status">{storyCount} {uiText(storyCount === 1 ? 'story' : 'stories')}</p>
      </div>
      <div className="jr-topics" role="group" aria-label={uiText('Filter stories by topic')}>
        <button type="button" aria-pressed={topic === 'all'} onClick={() => onTopicChange('all')}>{uiText('All stories')}</button>
        {topics.map(([key, label]) => <button type="button" key={key} aria-pressed={topic === key} onClick={() => onTopicChange(key)}>{uiText(label)}</button>)}
      </div>
      <div className="jr-story-grid">{children}</div>
    </section>

    <StudioFeature/>

    <section className="inspiration-newsletter" aria-labelledby="inspiration-news-title">
      <div className="inspiration-feature-copy">
        <h2 id="inspiration-news-title">{uiText('A little inspiration in your inbox.')}</h2>
        <Newsletter supabase={supabase} showHeading={false}/>
      </div>
      <img src="/editorial/collected-room.webp" loading="lazy" alt=""/>
    </section>

    <ImageRail id="inspiration-collections" title="Find pieces for your home" items={collections} more={{to:'/shop',label:'Explore the shop'}}/>
    {sources}
  </main>
}
