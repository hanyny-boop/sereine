import {translate as uiText,useLanguage,localeTag} from './i18n'
import React from 'react'
export default function ChatMessages({messages,admin=false}){useLanguage();
 return messages.map(m=><div key={m.id} className={`chat-message ${m.author===(admin?'admin':'customer')?'is-own':''}`}><small>{uiText(m.author==='admin'?'SEREINE customer care':admin?'Customer':'You')}</small><p>{m.body}</p><time data-reply-id={m.author==='admin'?m.id:undefined} dateTime={m.created_at}>{uiText(new Date(m.created_at).toLocaleString(localeTag(),{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}))}</time></div>)
}
