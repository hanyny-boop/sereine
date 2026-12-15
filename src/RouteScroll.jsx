import {translate as uiText,useLanguage,localeTag} from './i18n'
import {useEffect,useLayoutEffect,useRef} from 'react'
import {useLocation,useNavigationType} from 'react-router-dom'
const positions=new Map()
export default function RouteScroll(){useLanguage();
 const route=useLocation(),type=useNavigationType(),previousRoute=useRef(null)
 useEffect(()=>{const previous=history.scrollRestoration;history.scrollRestoration='manual';return()=>{history.scrollRestoration=previous}},[])
 useLayoutEffect(()=>{
  let frame,stopped=false
  const samePage=previousRoute.current?.pathname===route.pathname
  const target=type==='POP'?(positions.get(route.key)||0):samePage&&type==='REPLACE'?scrollY:0
  previousRoute.current=route
  const restore=()=>{if(!stopped)window.scrollTo({top:target,left:0,behavior:'instant'})}
  if(route.hash){frame=requestAnimationFrame(()=>document.getElementById(decodeURIComponent(route.hash.slice(1)))?.scrollIntoView());return()=>cancelAnimationFrame(frame)}
  restore();frame=requestAnimationFrame(restore)
  // Product images and catalog data can finish after the route is mounted.
  const observer=new ResizeObserver(()=>{if(document.documentElement.scrollHeight>=target+innerHeight){restore();observer.disconnect()}})
  if(target>document.documentElement.scrollHeight-innerHeight)observer.observe(document.getElementById('page-content'))
  const stop=()=>{stopped=true;observer.disconnect()}
  window.addEventListener('wheel',stop,{passive:true});window.addEventListener('touchstart',stop,{passive:true});window.addEventListener('keydown',stop)
  const timer=setTimeout(stop,1500)
  return()=>{clearTimeout(timer);cancelAnimationFrame(frame);observer.disconnect();window.removeEventListener('wheel',stop);window.removeEventListener('touchstart',stop);window.removeEventListener('keydown',stop)}
 },[route.key])
 useEffect(()=>{const save=()=>positions.set(route.key,scrollY);window.addEventListener('scroll',save,{passive:true});return()=>window.removeEventListener('scroll',save)},[route.key])
 return null
}
