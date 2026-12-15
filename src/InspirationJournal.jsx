import {translate as uiText,useLanguage,localeTag} from './i18n'
import {ArrowUpRight} from 'lucide-react'
import {MotionWords} from './HomeMotion'
import PhoneDetails from './PhoneDetails'
import React,{useState} from 'react'
import {Link,Navigate,useLocation,useNavigate,useSearchParams} from 'react-router-dom'
import InspirationIndex from './InspirationIndex'
import './inspiration-journal.css'
import './journal-studio.css'
import './journal-editions.css'
import './journal-refresh.css'
import {useStoreConfig} from './StoreConfig'
import {journalGuides,journalAliases,journalCredits} from './journal-guides'

export function HomeInspiration(){useLanguage();const materials=journalGuides.materials,shape=journalGuides.shape,light=journalGuides.lighting;return <section className="home-inspiration-journal" aria-labelledby="hij-title"><div className="hij-heading"><p>{uiText("INSPIRATION / THE JOURNAL")}</p><h2 id="hij-title"><MotionWords>{uiText("Crafted for the way you live.")}</MotionWords></h2><p>{uiText("Ideas, materials and considered details.")}<br/>{uiText("A little inspiration for a home that feels like you.")}</p></div>{[['materials',materials],['shape',shape]].map(([key,s],i)=><Link className={`hij-topic hij-${i?'design':'materials'}`} key={key} to={`/inspiration/${key}`}><div><span>{uiText(s.label)}</span><p>{uiText(s.intro)}</p></div><strong>0{uiText(i+1)}</strong><i>↗</i></Link>)}<Link className="hij-landscape" to="/inspiration/colour"><img src="/journal/colour.webp" alt={uiText(journalGuides.colour.image_alt)} loading="lazy"/><span>{uiText("One accent changes the room ↗")}</span></Link><Link className="hij-topic hij-spaces" to="/inspiration/lighting"><div><span>{uiText(light.label)}</span><p>{uiText(light.intro)}</p></div><strong>03</strong><i>↗</i></Link><Link className="hij-cover" to="/inspiration"><img src="/journal/chair.webp" alt={uiText(journalGuides.style.image_alt)} loading="lazy"/><div><span>{uiText("THE SEREINE JOURNAL")}</span><h3><MotionWords>{uiText("Live a little")}</MotionWords><br/><MotionWords>{uiText("more inspired.")}</MotionWords></h3><p>{uiText("Explore all stories ↗")}</p></div></Link></section>}

