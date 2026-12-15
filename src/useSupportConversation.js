import {useCallback,useEffect,useRef,useState} from 'react'
import {watchUpdates} from './live-updates'
import {chatError,chatRequest,mergeMessages} from './support-chat-api'

// Mount with a key for the signed-in account / selected customer, so state cannot cross accounts.
export function useSupportConversation({supabase,userId,customerId=null,opened=false}){
 const [messages,setMessages]=useState([]),[loading,setLoading]=useState(!!userId),[error,setError]=useState(''),[busy,setBusy]=useState(false),[hasMore,setHasMore]=useState(false),[unread,setUnread]=useState(0),[loadingOlder,setLoadingOlder]=useState(false)
 const watcher=useRef(null),alive=useRef(true),olderLoaded=useRef(false),pending=useRef(null),sending=useRef(false),archivedThrough=useRef(0),readThrough=useRef(0),marking=useRef(false)
 const requestKey=`sereine:chat:request:${userId}:${customerId||'self'}`
 useEffect(()=>{alive.current=true;return()=>{alive.current=false}},[])
 useEffect(()=>{
  if(!userId){setLoading(false);return}
  const watch=watchUpdates({intervalMs:opened?10000:30000,read:async()=>{
   const data=await chatRequest(supabase,'get_support_chat',{p_customer_id:customerId})
   if(customerId&&opened&&data.messages.length){await chatRequest(supabase,'mark_support_read',{p_customer_id:customerId,p_message_id:data.messages.at(-1).id});data.unread=0}
   return data
  },onData:data=>{
   const cutoff=Number(data.archivedThrough)||0
   if(cutoff>archivedThrough.current){archivedThrough.current=cutoff;olderLoaded.current=false}
   readThrough.current=Math.max(readThrough.current,Number(data.readThrough)||0)
   setMessages(prev=>mergeMessages(prev,data.messages,archivedThrough.current))
   if(!olderLoaded.current)setHasMore(data.hasMore)
   setUnread(data.unread);setError('')
  },onError:e=>setError(chatError(e)),onSettled:()=>setLoading(false)})
  watcher.current=watch
  return()=>{watch.stop();watcher.current=null}
 },[supabase,userId,customerId,opened])
 const markRead=useCallback(async id=>{
  if(!userId||marking.current||!Number.isSafeInteger(id)||id<=readThrough.current)return
  marking.current=true
  try{
   await chatRequest(supabase,'mark_support_read',{p_customer_id:customerId,p_message_id:id})
   if(alive.current){readThrough.current=Math.max(readThrough.current,id);watcher.current?.refresh()}
  }catch(e){if(alive.current)setError(chatError(e))}finally{marking.current=false}
 },[supabase,userId,customerId])
 async function loadOlder(){
  if(loadingOlder||!messages.length)return
  setLoadingOlder(true)
  try{const data=await chatRequest(supabase,'get_support_chat',{p_customer_id:customerId,p_before:messages[0].id});if(alive.current){archivedThrough.current=Math.max(archivedThrough.current,Number(data.archivedThrough)||0);olderLoaded.current=true;setMessages(prev=>mergeMessages(data.messages,prev,archivedThrough.current));setHasMore(data.hasMore);setError('')}}catch(e){if(alive.current)setError(chatError(e))}finally{if(alive.current)setLoadingOlder(false)}
 }
 async function send(body){
  if(sending.current||!body.trim())return false
  sending.current=true;setBusy(true);setError('')
  try{
   let old=pending.current
   try{old=JSON.parse(sessionStorage.getItem(requestKey))||old}catch{}
   const request=old?.body===body.trim()?old:{id:crypto.randomUUID(),body:body.trim()}
   pending.current=request
   try{sessionStorage.setItem(requestKey,JSON.stringify(request))}catch{}
   const message=await chatRequest(supabase,'send_support_message',{p_request_id:request.id,p_body:request.body,p_customer_id:customerId,p_expected_actor:userId})
   if(!alive.current)return false
   setMessages(prev=>mergeMessages(prev,[message],archivedThrough.current));pending.current=null
   try{sessionStorage.removeItem(requestKey)}catch{}
   watcher.current?.refresh()
   return true
  }catch(e){if(alive.current)setError(chatError(e));return false}finally{sending.current=false;if(alive.current)setBusy(false)}
 }
 return {messages,loading,error,busy,hasMore,unread,loadingOlder,send,loadOlder,markRead,refresh:()=>watcher.current?.refresh()}
}
