import {CHATLING_WIDGET_ID} from './chatling-config.js'

export const CHATLING_SESSION_KEY='sereine:chatling:login-session'
const cookieNames=['chtl_cus','chtl_chats','chtl_opened','chtl_hmt'].map(name=>`${name}_${CHATLING_WIDGET_ID}`)

// A session marker only: this is not used to authorize requests and is never
// passed to Chatling. Refreshing an access token does not create a new login.
export function chatLoginKey(session){
 if(!session?.user?.id)return 'guest'
 let id
 try{
  const payload=session.access_token.split('.')[1].replace(/-/g,'+').replace(/_/g,'/')
  id=JSON.parse(atob(payload)).session_id
 }catch{}
 return typeof id==='string'&&id?`${session.user.id}:${id}`:session.user.last_sign_in_at?`${session.user.id}:${session.user.last_sign_in_at}`:null
}

// Chatling embed 1.3.17 stores its visitor and conversation in these four
// first-party cookies (path=/, domain=current hostname). Clear only this widget.
// A new document is needed if the SDK is already running: it caches the old
// visitor in its closure and its destroy() method leaves SPA observers alive.
export function clearChatlingHistory(doc,hostname){
 for(const name of cookieNames){
  doc.cookie=`${name}=; Max-Age=0; Path=/; SameSite=Strict`
  if(hostname)doc.cookie=`${name}=; Max-Age=0; Path=/; Domain=${hostname}; SameSite=Strict`
 }
 const remaining=doc.cookie.split(';').map(part=>part.trim().split('=')[0])
 if(cookieNames.some(name=>remaining.includes(name)))throw new Error('Chat history could not be reset')
}

export function createChatSessionTracker({storage,clearHistory}){
 let current
 return (event,session)=>{
  if(!['INITIAL_SESSION','SIGNED_IN','SIGNED_OUT'].includes(event))return false
  const next=chatLoginKey(session)
  if(!next)return false
  let saved
  try{saved=storage.getItem(CHATLING_SESSION_KEY)}catch{}
  const previous=current??saved
  const changed=previous!==next&&(next!=='guest'||Boolean(previous))
  if(changed)clearHistory()
  current=next
  try{storage.setItem(CHATLING_SESSION_KEY,next)}catch{}
  return changed
 }
}
