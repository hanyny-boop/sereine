import {translate as uiText,useLanguage,localeTag} from './i18n'
import {ArrowUpRight} from 'lucide-react'
import React from 'react'
import {Link} from 'react-router-dom'
import {moods} from './catalog'
const entries=Object.entries(moods).slice(0,4)
export default function HomeMoodCompact({active,onChange}){useLanguage();
 const [name,mood]=entries[active]||entries[0]
 return <div className="home-mood-compact">
  <div className="hmc-tabs" role="tablist" aria-label={uiText("Choose a featured mood")} onKeyDown={e=>{
   if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return
   e.preventDefault();const next=e.key==='Home'?0:e.key==='End'?entries.length-1:(active+(e.key==='ArrowRight'?1:-1)+entries.length)%entries.length
   onChange(next);e.currentTarget.querySelectorAll('[role=tab]')[next]?.focus()
  }}>{entries.map(([label],i)=><button type="button" role="tab" id={`hmc-tab-${i}`} aria-controls="hmc-panel" aria-selected={i===active} tabIndex={i===active?0:-1} key={label} onClick={()=>onChange(i)}>{uiText(label)}</button>)}</div>
  <div className="hmc-panel" id="hmc-panel" role="tabpanel" aria-labelledby={`hmc-tab-${active}`}>
   <Link className="hmc-photo" to={`/mood/${name}`} aria-label={uiText('Explore {0} mood',[uiText(name)])}><img decoding="async" loading="lazy" fetchPriority="low" key={name} src={mood.image} alt={uiText('{0} interior inspiration',[uiText(name)])}/></Link>
   <div className="hmc-copy"><span>0{uiText(active+1)}{uiText(" / MOOD")}</span><h3>{uiText(name)}</h3><p>{uiText(mood.copy)}</p><Link to={`/mood/${name}`}>{uiText("Explore this mood ")}<ArrowUpRight size={17}/></Link></div>
  </div>
 </div>
}
