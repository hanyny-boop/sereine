// Public widget identifier from Chatling → Deploy → Website Widget. Not an API key.
export const CHATLING_WIDGET_ID='7839567793'
export const CHATLING_INBOX='https://app.chatling.ai/projects/3376591997/chatbots/6723493644/conversations'
export const CHATLING_SCRIPT='https://chatling.ai/js/embed.js'
export function chatlingAllowed(path){return !['/admin','/auth/callback','/reset-password','/payment-return'].some(route=>path===route||path.startsWith(route+'/'))}
export function chatlingConfig(language){return {chatbotId:CHATLING_WIDGET_ID,displayType:'floating',chatIconVisible:true,language:language==='vi'?'vi':'en'}}
