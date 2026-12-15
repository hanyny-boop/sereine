import React,{useEffect,useState} from 'react'
import {Link,useLocation} from 'react-router-dom'
import {MessageCircle} from 'lucide-react'
import {translate as uiText,useLanguage} from './i18n'
import {CHATLING_WIDGET_ID,CHATLING_SCRIPT,chatlingAllowed,chatlingConfig} from './chatling-config'
import {supabase} from './supabase-client'
import {clearChatlingHistory,createChatSessionTracker} from './chatling-session'
import {watchChatlingViewport} from './chatling-viewport'
import './chatling.css'

// One vendor embed per document. Its SPA observer survives SDK.destroy(), so
// reinserting the script creates duplicate widgets and page listeners.
let loading
function loadChatling(language){
 if(loading)return loading
 window.chtlConfig=chatlingConfig(language)
 loading=new Promise((resolve,reject)=>{
  const script=document.createElement('script')
  script.id='chtl-script';script.async=true;script.dataset.id=CHATLING_WIDGET_ID
  script.type='text/javascript';script.src=CHATLING_SCRIPT
  let poll
  const finish=(error)=>{clearInterval(poll);clearTimeout(timeout);error?reject(error):resolve()}
  const timeout=setTimeout(()=>finish(new Error('Chatling unavailable')),20000)
  script.onerror=()=>finish(new Error('Chatling unavailable'))
  script.onload=()=>{poll=setInterval(()=>{if(document.getElementById('chtl-chat-iframe'))finish()},200)}
  document.body.appendChild(script)
 })
 return loading
}
function setWidgetLanguage(language){
 const next=chatlingConfig(language)
 if(window.chtlConfig?.language===next.language)return
 window.chtlConfig=next
 // Reload only the provider frame. Its normal initialization reads chtlConfig,
 // preserving the page form and the provider's browser conversation history.
 const frame=document.getElementById('chtl-chat-iframe')
 if(frame)frame.src=frame.src
}

// No SEREINE account, cart, order payload, email or auth token is passed.
export default function ChatlingChat({authClient=supabase}){
 const language=useLanguage(),{pathname,search}=useLocation(),allowed=chatlingAllowed(pathname)
 const [failed,setFailed]=useState(false),[authChecked,setAuthChecked]=useState(!authClient),[resetFailed,setResetFailed]=useState(false)
 useEffect(()=>{
  if(!authClient)return
  let reloadTimer
  const sync=createChatSessionTracker({storage:{getItem:key=>localStorage.getItem(key),setItem:(key,value)=>localStorage.setItem(key,value)},clearHistory:()=>clearChatlingHistory(document,location.hostname)})
  const {data}=authClient.auth.onAuthStateChange((event,session)=>{
   if(!['INITIAL_SESSION','SIGNED_IN','SIGNED_OUT'].includes(event))return
   try{
    const changed=sync(event,session)
    if(changed&&document.getElementById('chtl-script')){
     setAuthChecked(false);document.body.classList.add('chatling-hidden')
     // Let the sign-in handler finish its destination navigation before reloading.
     clearTimeout(reloadTimer);reloadTimer=setTimeout(()=>window.location.reload(),0)
     return
    }
    setResetFailed(false);setAuthChecked(true)
   }catch{setResetFailed(true);setAuthChecked(false);document.body.classList.add('chatling-hidden')}
  })
  return()=>{clearTimeout(reloadTimer);data.subscription.unsubscribe()}
 },[authClient])
 useEffect(()=>{
  let disposed=false,stopViewport
  document.body.classList.toggle('chatling-hidden',!allowed||!authChecked)
  if(!allowed||!authChecked){window.Chatling?.minimize();window.Chatling?.hideChatIcon();return}
  setFailed(false)
  loadChatling(language).then(()=>{
   if(disposed)return
   stopViewport=watchChatlingViewport()
   setWidgetLanguage(language)
   document.body.classList.add('chatling-ready');window.Chatling?.showChatIcon()
   if(new URLSearchParams(window.location.search).get('help')==='1')window.Chatling?.open()
  }).catch(()=>{if(!disposed){setFailed(true);document.body.classList.remove('chatling-ready')}})
  return()=>{disposed=true;stopViewport?.();document.body.classList.add('chatling-hidden')}
 },[allowed,language,authChecked])
 useEffect(()=>{if(allowed&&authChecked&&new URLSearchParams(search).get('help')==='1')window.Chatling?.open()},[allowed,authChecked,pathname,search])
 if(!allowed||(!failed&&!resetFailed))return null
 return <Link className="chatling-fallback" to="/contact" title={uiText('Chat is temporarily unavailable. Contact SEREINE.')}><MessageCircle size={22}/><span>{uiText('Contact us')}</span></Link>
}
