import {translate as uiText,useLanguage,localeTag} from './i18n'
import ChatMessages from './ChatMessages'
import {CHATLING_INBOX} from './chatling-config'
import React,{useEffect,useRef,useState} from 'react'
import {watchUpdates} from './live-updates'
import {chatError,chatRequest} from './support-chat-api'
import {useSupportConversation} from './useSupportConversation'
export default function AdminChatbox({supabase,user}){useLanguage();const [archiveOpen,setArchiveOpen]=useState(false)
 return <section><div className="admin-chatling-intro"><h2>Chatling · SEREINE</h2><p>{uiText('New website conversations are managed in Chatling. Open the inbox to read messages and reply to customers.')}</p><a className="button dark" href={CHATLING_INBOX} target="_blank" rel="noopener noreferrer">{uiText('Open Chatling inbox')} ↗</a></div><details className="admin-chat-archive" onToggle={e=>setArchiveOpen(e.currentTarget.open)}><summary>{uiText('Previous Help conversations')}</summary><p>{uiText('Read-only archive. These messages have not been transferred to Chatling.')}</p>{archiveOpen&&<LegacyInbox supabase={supabase} user={user}/>}</details></section>
}
function LegacyInbox({supabase,user}){useLanguage();
 const [threads,setThreads]=useState([]),[selected,setSelected]=useState(null),[error,setError]=useState(''),[loading,setLoading]=useState(true),[hasMore,setHasMore]=useState(false),[page,setPage]=useState(0)
 const watcher=useRef(null)
 useEffect(()=>{
  const watch=watchUpdates({read:()=>chatRequest(supabase,'admin_support_inbox',{p_offset:page*40}),onData:data=>{setThreads(data.threads);setHasMore(data.hasMore);setError('')},onError:e=>setError(chatError(e)),onSettled:()=>setLoading(false)});watcher.current=watch;return()=>watch.stop()
 },[supabase,page])
 return <section className="admin-chatbox"><header><div><h2>{uiText("Chatbox")}</h2><p>{uiText("Messages received through the previous Help widget.")}</p></div><button onClick={()=>watcher.current?.refresh()}>{uiText("Refresh")}</button></header>{error&&<p role="alert" className="error">{uiText(error)}</p>}<div className="admin-chat-layout"><aside aria-label={uiText("Customer conversations")}>{loading&&<p role="status">{uiText("Loading conversations…")}</p>}{!loading&&!threads.length&&!error&&<p>{uiText("No conversations yet.")}</p>}{threads.map(t=><button key={t.user_id} className={selected?.user_id===t.user_id?'selected':''} aria-pressed={selected?.user_id===t.user_id} onClick={()=>setSelected(t)}><strong>{t.name}{t.unread>0&&<span className="chat-count">{uiText(t.unread)}{uiText(" new")}</span>}</strong><small>{t.contact}</small><p>{uiText(t.last_author==='admin'?'You: ':'')}{t.preview}</p><small>{uiText(new Date(t.updated_at).toLocaleString(localeTag()))}</small></button>)}<nav aria-label={uiText("Conversation pages")}><button disabled={page===0} onClick={()=>setPage(p=>p-1)}>{uiText("Previous")}</button><span>{uiText(page+1)}</span><button disabled={!hasMore} onClick={()=>setPage(p=>p+1)}>{uiText("Next")}</button></nav></aside>{selected?<AdminConversation key={`${user.id}:${selected.user_id}`} supabase={supabase} user={user} customer={selected}/>:<div className="chat-placeholder">{uiText("Choose a conversation to read.")}</div>}</div></section>
}
function AdminConversation({supabase,user,customer}){useLanguage();
 const chat=useSupportConversation({supabase,userId:user.id,customerId:customer.user_id,opened:false})
 const log=useRef(null)
 useEffect(()=>{log.current?.scrollTo({top:log.current.scrollHeight,behavior:'instant'})},[chat.messages.at(-1)?.id])
 return <section className="admin-conversation" aria-label={uiText(`Chat with ${customer.name}`)}><header><strong>{customer.name}</strong><small>{uiText(customer.contact)}</small></header><div ref={log} className="admin-chat-log" role="log" aria-live="polite" aria-relevant="additions">{chat.hasMore&&<button disabled={chat.loadingOlder} onClick={chat.loadOlder}>{uiText(chat.loadingOlder?'Loading…':'Earlier messages')}</button>}{chat.loading&&<p role="status">{uiText("Loading messages…")}</p>}<ChatMessages messages={chat.messages} admin/></div>{chat.error&&<p className="error" role="alert">{uiText(chat.error)} <button onClick={chat.refresh}>{uiText("Reconnect")}</button></p>}</section>
}
