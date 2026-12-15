export const SUPPORT_HOTLINE='+025 264 747'
export const chatDraftKey=(userId)=>`sereine:chat:draft:${userId||'guest'}`
export function readChatDraft(userId){try{return sessionStorage.getItem(chatDraftKey(userId))||''}catch{return ''}}
export function saveChatDraft(userId,text){try{if(text)sessionStorage.setItem(chatDraftKey(userId),text);else sessionStorage.removeItem(chatDraftKey(userId))}catch{}}
export function chatError(error){
 const text=error?.message||''
 if(/SIGN_IN_REQUIRED|JWT|expired/i.test(text))return 'Please sign in again to view or send your messages.'
 if(/ADMIN_REQUIRED|permission denied/i.test(text))return 'This account does not have permission to open this conversation.'
 if(/MESSAGE_LIMIT/.test(text))return 'You have sent several messages. Please wait a minute before sending another; your text is kept.'
 if(/MESSAGE_CONFLICT/.test(text))return 'This message could not be confirmed. Please refresh the conversation before sending again.'
 if(/INVALID_MESSAGE/.test(text))return 'Enter a message between 1 and 2,000 characters.'
 return 'Chat could not connect. Your text is kept. Please try again or use the hotline.'
}
export async function chatRequest(supabase,method,args={}){
 if(!supabase)throw Error('CHAT_UNAVAILABLE')
 const {data,error}=await supabase.rpc(method,args)
 if(error)throw error
 return data
}
export function mergeMessages(previous,incoming,archivedThrough=0){return [...new Map([...previous,...incoming].filter(m=>m.id>archivedThrough).map(m=>[m.id,m])).values()].sort((a,b)=>a.id-b.id)}
