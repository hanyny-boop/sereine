import {translate as uiText,useLanguage,localeTag} from './i18n'
import {trapDialogFocus} from './dialog-focus'
import AuthRoomCompare from './AuthRoomCompare'
import React,{useEffect,useRef,useState} from 'react'
import {Link,useLocation,useNavigate} from 'react-router-dom'
import {authIdentity,loginIdentity,authError} from './auth-flow'
import SocialSignIn from './SocialSignIn'
import {safeAuthDestination,startGoogleSignIn} from './social-auth'
export default function AuthPanel({supabase,providerSettings}){useLanguage();
 const location=useLocation(),navigate=useNavigate()
 const next=new URLSearchParams(location.search).get('next')||(location.pathname==='/account'?`${location.pathname}${location.search}`:null)
 const destination=safeAuthDestination(next)
 const mode=location.pathname==='/register'?'register':location.pathname==='/forgot-password'?'forgot':location.pathname==='/reset-password'?'reset':'login'
 const [identifier,setIdentifier]=useState(''),[password,setPassword]=useState(''),[confirm,setConfirm]=useState(''),[name,setName]=useState(''),[busy,setBusy]=useState(false),[message,setMessage]=useState(''),[error,setError]=useState(false),[show,setShow]=useState(false),[recovery,setRecovery]=useState(false),[pending,setPending]=useState(null),[code,setCode]=useState(''),[seconds,setSeconds]=useState(0),[success,setSuccess]=useState(false)
 const successDialog=useRef(null),lock=useRef(false)
 useEffect(()=>{setMessage(location.state?.message||'');setError(false);setPassword('');setConfirm('');setShow(false);setPending(null);setSuccess(false)},[mode])
 useEffect(()=>{if(!seconds)return;const t=setTimeout(()=>setSeconds(n=>n-1),1000);return()=>clearTimeout(t)},[seconds])
 useEffect(()=>{if(success)successDialog.current?.showModal()},[success])
 useEffect(()=>{if(!supabase)return;const {data}=supabase.auth.onAuthStateChange(event=>{if(event==='PASSWORD_RECOVERY'){setRecovery(true);navigate('/reset-password',{replace:true})}});if(location.pathname==='/reset-password')supabase.auth.getSession().then(({data})=>setRecovery(Boolean(data.session)));return()=>data.subscription.unsubscribe()},[supabase,navigate,location.pathname])
 const title={login:'Welcome back.',register:'Create your account.',forgot:'Forgot your password?',reset:'Create a new password.'}[mode]
 const intro={login:'Sign in with your email and password.',register:'Verify your email to join Sereine.',forgot:'We’ll help you recover access to your account.',reset:'Choose a new password to keep your account secure.'}[mode]
 async function run(task){if(lock.current)return;lock.current=true;setBusy(true);setError(false);setMessage('');try{if(!supabase)throw Error('Account services are temporarily unavailable. Please try again later.');await task()}catch(e){setError(true);setMessage(authError(e))}finally{lock.current=false;setBusy(false)}}
 async function submit(e){e.preventDefault();await run(async()=>{
  if((mode==='register'||mode==='reset')&&password!==confirm)throw Error('Passwords do not match.')
  const identity=mode==='reset'?{}:mode==='login'?loginIdentity(identifier):authIdentity(identifier);let result
  if(mode==='forgot'){
   result=await supabase.auth.resetPasswordForEmail(identity.email,{redirectTo:`${window.location.origin}/reset-password`});if(result.error)throw result.error;setMessage('If this email is registered, you will receive a password reset link.')
  }else if(mode==='reset'){
   if(!recovery)throw Error('Open your email reset link first.')
   result=await supabase.auth.updateUser({password});if(result.error)throw result.error;await supabase.auth.signOut({scope:'local'});setRecovery(false);navigate('/login',{replace:true,state:{message:'Password updated. Please sign in with your new password.'}})
  }else if(mode==='register'){
   result=await supabase.auth.signUp({...identity,password,options:{data:{full_name:name.trim()},emailRedirectTo:`${window.location.origin}/register`}})
   if(result.error)throw result.error
   if(result.data?.user?.identities?.length===0)throw Error('This email is already registered. Please sign in or reset your password.')
   if(result.data?.session){await supabase.auth.signOut({scope:'local'});throw Error('Email verification is not configured. Please contact the store before continuing.')}
   setPending({...identity,purpose:'signup'});setCode('');setSeconds(60);setMessage('Enter the verification code sent to you. Check your spam folder for email codes.')
  }else{result=await supabase.auth.signInWithPassword({...identity,password});if(result.error)throw result.error;navigate(destination,{replace:true})}
 })}
 async function verify(e){e.preventDefault();await run(async()=>{
  const identity={email:pending.email}
  const result=await supabase.auth.verifyOtp({...identity,token:code.trim(),type:'email'});if(result.error)throw result.error
  if(!result.data?.session)throw Error('The verification could not be completed. Please request a new code.')
  await supabase.auth.signOut({scope:'local'});setPassword('');setConfirm('');setSuccess(true)
 })}
 async function resend(){await run(async()=>{const result=await supabase.auth.resend({email:pending.email,type:'signup'});if(result.error)throw result.error;setSeconds(60);setMessage('A new code has been requested. Use the latest code you receive.')})}
 const passwordField=(id,label,value,setValue)=><label htmlFor={id}>{uiText(label)}<div className="auth-password"><input id={id} aria-label={uiText(label)} name={id} type={show?'text':'password'} autoComplete={mode==='login'?'current-password':'new-password'} minLength={mode==='login'?1:8} required value={value} onChange={e=>setValue(e.target.value)}/>{id==='password'&&<button type="button" aria-label={uiText(show?'Hide password':'Show password')} aria-pressed={show} onClick={()=>setShow(s=>!s)}>{uiText(show?'Hide':'Show')}</button>}</div></label>
 return <main className="auth-page" data-mode={mode}><div className="auth-card"><section className="auth-form-pane" aria-labelledby="auth-title"><div className="auth-form-inner"><p className="auth-eyebrow">{uiText("YOUR SEREINE")}</p><h1 id="auth-title">{uiText(pending?'Check your code.':title)}</h1><p className="auth-intro">{uiText(pending?`Sent to ${pending.email}`:intro)}</p>{!pending&&['login','register'].includes(mode)&&<SocialSignIn providerSettings={providerSettings} disabled={busy||!supabase} onContinue={()=>run(()=>startGoogleSignIn({supabase,origin:window.location.origin,destination,storage:window.sessionStorage}))}/>} {pending?<form onSubmit={verify}><label htmlFor="verification-code">{uiText("Verification code")}<input autoFocus id="verification-code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6,10}" minLength={6} maxLength={10} required value={code} onChange={e=>setCode(e.target.value.replace(/\D/g,''))}/></label><button className="auth-submit" disabled={busy}>{uiText(busy?'Verifying…':'Verify code')}</button><div className="auth-code-actions"><button type="button" disabled={busy||seconds>0} onClick={resend}>{uiText(seconds?`Resend in ${seconds}s`:'Resend code')}</button><button type="button" disabled={busy} onClick={()=>{setPending(null);setCode('');setMessage('')}}>{uiText("Change email")}</button></div></form>:<form onSubmit={submit}>
 {mode==='register'&&<label htmlFor="full-name">{uiText("Full name")}<input id="full-name" autoComplete="name" maxLength={100} required value={name} onChange={e=>setName(e.target.value)}/></label>}
 {mode!=='reset'&&<label htmlFor="identity">{uiText("Email address")}<input id="identity" name="username" autoCapitalize="none" spellCheck={false} type="email" autoComplete={mode==='login'?'username':'email'} required maxLength={254} value={identifier} onChange={e=>setIdentifier(e.target.value)}/></label>}
 {uiText(mode!=='forgot'&&passwordField('password',mode==='reset'?'New password':'Password',password,setPassword))}
 {(mode==='register'||mode==='reset')&&<>{uiText(passwordField('confirm-password','Confirm password',confirm,setConfirm))}<p className="auth-hint">{uiText("Use at least 8 characters.")}</p></>}
 {mode==='login'&&<Link className="auth-forgot" to="/forgot-password">{uiText("Forgot password?")}</Link>}
 <button className="auth-submit" disabled={busy||(mode==='reset'&&!recovery)}>{uiText(busy?'Please wait…':{login:'Sign in',register:'Send verification code',forgot:'Send reset link',reset:'Save new password'}[mode])}</button></form>}
 {message&&<p className={`auth-message ${error?'is-error':''}`} role={error?'alert':'status'}>{uiText(message)}</p>}
 {mode==='reset'&&!recovery&&<p className="auth-message">{uiText("Open the reset link sent to your email. ")}<Link to="/forgot-password">{uiText("Request recovery")}</Link></p>}<p className="auth-switch">{mode==='login'?<>{uiText("New to Sereine? ")}<Link to={`/register${next?`?next=${encodeURIComponent(destination)}`:''}`}>{uiText("Create an account")}</Link></>:<Link to={`/login${next?`?next=${encodeURIComponent(destination)}`:''}`}>{uiText("Back to sign in")}</Link>}</p><p className="auth-note">{uiText("Your space. Your mood. Your Sereine.")}</p></div></section><AuthRoomCompare key={mode} mode={mode}/></div>{success&&<dialog ref={successDialog} className="registration-success" onKeyDown={trapDialogFocus} aria-labelledby="registration-success-title" onCancel={e=>e.preventDefault()}><h2 id="registration-success-title">{uiText("Your account is ready.")}</h2><p>{uiText("Verification complete. Sign in with your email and password.")}</p><button autoFocus className="button dark" onClick={()=>navigate(`/login${next?`?next=${encodeURIComponent(destination)}`:''}`,{replace:true,state:{message:'Registration successful. Please sign in.'}})}>{uiText("OK · Go to sign in")}</button></dialog>}</main>
}
