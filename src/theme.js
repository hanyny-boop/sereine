import {useSyncExternalStore} from 'react'

export const THEME_KEY='sereine:theme'
export function readTheme(storage){
 try{return storage?.getItem(THEME_KEY)==='dark'?'dark':'light'}catch{return 'light'}
}

let storage
try{storage=globalThis.localStorage}catch{}
let theme=readTheme(storage)
const listeners=new Set()
function applyTheme(){
 if(typeof document==='undefined')return
 document.documentElement.dataset.theme=theme
 document.documentElement.style.colorScheme=theme
 document.querySelector('meta[name="theme-color"]')?.setAttribute('content',theme==='dark'?'#181a1c':'#ffffff')
}
applyTheme()
export function setTheme(next){
 if(!['light','dark'].includes(next))return
 try{storage?.setItem(THEME_KEY,next)}catch{}
 if(theme===next)return
 theme=next
 applyTheme()
 listeners.forEach(fn=>fn())
}
if(typeof window!=='undefined')window.addEventListener('storage',event=>{
 if(event.key!==THEME_KEY&&event.key!==null)return
 const next=readTheme(storage)
 if(theme===next)return
 theme=next;applyTheme();listeners.forEach(fn=>fn())
})
const subscribe=fn=>{listeners.add(fn);return()=>listeners.delete(fn)}
export function useTheme(){return useSyncExternalStore(subscribe,()=>theme,()=> 'light')}
