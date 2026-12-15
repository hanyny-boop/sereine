import {translate as uiText,useLanguage,localeTag} from './i18n'
import React, {useId, useRef, useState} from 'react'
import {MoveHorizontal} from 'lucide-react'

const scenes = {
  login: {key:'living', label:'Living room'},
  register: {key:'dining', label:'Dining room'},
  forgot: {key:'bathroom', label:'Bathroom'},
  reset: {key:'bathroom', label:'Bathroom'}
}
export default function AuthRoomCompare({mode}) {useLanguage();
  const scene = scenes[mode] || scenes.login
  const edgeId = useId().replace(/:/g, '')
  const [position, setPosition] = useState(50), [loaded, setLoaded] = useState({}), [failed, setFailed] = useState(false)
  const gesture = useRef(null)
  const ready = loaded.outline && loaded.finished && !failed
  const apply = value => setPosition(Math.max(0, Math.min(100, Math.round(value))))
  const atPointer = e => {
    const rect = e.currentTarget.getBoundingClientRect()
    apply((e.clientX - rect.left) / rect.width * 100)
  }
  function pointerDown(e) {
    if (!ready || !e.isPrimary || e.button !== 0 || gesture.current) return
    gesture.current = {id:e.pointerId, x:e.clientX, y:e.clientY, dragging:e.pointerType !== 'touch'}
    e.currentTarget.setPointerCapture(e.pointerId)
    if (e.pointerType !== 'touch') { e.preventDefault(); e.currentTarget.focus({preventScroll:true}); atPointer(e) }
  }
  function pointerMove(e) {
    const g = gesture.current
    if (!g || g.id !== e.pointerId) return
    const dx = Math.abs(e.clientX-g.x), dy = Math.abs(e.clientY-g.y)
    if (!g.dragging && dx > 6 && dx > dy) g.dragging = true
    if (g.dragging) atPointer(e)
  }
  function pointerUp(e) {
    const g = gesture.current
    if (!g || g.id !== e.pointerId) return
    if (g.dragging || (Math.abs(e.clientX-g.x)<6 && Math.abs(e.clientY-g.y)<6)) atPointer(e)
    gesture.current = null
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId)
  }
  function keyDown(e) {
    if (!ready) return
    const keys = {ArrowLeft:position-2, ArrowRight:position+2, ArrowDown:position-2, ArrowUp:position+2, Home:0, End:100, PageDown:position-10, PageUp:position+10}
    if (!(e.key in keys)) return
    e.preventDefault(); apply(keys[e.key])
  }
  return <section className="auth-room" aria-label={uiText('{0} illustration',[uiText(scene.label)])}>
    <div className="auth-room-compare" role="slider" tabIndex={ready?0:-1}
      aria-label={uiText('{0}: reveal the finished interior',[uiText(scene.label)])} aria-orientation="horizontal"
      aria-valuemin={0} aria-valuemax={100} aria-valuenow={position} aria-valuetext={uiText('{0}% finished, {1}% white outline',[position,100-position])}
      aria-disabled={!ready} aria-describedby="auth-room-hint"
      style={{'--room-reveal':`${position}%`}} data-edge={position===0||position===100} data-ready={ready}
      onKeyDown={keyDown} onPointerDown={pointerDown} onPointerMove={pointerMove} onPointerUp={pointerUp}
      onPointerCancel={()=>{gesture.current=null}} onLostPointerCapture={()=>{gesture.current=null}}>
      <div className="auth-room-layer" aria-hidden="true"><img src={`/auth-rooms/${scene.key}-outline.webp`} alt="" draggable="false" loading="lazy" decoding="async" onLoad={()=>setLoaded(v=>({...v,outline:true}))} onError={()=>setFailed(true)}/></div>
      <div className="auth-room-layer auth-room-finished" aria-hidden="true"><img src={`/auth-rooms/${scene.key}-finished.webp`} alt="" draggable="false" loading="lazy" decoding="async" onLoad={()=>setLoaded(v=>({...v,finished:true}))} onError={()=>setFailed(true)}/></div>
      <svg className="auth-room-curve" viewBox="0 0 92 800" preserveAspectRatio="none" aria-hidden="true" focusable="false">
        <defs>
          <linearGradient id={`${edgeId}-cream`} x1="0" x2="1"><stop offset="0" stopColor="#d9cfbe"/><stop offset=".7" stopColor="#eee7db"/><stop offset="1" stopColor="#f6f1e8"/></linearGradient>
          <filter id={`${edgeId}-shadow`} x="-30%" y="-5%" width="200%" height="110%" colorInterpolationFilters="sRGB"><feDropShadow dx="5" dy="0" stdDeviation="4" floodColor="#675641" floodOpacity=".19"/></filter>
        </defs>
        <path d="M0 0H30C34 72 88 112 79 192C72 260 23 300 37 372C46 430 89 472 80 548C72 620 27 681 22 800H0Z" fill={`url(#${edgeId}-cream)`}/>
        <path d="M0 0H8C12 72 66 112 57 192C50 260 1 300 15 372C24 430 67 472 58 548C50 620 5 681 0 800Z" fill="white" filter={`url(#${edgeId}-shadow)`}/>
      </svg>
      {ready?<><span className="auth-room-divider" aria-hidden="true"/><span className="auth-room-handle" aria-hidden="true"><MoveHorizontal size={21}/></span></>:<span className="auth-room-loading">{uiText(failed?'Room preview is temporarily unavailable.':'Preparing your space…')}</span>}
      <span className="auth-room-caption" aria-hidden="true">{uiText("Your space. Your mood.")}<br/>{uiText("Your Sereine.")}</span>
    </div>
    <div className="auth-room-legend" id="auth-room-hint"><span>{uiText("← White outline")}</span><span>{uiText("Drag to reveal")}</span><span>{uiText("Finished →")}</span></div>
  </section>
}
