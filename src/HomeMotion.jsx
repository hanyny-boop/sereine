import {translate as uiText,useLanguage,localeTag} from './i18n'
import React,{useLayoutEffect,useRef} from 'react'
import {gsap} from 'gsap'
import {ScrollTrigger} from 'gsap/ScrollTrigger'
import './home-motion.css'
gsap.registerPlugin(ScrollTrigger)
// React owns the word spans, so route changes never leave split text behind.
export function MotionWords({children}) {useLanguage();
 const ref=useRef(null),text=String(uiText(children))
 useLayoutEffect(()=>{
  const media=gsap.matchMedia()
  media.add('(prefers-reduced-motion: no-preference)',()=>{
   gsap.fromTo(ref.current.querySelectorAll('.home-motion-word'),{yPercent:105,opacity:0},{yPercent:0,opacity:1,duration:.75,stagger:.045,ease:'power3.out',scrollTrigger:{trigger:ref.current.closest('h2,h3,a')||ref.current,start:'top 90%',end:'bottom 12%',toggleActions:'restart reset restart reset',invalidateOnRefresh:true}})
  },ref)
  return()=>media.revert()
 },[text])
 return <span ref={ref} className="home-motion-text" aria-label={text}>{text.split(' ').map((word,i)=><React.Fragment key={`${text}-${i}`}>{i>0?' ':null}<span className="home-motion-mask" aria-hidden="true"><span className="home-motion-word">{word}</span></span></React.Fragment>)}</span>
}
