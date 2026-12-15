import {translate as uiText,useLanguage,localeTag} from './i18n'
import React,{useEffect,useRef,useState} from 'react'
import {Link,useNavigate} from 'react-router-dom'
import {completeGoogleSignIn,readGoogleEnabled,savedAuthDestination} from './social-auth'

export default function SocialSignIn({providerSettings,disabled,onContinue}) {useLanguage();
 const [enabled,setEnabled]=useState(providerSettings?.google===true)
 useEffect(()=>{
  if(providerSettings){setEnabled(providerSettings.google===true);return}
  const controller=new AbortController()
  const timeout=setTimeout(()=>controller.abort(),5000)
  readGoogleEnabled({url:import.meta.env.VITE_SUPABASE_URL,key:import.meta.env.VITE_SUPABASE_ANON_KEY,signal:controller.signal})
   .then(value=>{if(!controller.signal.aborted)setEnabled(value)})
   .catch(()=>{if(!controller.signal.aborted)setEnabled(false)})
   .finally(()=>clearTimeout(timeout))
  return()=>{clearTimeout(timeout);controller.abort()}
 },[providerSettings])
 if(!enabled)return null
 return <div className="auth-social"><button type="button" className="auth-google" disabled={disabled} onClick={onContinue}>{uiText("Continue with Google")}</button><p className="auth-social-divider"><span>{uiText("or continue with email")}</span></p></div>
}

export function SocialAuthCallback({supabase}) {useLanguage();
 const navigate=useNavigate(),[error,setError]=useState(''),task=useRef(null)
 const [callbackUrl]=useState(()=>window.location.href)
 const [destination]=useState(()=>savedAuthDestination(window.sessionStorage))
 useEffect(()=>{
  let active=true
  // Share the operation across development StrictMode effect replays.
  if(!task.current)task.current=completeGoogleSignIn({supabase,callbackUrl,storage:window.sessionStorage})
  task.current.then(next=>{if(active)navigate(next,{replace:true})}).catch(e=>{if(active)setError(e.message)})
  return()=>{active=false}
 },[supabase,callbackUrl,navigate])
 return <main className="auth-page"><section className="auth-callback" aria-labelledby="callback-title"><p className="auth-eyebrow">{uiText("YOUR SEREINE")}</p><h1 id="callback-title">{uiText(error?'Let’s try that again.':'Signing you in…')}</h1><p role={error?'alert':'status'}>{uiText(error||'Confirming your Google sign-in. Please keep this page open.')}</p>{error&&<Link className="button dark" to={`/login?next=${encodeURIComponent(destination)}`}>{uiText("Back to sign in")}</Link>}</section></main>
}
