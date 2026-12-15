import {translate as uiText,useLanguage,localeTag} from './i18n'
import {ArrowUpRight} from 'lucide-react'
import React,{useEffect,useLayoutEffect,useRef,useState} from 'react'
import {Link} from 'react-router-dom'
import {gsap} from 'gsap'
import {ScrollTrigger} from 'gsap/ScrollTrigger'
import {rooms} from './catalog'
import {roomPath} from './RoomDesigner'
import {roomAtProgress,roomReadingPosition} from './room-scroll'

const descriptions=[
 'Thoughtful pieces for a warmer, more connected living space.',
 'A softer retreat for restful nights and brighter mornings.',
 'Objects that bring us together, for everyday rituals and shared moments.',
 'Mirrors, lighting and vanities for a refreshing daily ritual.'
]
const TRANSITION_MS=1250

export default function HomeRoomShowcase(){useLanguage();
 const root=useRef(null),current=useRef(0),previous=useRef(0),pending=useRef(null)
 const timer=useRef(null),hoverTimer=useRef(null),lastChange=useRef(0),manualUntil=useRef(0)
 const [active,setActive]=useState(0)
 const reduced=()=>matchMedia('(prefers-reduced-motion: reduce)').matches
 const requestRoom=(index,immediate=false)=>{
  pending.current=index
  clearTimeout(timer.current)
  if(index===current.current)return
  const delay=immediate||reduced()?0:Math.max(0,TRANSITION_MS-(performance.now()-lastChange.current))
  const commit=()=>{
   if(pending.current===null||pending.current===current.current)return
   previous.current=immediate?pending.current:current.current
   current.current=pending.current
   lastChange.current=performance.now()
   setActive(current.current)
  }
  if(delay)timer.current=setTimeout(commit,delay);else commit()
 }
 const preview=index=>{
  clearTimeout(hoverTimer.current)
  hoverTimer.current=setTimeout(()=>requestRoom(index),200)
 }
 const pickRoom=index=>{
  clearTimeout(hoverTimer.current)
  manualUntil.current=performance.now()+1600
  requestRoom(index)
  if(innerWidth<=900||reduced())return
  const el=root.current,header=parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--header-h'))||0
  const start=el.getBoundingClientRect().top+scrollY-header
  const travel=Math.max(0,el.offsetHeight-(innerHeight-header))
  window.scrollTo({top:start+travel*roomReadingPosition(index,rooms.length),behavior:'smooth'})
 }
 useEffect(()=>{
  const media=gsap.matchMedia()
  media.add('(min-width: 901px) and (prefers-reduced-motion: no-preference)',()=>{
   const edge=index=>{clearTimeout(hoverTimer.current);manualUntil.current=0;requestRoom(index,true)}
   ScrollTrigger.create({trigger:root.current,start:()=>`top top+=${parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--header-h'))||0}`,end:'bottom bottom',invalidateOnRefresh:true,
    onEnter:()=>edge(0),onEnterBack:()=>edge(rooms.length-1),
    onLeave:()=>edge(rooms.length-1),onLeaveBack:()=>edge(0),
    onUpdate:self=>{
     if(performance.now()<manualUntil.current)return
     const next=roomAtProgress(self.progress,rooms.length,current.current)
     if(next!==current.current)requestRoom(next)
     else{pending.current=null;clearTimeout(timer.current)}
    }
   })
  })
  return()=>{media.revert();clearTimeout(timer.current);clearTimeout(hoverTimer.current)}
 },[])
 useLayoutEffect(()=>{
  const images=[...root.current.querySelectorAll('.room-showcase-image')]
  const copies=[...root.current.querySelectorAll('.hre-content')]
  const next=images[active],old=images[previous.current]
  gsap.killTweensOf([...images,...copies])
  images.forEach((image,index)=>gsap.set(image,{zIndex:index===active?2:1,opacity:index===previous.current?1:0}))
  copies.forEach((copy,index)=>gsap.set(copy,{opacity:index===previous.current?1:0,y:0}))
  if(reduced()||previous.current===active){
   gsap.set(next,{opacity:1});gsap.set(copies,{opacity:0});gsap.set(copies[active],{opacity:1})
  }else{
   // Keep the previous photo opaque until the new one covers it, avoiding a dark flash.
   gsap.fromTo(next,{opacity:0},{opacity:1,duration:1.15,ease:'power2.inOut',onComplete:()=>gsap.set(old,{opacity:0})})
   gsap.to(copies[previous.current],{opacity:0,y:-6,duration:.4,ease:'power1.out'})
   gsap.fromTo(copies[active],{opacity:0,y:10},{opacity:1,y:0,duration:.9,delay:.25,ease:'power2.out'})
  }
  return()=>gsap.killTweensOf([...images,...copies])
 },[active])
 return <section className="room-showcase home-room-editorial" id="shop-the-room" ref={root} style={{'--room-count':rooms.length}}>
  <div className="room-showcase-grid">
   <Link to={roomPath(rooms[active].name)} className="room-showcase-visual" aria-label={uiText('Explore {0}',[uiText(rooms[active].name)])}>
    <div className="room-showcase-images">{rooms.map((r,i)=><img decoding="async" loading="lazy" fetchPriority="low" className={`room-showcase-image ${i===active?'is-active':''}`} src={r.homeImage||r.image} alt={i===active?uiText('{0} interior',[uiText(r.name)]):''} key={r.name}/>)}</div><div className="room-showcase-shade"/>
   </Link>
   <div className="hre-side"><p className="hre-brand">{uiText("SEREINE / SPACES")}</p>
    <nav className="room-showcase-list" aria-label={uiText("Preview room collections")} onMouseLeave={()=>clearTimeout(hoverTimer.current)}>
     {rooms.map((r,i)=><article className={`room-showcase-card ${i===active?'is-active':''}`} key={r.name} onMouseEnter={()=>preview(i)} onFocus={()=>preview(i)}>
      <Link className="hre-room-choice" to={roomPath(r.name)}><span className="hre-nav-dot"/><span><small>0{uiText(i+1)}</small>{uiText(r.name)}</span></Link>
     </article>)}
    </nav><Link className="hre-all-rooms" to="/rooms">{uiText("Explore all rooms ")}<ArrowUpRight size={15}/></Link><span className="hre-side-note">{uiText("CONSIDERED SPACES.")}<br/>{uiText("MEANINGFUL EVERYDAYS.")}</span>
   </div>
   {rooms.map((r,i)=><Link className={`hre-content ${i===active?'is-active':''}`} key={r.name} to={roomPath(r.name)} aria-hidden={i!==active} tabIndex={i===active?0:-1}>
    <p className="hre-category">{uiText("INTERIOR / COLLECTION 0")}{uiText(i+1)}</p><h2>{uiText(r.name)}</h2>
    <div className="hre-bottom"><p>{uiText(r.copy)}</p><div><p>{uiText(descriptions[i])}</p><span className="hre-explore">{uiText('Explore {0}',[uiText(r.name)])} <ArrowUpRight size={18}/></span></div></div>
   </Link>)}
   <div className="room-showcase-arrows hre-arrows"><button aria-label={uiText("Previous room")} onClick={()=>pickRoom((current.current+rooms.length-1)%rooms.length)}>←</button><button aria-label={uiText("Next room")} onClick={()=>pickRoom((current.current+1)%rooms.length)}>→</button></div><Link className="hre-scroll" to="/shop">{uiText("EXPLORE PRODUCTS ↗")}</Link>
  </div>
 </section>
}
