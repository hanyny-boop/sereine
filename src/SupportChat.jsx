import {translate as uiText,useLanguage,localeTag} from './i18n'
import {trapDialogFocus} from './dialog-focus'
import React,{useEffect,useRef,useState} from 'react'
import {Link,useLocation} from 'react-router-dom'
import {MessageCircle,X,Send,Phone} from 'lucide-react'
import {helpTopics,answerHelp} from './support-faq'
import {SUPPORT_HOTLINE,readChatDraft,saveChatDraft} from './support-chat-api'
import {watchVisibleReplies} from './support-chat-read'
import {useSupportConversation} from './useSupportConversation'
import ChatMessages from './ChatMessages'
import {useStoreConfig} from './StoreConfig'

export default function SupportChat({supabase,user}){useLanguage();
 const location=useLocation(),{settings}=useStoreConfig()
 const [open,setOpen]=useState(()=>!!user&&new URLSearchParams(location.search).get('help')==='1'),[input,setInput]=useState(()=>readChatDraft(user?.id)),[answers,setAnswers]=useState([]),[signIn,setSignIn]=useState(false),[policies,setPolicies]=useState(null),[calling,setCalling]=useState(false)
 const dialog=useRef(null),trigger=useRef(null),log=useRef(null),lastAnswer=useRef(null),questionInput=useRef(null),callLink=useRef(null),hotlineButton=useRef(null),nearBottom=useRef(true)
 const chat=useSupportConversation({supabase,userId:user?.id,opened:open})
 const hotline=settings.contact_phone||SUPPORT_HOTLINE
 useEffect(()=>{if(calling)callLink.current?.focus()},[calling])
 useEffect(()=>{if(user&&new URLSearchParams(location.search).get('help')==='1'){const guest=readChatDraft();if(guest&&!readChatDraft(user.id)){setInput(guest);saveChatDraft(user.id,guest);saveChatDraft(null,'')}}},[user?.id])
 useEffect(()=>setOpen(!!user&&new URLSearchParams(location.search).get('help')==='1'),[location.pathname,location.search])
 useEffect(()=>{
  if(!open)return
  const el=dialog.current,overflow=document.body.style.overflow
  el.showModal();document.body.style.overflow='hidden'
  return()=>{el.close();document.body.style.overflow=overflow;trigger.current?.focus()}
 },[open])
 useEffect(()=>{
  if(!open||!supabase)return
  let live=true
  supabase.from('care_policies').select('returns,refunds,exchanges,warranty').single().then(({data,error})=>{if(live)setPolicies(error?null:data)}).catch(()=>{if(live)setPolicies(null)})
  return()=>{live=false}
 },[open,supabase])
 function revealEntry(entry){const container=log.current;if(container)container.scrollTo({top:entry?entry.getBoundingClientRect().top-container.getBoundingClientRect().top+container.scrollTop-16:0,behavior:'instant'})}
 useEffect(()=>{if(nearBottom.current)revealEntry(log.current?.querySelector('.support-log')?.lastElementChild)},[chat.messages.at(-1)?.id,open])
 useEffect(()=>{if(lastAnswer.current)revealEntry(lastAnswer.current)},[answers.at(-1)?.id])
 useEffect(()=>{if(open&&user&&log.current)return watchVisibleReplies(log.current,{onRead:chat.markRead})},[open,user?.id,chat.messages,chat.markRead])
 function ask(topic){setAnswers(a=>[...a.slice(-9),{id:crypto.randomUUID(),created_at:new Date().toISOString(),question:topic.label,answer:answerHelp(topic.label,{settings,policies})}]);nearBottom.current=true}
 async function send(e){e.preventDefault();if(!input.trim())return;if(!user){setSignIn(true);return}if(await chat.send(input)){setInput('');saveChatDraft(user.id,'');nearBottom.current=true;questionInput.current?.focus({preventScroll:true})}}
 const next=new URLSearchParams(location.search);next.set('help','1')
 const loginUrl=`/login?next=${encodeURIComponent(location.pathname+'?'+next.toString())}`
 const timeline=[...chat.messages.map(m=>({...m,kind:'message'})),...answers.map(a=>({...a,kind:'automatic'}))].sort((a,b)=>Date.parse(a.created_at)-Date.parse(b.created_at))
 // Acknowledgement follows only a saved customer message, never a failed send or an FAQ click.
 const latestMessage=chat.messages.at(-1)
 const awaitingReplyId=latestMessage?.author==='customer'?latestMessage.id:null
 if(location.pathname==='/admin')return null
 return <>
  <button ref={trigger} className={`floating-help${chat.unread>0?' has-unread':''}`} title={uiText(chat.unread>0?'New reply from SEREINE':'Sereine help')} aria-label={uiText(`Open Sereine help${chat.unread?`, ${chat.unread} unread replies`:''}`)} aria-haspopup="dialog" aria-expanded={open} aria-controls={open?'support-chat':undefined} onClick={()=>{nearBottom.current=true;setOpen(true)}}><MessageCircle size={22}/><span>{uiText("Help")}</span>{chat.unread>0&&<b className="help-unread" aria-hidden="true">{uiText(chat.unread>9?'9+':chat.unread)}</b>}</button>
  <span className="sr-only" role="status" aria-live="polite" aria-atomic="true">{uiText(!open&&chat.unread>0?`You have ${chat.unread} unread ${chat.unread===1?'reply':'replies'} from SEREINE. Open Help to read.`:'')}</span>
  {open&&<dialog id="support-chat" ref={dialog} className="support-chat" onKeyDown={trapDialogFocus} aria-labelledby="support-chat-title" onCancel={()=>setOpen(false)} onClick={e=>{if(e.target!==e.currentTarget)return;const r=e.currentTarget.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)setOpen(false)}}>
   <header><div><h2 id="support-chat-title">{uiText("SEREINE")}</h2><small>{uiText("Quick answers & customer care")}</small></div><button autoFocus aria-label={uiText("Close help")} onClick={()=>setOpen(false)}><X size={20}/></button></header>
   <div className="support-conversation" ref={log} onScroll={e=>{const el=e.currentTarget;nearBottom.current=el.scrollHeight-el.scrollTop-el.clientHeight<60}}>
    {!timeline.length&&<div className="support-welcome"><p>{uiText("How can we help?")}</p><small>{uiText("Choose a question below for an instant answer, or send a message to our team.")}</small></div>}
    {chat.loading&&<p role="status">{uiText("Loading your messages…")}</p>}
    {chat.hasMore&&<button className="chat-earlier" disabled={chat.loadingOlder} onClick={chat.loadOlder}>{uiText(chat.loadingOlder?'Loading…':'Earlier messages')}</button>}
    <div className="support-log" role="log" aria-label={uiText("Help conversation")} aria-live="polite" aria-relevant="additions">{timeline.map(m=>m.kind==='message'?<React.Fragment key={`message-${m.id}`}><ChatMessages messages={[m]}/>{m.id===awaitingReplyId&&<div className="support-answer support-waiting"><small>{uiText("Automatic confirmation")}</small><p>{uiText("Thank you for your message. Please allow a few minutes for our team to reply.")}</p><p className="chat-answer-hotline">{uiText("If your enquiry is urgent, please call our hotline: ")}<button type="button" aria-label={uiText(`Call hotline ${hotline}`)} aria-expanded={calling} onClick={()=>setCalling(true)}>{uiText(hotline)}</button></p></div>}</React.Fragment>:<div className="support-exchange" ref={m.id===answers.at(-1)?.id?lastAnswer:null} key={m.id}><p className="support-question">{uiText(m.question)}</p><div className="support-answer"><small>{uiText("Automatic answer")}</small><p>{uiText(m.answer.text)}</p>{m.answer.details?.map((line,i)=><p key={i}>{uiText(line)}</p>)}<div className="support-answer-links">{(m.answer.links||[{to:m.answer.to,label:m.answer.link}]).map(link=><Link key={link.to} to={link.to}>{uiText(link.label)} ↗</Link>)}</div><p className="chat-answer-hotline">{uiText("Need help? ")}<button onClick={()=>setCalling(true)}>{uiText(hotline)}</button></p></div></div>)}</div>
    <div className="support-topics" role="group" aria-label={uiText("Suggested questions")}>{helpTopics.filter(t=>t.short).map(t=><button key={t.label} onClick={()=>ask(t)}>{uiText(t.label)}</button>)}</div>
   </div>
   <footer>
    {chat.error&&<p className="chat-error" role="alert">{uiText(chat.error)} <button onClick={chat.refresh}>{uiText("Reconnect")}</button></p>}
    {signIn&&!user&&<p className="chat-sign-in" role="status"><Link to={loginUrl}>{uiText("Sign in to send your message")}</Link>{uiText(" and keep your conversation. Your draft is saved.")}</p>}
    <form onSubmit={send}><label className="sr-only" htmlFor="support-question">{uiText("Message to SEREINE")}</label><input ref={questionInput} id="support-question" maxLength={2000} autoComplete="off" value={input} onChange={e=>{setInput(e.target.value);saveChatDraft(user?.id,e.target.value)}} placeholder={uiText("Message SEREINE…")}/><button type="submit" aria-label={uiText("Send to customer care")} disabled={chat.busy||!input.trim()}><Send size={18}/></button></form>
    <div className="support-contact"><button ref={hotlineButton} onClick={()=>setCalling(v=>!v)} aria-expanded={calling}><Phone size={13}/>{uiText(" Hotline · ")}{uiText(hotline)}</button></div>
    {calling&&<div className="chat-call-confirm" role="group" aria-label={uiText("Confirm hotline call")}><p>{uiText("Call ")}{uiText(hotline)}?</p><a ref={callLink} href={`tel:${hotline.replace(/[^+\d]/g,'')}`}>{uiText("Call")}</a><button onClick={()=>{setCalling(false);hotlineButton.current?.focus()}}>{uiText("Cancel")}</button></div>}
    {chat.busy&&<p className="sr-only" role="status">{uiText("Sending message…")}</p>}
   </footer>
  </dialog>}
 </>
}