function Sources({story}){useLanguage();const keys=story?(story.credits||[]):Object.keys(journalCredits);return <details className="js-sources"><summary>{uiText("Photography & reading references")}</summary><p>{uiText("Interior photographs illustrate the ideas in this journal; they are separate from the SEREINE product catalogue and projects.")}</p><ul>{keys.filter(key=>journalCredits[key]).map(key=>{const [name,url,provider]=journalCredits[key];return <li key={key}><a href={url} target="_blank" rel="noreferrer">{uiText(name)} · {uiText(provider)} ↗</a></li>})}</ul><p>{uiText("Image licences: ")}<a href="https://www.pexels.com/license/" target="_blank" rel="noreferrer">{uiText("Pexels")}</a> · <a href="https://unsplash.com/license" target="_blank" rel="noreferrer">{uiText("Unsplash")}</a></p>{story?.references&&<><p>{uiText("Further reading")}</p><ul>{story.references.map(([name,url])=><li key={url}><a href={url} target="_blank" rel="noreferrer">{uiText(name)} ↗</a></li>)}</ul></>}</details>}
const palettes=[
 {name:'Ink & oak',colors:['#ece7de','#b49b7a','#34505a'],names:['Chalk','Oak','Ink blue'],note:'Let a blue seat lead, with pale walls and warm wood around it.'},
 {name:'Clay & cream',colors:['#efe5d6','#bda28c','#a55e44'],names:['Cream','Sand','Clay'],note:'Try a clay accent in a cushion or artwork beside a warm neutral base.'},
 {name:'Walnut & linen',colors:['#e9e1d3','#b8ac98','#574234'],names:['Linen','Stone','Walnut'],note:'Use deeper timber to give a soft, neutral composition a clear edge.'}
]
function PaletteStudy(){useLanguage();const [selected,setSelected]=useState(0),palette=palettes[selected];return <div className="je-palette-study"><span className="eyebrow">{uiText("THREE STARTING PALETTES")}</span><div className="je-palette-options" role="group" aria-label={uiText("Choose a suggested palette")}>{palettes.map((p,i)=><button key={p.name} type="button" aria-pressed={selected===i} onClick={()=>setSelected(i)}>{p.name}</button>)}</div><div className="je-colour-strips">{palette.colors.map((color,i)=><div key={i}><i style={{background:color}}/><span>{uiText(palette.names[i])}</span><small>{uiText(color)}</small></div>)}</div><p aria-live="polite">{uiText(palette.note)}</p><small>{uiText("Palette suggestions only; the reference photograph stays unchanged.")}</small></div>}
function FloorPlan({compact=false}){useLanguage();return <svg className="je-plan" viewBox="0 0 420 320" role="img" aria-label={uiText(compact?'Illustrative open-plan arrangement with separate sitting and dining zones and a clear route':'Illustrative seating arrangement showing the table footprint and walking route; not to scale')}><g fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M35 260V28H385V292H105"/><path d="M35 260a70 70 0 0 1 70 32" strokeDasharray="4 5"/><rect x="66" y="62" width="168" height="60" rx="7" fill="#e4dbcd"/><path d="M75 112V72h150v40M150 72v40"/>{compact?<><rect x="270" y="65" width="70" height="100" rx="4" fill="#d1c0a8"/><path d="M280 57h50m-50 116h50"/><text x="306" y="122" textAnchor="middle" stroke="none" fill="currentColor" fontSize="12">{uiText("Dine")}</text></>:<rect x="292" y="70" width="53" height="64" rx="10" fill="#d1c0a8"/>}<rect x="72" y="153" width="150" height="82" rx="41" strokeDasharray="6 4"/><rect x="91" y="168" width="112" height="51" rx="25" fill="#f1ece3"/><path d="M65 274H253V180h105" stroke="#996c49" strokeWidth="3" strokeDasharray="7 7"/><path d="m348 174 10 6-10 6" stroke="#996c49" strokeWidth="2"/><text x="150" y="95" textAnchor="middle" stroke="none" fill="currentColor" fontSize="13">{uiText("Sit")}</text><text x="147" y="198" textAnchor="middle" stroke="none" fill="currentColor" fontSize="12">{uiText("Table")}</text><text x="235" y="309" textAnchor="middle" stroke="none" fill="currentColor" fontSize="11">{uiText("Keep the everyday route clear")}</text></g></svg>}
function PatternStudy(){useLanguage();return <div className="je-pattern-study"><div className="je-pattern-tile" role="img" aria-label={uiText("One warm geometric pattern used as a focal point")}/><div className="je-plain-tile"/><div className="je-timber-tile"/><div className="je-pattern-label"><b>{uiText("One focal pattern")}</b><span>{uiText("+ plain fabric")}</span><span>{uiText("+ quiet wood tone")}</span></div><small>{uiText("Illustrated styling study · not product samples")}</small></div>}
function PhotoCredit({credit}) {useLanguage();
 const source=journalCredits[credit]
 return source?<a className="jr-photo-credit" href={source[1]} target="_blank" rel="noreferrer">{uiText("Photography: ")}{uiText(source[0])} / {uiText(source[2])} ↗</a>:null
}
function EditorialPhoto({src,alt,caption,credit,priority=false,className=''}) {useLanguage();
 return <figure className={`jr-photo ${className}`}><img src={src} alt={uiText(alt)} loading={priority?'eager':'lazy'} fetchPriority={priority?'high':undefined}/>{(caption||credit)&&<figcaption>{caption&&<span>{uiText(caption)}</span>}<PhotoCredit credit={credit}/></figcaption>}</figure>
}
function DesignStudy({story}) {useLanguage();
 if(!['materials','colour','shape','smallspaces','lighting','style'].includes(story.type))return null
 return <section className={`je-board jr-study je-board-${story.type}`} aria-label={uiText(`${story.label} design study`)}><div className="js-board-label"><span>{uiText("SEREINE / DESIGN NOTES")}</span><span>{uiText("Make it personal")}</span></div>
 {story.type==='materials'?<div className="je-material-notes"><span className="eyebrow">{uiText("THE SAMPLE LIBRARY")}</span><ol><li><b>{uiText("Feel")}</b><span>{uiText("Texture, weave, surface")}</span></li><li><b>{uiText("Use")}</b><span>{uiText("Spills, sunlight, everyday routines")}</span></li><li><b>{uiText("Confirm")}</b><span>{uiText("Composition, finish, care")}</span></li></ol></div>:story.type==='colour'?<PaletteStudy/>:story.type==='shape'||story.type==='smallspaces'?<div className="je-plan-study"><span className="eyebrow">{uiText(story.type==='shape'?'TEST THE FOOTPRINT':'PLAN THE TWO ZONES')}</span><FloorPlan compact={story.type==='smallspaces'}/><small>{uiText("Concept diagram · not to scale")}</small></div>:story.type==='lighting'?<div className="je-light-study">{[['01','Move','General light for the room.'],['02','Focus','Task light where you need it.'],['03','Unwind','A softer layer for the evening.']].map(([n,title,text])=><div key={n}><span>{uiText(n)}</span><div><h3>{uiText(title)}</h3><p>{uiText(text)}</p></div></div>)}</div>:<PatternStudy/>}
 </section>
}
function PracticalNote({story}) {useLanguage();
 return <section className="je-practice"><div><span className="eyebrow">{uiText("TRY IT IN YOUR ROOM")}</span><h2>{uiText(story.takeaway)}</h2></div><ul>{story.exercise.map(text=><li key={text}>{uiText(text)}</li>)}</ul></section>
}
function StoryCard({slug,story}) {useLanguage();
 return <article className="jr-card"><Link to={`/inspiration/${slug}`}><div className="jr-card-image"><img src={story.image} alt={uiText(story.image_alt||story.title)} loading="lazy"/></div><div className="jr-meta"><span>{uiText(story.label)}</span>{story.read&&<span>{uiText(story.read)}{uiText(" read")}</span>}</div><h3>{uiText(story.title)}</h3><p>{uiText(story.intro)}</p><span className="jr-read">{uiText("Read the story ")}<ArrowUpRight size={17} aria-hidden="true"/></span></Link></article>
}
export default function InspirationArticle({supabase}){useLanguage();
 const {posts}=useStoreConfig(),location=useLocation(),slug=location.pathname.split('/')[2]
 const [searchParams,setSearchParams]=useSearchParams(),navigate=useNavigate()
 const published=Object.fromEntries(posts.map(p=>[p.slug,{...p,label:p.label||'Journal',sections:(p.paragraphs||[]).map((t,i)=>[i?'':'From the journal',t])}]))
 const all={...journalGuides,...published},story=all[slug],cards=Object.entries(all)
 const topicOf=(key,s)=>key==='rugs'?'shape':s.type||key
 const topics=[...new Map(cards.map(([key,s])=>[topicOf(key,s),s.label])).entries()]
 const requestedTopic=searchParams.get('topic')||'all',topic=topics.some(([key])=>key===requestedTopic)?requestedTopic:'all'
 const visibleCards=cards.filter(([key,s])=>topic==='all'||topicOf(key,s)===topic)
 const related=story?.related?.filter(key=>all[key])||[]
 if(journalAliases[slug]&&!published[slug])return <Navigate replace to={`/inspiration/${journalAliases[slug]}`}/>
 if(slug&&!story)return <main className="editorial-page"><h1>{uiText("Story not found.")}</h1><Link className="studio-link" to="/inspiration">{uiText("Return to the journal ↗")}</Link></main>
 if(!story)return <InspirationIndex supabase={supabase} topics={topics} topic={topic}
   storyCount={visibleCards.length} sources={<Sources/>}
   onTopicChange={(value, hash)=>{
     const params=new URLSearchParams(searchParams)
     if(value==='all')params.delete('topic')
     else params.set('topic',value)
     if(hash)navigate({search:params.toString(),hash})
     else setSearchParams(params,{replace:true,preventScrollReset:true})
   }}>
   {visibleCards.map(([key,guide])=><StoryCard key={key} slug={key} story={guide}/>)}
 </InspirationIndex>
 return <main className="editorial-page journal-studio journal-refreshed jr-article" id="top">
  <nav className="js-breadcrumb" aria-label={uiText("Breadcrumb")}><Link to="/">{uiText("Home")}</Link><span>/</span><Link to="/inspiration">{uiText("Inspiration")}</Link><span>/</span><span aria-current="page">{uiText(story.label)}</span></nav>
  <header className="jr-article-title"><span className="eyebrow">{uiText("THE SEREINE JOURNAL / ")}{uiText(story.label)}</span><h1>{uiText(story.title)}</h1><p>{uiText(story.intro)}</p><div className="jr-byline"><span>{uiText("SEREINE Journal")}</span>{story.read&&<span>{uiText(story.read)}{uiText(" read")}</span>}</div></header>
  <EditorialPhoto src={story.image} alt={uiText(story.image_alt||story.title)} credit={story.heroCredit} priority className={`jr-hero-photo jr-hero-${story.type||'custom'}`}/>
  <div className="js-article-layout"><aside><PhoneDetails title={uiText("In this story")} className="js-story-index"><span className="eyebrow js-desktop-index-label">{uiText("IN THIS STORY")}</span><nav className="js-index-links" aria-label={uiText("Article contents")}>{story.sections.map(([title],i)=><a key={i} href={`#guide-${i}`}><span>{uiText(String(i+1).padStart(2,'0'))}</span>{uiText(title||`Part ${i+1}`)}</a>)}</nav></PhoneDetails><Link className="jr-index-return" to="/inspiration">{uiText("← All stories")}</Link></aside><div className="js-article-text">{story.sections.map(([title,text],i)=><React.Fragment key={`${slug}-${i}`}><section id={`guide-${i}`}><span className="eyebrow">{uiText(String(i+1).padStart(2,'0'))} / {uiText(story.label)}</span>{title&&<h2>{uiText(title)}</h2>}<p>{uiText(text)}</p></section>{i===1&&<DesignStudy key={slug} story={story}/>} {i===2&&story.inlinePhoto&&<EditorialPhoto {...story.inlinePhoto} className="jr-inline-photo"/>}</React.Fragment>)}{story.readingNote&&<aside className="jr-reading-note"><span className="eyebrow">{uiText("FROM THE READING ROOM")}</span><p>{uiText(story.readingNote.text)}</p><a href={story.readingNote.url} target="_blank" rel="noreferrer">{uiText(story.readingNote.label)} ↗</a></aside>}</div></div>
  {story.exercise&&<PracticalNote story={story}/>}
  <section className="js-next"><div><span className="eyebrow">{uiText("FROM IDEA TO EVERYDAY")}</span><h2>{uiText("Make it your own.")}</h2></div><Link className="studio-link" to={story.cta?.[1]||'/moods'}>{uiText(story.cta?.[0]||'Explore the moods')} <ArrowUpRight size={20}/></Link></section>
  {related.length>0&&<section className="jr-more"><div className="jr-section-heading"><div><span className="eyebrow">{uiText("A DIFFERENT PERSPECTIVE")}</span><h2>{uiText("Keep exploring.")}</h2></div><Link to="/inspiration">{uiText("All stories ")}<ArrowUpRight size={18}/></Link></div><div className="jr-story-grid jr-related">{related.map(key=><StoryCard key={key} slug={key} story={all[key]}/>)}</div></section>}<Sources story={story}/>
 </main>
}
