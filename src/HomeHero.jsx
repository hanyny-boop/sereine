import {translate as uiText,useLanguage,localeTag} from './i18n'
import React, { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight } from 'lucide-react'
import { siteMedia } from './catalog'
import { MotionWords } from './HomeMotion'
import { createHeroPlayback, selectHeroSource } from './hero-playback'

export default function HomeHero() {useLanguage();
  const video = useRef(null), playback = useRef(null)
  const [state, setState] = useState('loading')
  useEffect(() => {
    if (!video.current) return
    video.current.muted = true
    video.current.defaultMuted = true
    video.current.src = selectHeroSource(video.current, siteMedia)
    playback.current = createHeroPlayback(video.current, { onState: setState })
    return () => { playback.current?.dispose(); playback.current = null }
  }, [])
  const paused = state === 'paused' || state === 'blocked'
  return <section className="hero-home hero-video" aria-label={uiText("Sereine interior inspiration")}>
    <div className="hero-media" aria-hidden="true">
      <video ref={video} className="hero-background-video" autoPlay loop muted playsInline preload="auto" disablePictureInPicture />
    </div>
    <div className="hero-shopping"><h1 className="sr-only">{uiText("Sereine — a home that feels like you.")}</h1><Link className="button hero-shop-link" to="/shop"><MotionWords>{uiText("Explore the collection")}</MotionWords> <ArrowRight size={18} /></Link></div>
    {state !== 'loading' && <button className={`hero-video-control ${paused ? 'is-paused' : ''}`} type="button" aria-label={uiText(paused ? 'Play background video' : 'Pause background video')} onClick={() => playback.current?.toggle()}><span aria-hidden="true">{uiText(paused ? '▶' : 'Ⅱ')}</span> {uiText(paused ? 'Play video' : 'Pause video')}</button>}
  </section>
}
