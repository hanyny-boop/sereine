import {useSyncExternalStore} from 'react'
import vietnamese from './locales/vi.json'

export const LANGUAGE_KEY='sereine:language'
export const supportedLanguages=['en','vi']
export function initialLanguage(storage, browserLanguage='en') {
  try {const saved=storage?.getItem(LANGUAGE_KEY);if(supportedLanguages.includes(saved))return saved}catch{}
  return /^vi(?:-|$)/i.test(browserLanguage)?'vi':'en'
}
let browserStorage;try{browserStorage=typeof window!=='undefined'?window.localStorage:undefined}catch{}
let language=typeof window==='undefined'?'en':initialLanguage(browserStorage,window.navigator.language)
const listeners=new Set()
export const getLanguage=()=>language
export const localeTag=()=>language==='vi'?'vi-VN':'en-GB'
function applyLanguage(){if(typeof document!=='undefined')document.documentElement.lang=language}
applyLanguage()
export function setLanguage(next){
  if(!supportedLanguages.includes(next))return
  try{window.localStorage.setItem(LANGUAGE_KEY,next)}catch{}
  if(language===next)return
  language=next;applyLanguage();listeners.forEach(fn=>fn())
}
if(typeof window!=='undefined')window.addEventListener('storage',event=>{if(event.key===LANGUAGE_KEY&&supportedLanguages.includes(event.newValue)&&event.newValue!==language){language=event.newValue;applyLanguage();listeners.forEach(fn=>fn())}})
const subscribe=fn=>{listeners.add(fn);return()=>listeners.delete(fn)}
export function useLanguage(){return useSyncExternalStore(subscribe,getLanguage,()=> 'en')}
const folded=new Map(Object.entries(vietnamese).map(([key,value])=>[key.toLowerCase(),value]))
const escape=s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')
const patterns=Object.entries(vietnamese).filter(([key])=>/\{\d+\}/.test(key)&&key.replace(/\{\d+\}/g,'').length>3).sort((a,b)=>b[0].length-a[0].length).map(([key,value])=>{const indices=[];let end=0,regex='';for(const m of key.matchAll(/\{(\d+)\}/g)){regex+=escape(key.slice(end,m.index))+'(.*?)';indices.push(m[1]);end=m.index+m[0].length}return{regex:new RegExp('^'+regex+escape(key.slice(end))+'$','i'),value,indices}})
/** Translate display copy only. Identifiers, form values and customer messages stay untouched. */
export function translate(value,values,lang=language){
  if(typeof value!=='string')return value
  const interpolate=text=>values?text.replace(/\{(\d+)\}/g,(_,i)=>String(values[i]??'')):text
  if(lang!=='vi')return interpolate(value)
  const clean=value.replace(/\s+/g,' ').trim();if(!clean)return value
  let result=vietnamese[clean]
  if(!result){result=folded.get(clean.toLowerCase());if(result&&clean===clean.toUpperCase())result=result.toLocaleUpperCase('vi-VN')}
  if(!result&&!values){for(const p of patterns){const m=clean.match(p.regex);if(m){const args=Object.fromEntries(p.indices.map((n,i)=>[n,m[i+1]]));result=p.value.replace(/\{(\d+)\}/g,(_,i)=>args[i]??'');break}}}
  if(!result&&clean.includes(' · ')){const parts=clean.split(' · ');result=parts.map(part=>translate(part,undefined,lang)).join(' · ')}
  if(!result&&/[↗↑]$/.test(clean)){const base=clean.slice(0,-1).trim();const translated=translate(base,undefined,lang);if(translated!==base)result=translated+' '+clean.slice(-1)}
  if(!result)return interpolate(value)
  return (/^\s/.test(value)?' ':'')+interpolate(result)+(/\s$/.test(value)?' ':'')
}
export function searchText(value){return String(value||'').normalize('NFD').replace(/\p{Diacritic}/gu,'').replace(/[đĐ]/g,'d').toLowerCase()}
