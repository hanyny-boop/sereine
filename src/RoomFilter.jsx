import React,{useEffect,useId,useRef,useState} from 'react'
import {Check,ChevronDown} from 'lucide-react'
import {translate as t,useLanguage,searchText} from './i18n'

export default function RoomFilter({label,value,options,onChange}) {
 useLanguage()
 const id=useId(),root=useRef(null),trigger=useRef(null),search=useRef({text:'',at:0})
 const [open,setOpen]=useState(false),[active,setActive]=useState(0)
 const selected=Math.max(0,options.indexOf(value))
 function show(){setActive(selected);setOpen(true)}
 function choose(index){onChange(options[index]);setOpen(false);trigger.current?.focus()}
 useEffect(()=>{if(!open)return;const outside=e=>{if(!root.current?.contains(e.target))setOpen(false)};document.addEventListener('pointerdown',outside);return()=>document.removeEventListener('pointerdown',outside)},[open])
 useEffect(()=>{if(open)root.current?.querySelector(`[data-index="${active}"]`)?.scrollIntoView({block:'nearest'})},[open,active])
 function keydown(e){
  if(e.key==='Escape'){e.preventDefault();setOpen(false);return}
  if(e.key==='Tab'){setOpen(false);return}
  if(['ArrowDown','ArrowUp','Home','End'].includes(e.key)){
   e.preventDefault();if(!open){show();return}
   setActive(index=>e.key==='Home'?0:e.key==='End'?options.length-1:(index+(e.key==='ArrowDown'?1:-1)+options.length)%options.length);return
  }
  if(e.key==='Enter'||e.key===' '){e.preventDefault();if(open)choose(active);else show();return}
  if(e.key.length===1&&!e.ctrlKey&&!e.metaKey&&!e.altKey){
   const now=Date.now();search.current={text:(now-search.current.at<700?search.current.text:'')+e.key,at:now}
   const index=options.findIndex(option=>searchText(t(option)).startsWith(searchText(search.current.text)))
   if(index>=0){e.preventDefault();setOpen(true);setActive(index)}
  }
 }
 return <div className="rd-filter" ref={root} onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))setOpen(false)}}>
  <button ref={trigger} type="button" className="rd-filter-trigger" role="combobox" aria-label={`${t(label)}: ${t(value)}`} aria-expanded={open} aria-controls={`${id}-list`} aria-haspopup="listbox" aria-activedescendant={open?`${id}-${active}`:undefined} onKeyDown={keydown} onClick={()=>open?setOpen(false):show()}><span>{t(label)}: {t(value)}</span><ChevronDown size={18} className={open?'is-open':''}/></button>
  {open&&<div className="rd-filter-menu" role="listbox" id={`${id}-list`} aria-label={t(label)}>{options.map((option,index)=><div key={option} id={`${id}-${index}`} role="option" aria-selected={option===value} data-index={index} className={index===active?'is-highlighted':''} onPointerMove={()=>setActive(index)} onMouseDown={e=>e.preventDefault()} onClick={()=>choose(index)}><span>{t(option)}</span>{option===value&&<Check size={18}/>}</div>)}</div>}
 </div>
}
