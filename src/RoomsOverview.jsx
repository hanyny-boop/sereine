import {translate as uiText,useLanguage,localeTag} from './i18n'
import {ArrowUpRight} from 'lucide-react'
import React from 'react'
import {Link} from 'react-router-dom'
import {rooms} from './catalog'
import {roomPath} from './RoomDesigner'
import './rooms-overview.css'
const descriptions={'living-room':'A place to slow down, gather and feel at home.',bedroom:'A softer setting for restful nights and unhurried mornings.','dining-room':'Make everyday meals and shared moments feel special.',bathroom:'Considered details for a refreshing daily ritual.'}
export default function RoomsOverview(){useLanguage();
 return <main className="ro-page"><header className="ro-heading"><div><p className="eyebrow">{uiText("SEREINE / SPACES")}</p><h1>{uiText("A space for")}<br/><em>{uiText("every feeling.")}</em></h1></div><div><p>{uiText("Four rooms. A home that feels like you.")}</p><p>{uiText("Explore a room, discover its pieces and find a setting for your everyday life.")}</p></div></header><section className="ro-grid" aria-label={uiText("Room collections")}>{rooms.map((room,index)=><article className="ro-card" key={room.slug}><Link className="ro-image" to={roomPath(room.name)} aria-label={uiText('Explore {0}',[uiText(room.name)])}><img src={room.image} alt={uiText('{0} interior',[uiText(room.name)])} loading={index<2?'eager':'lazy'}/><span className="ro-number">0{uiText(index+1)}{uiText(" / ROOM")}</span><span className="ro-arrow" aria-hidden="true"><ArrowUpRight size={23}/></span></Link><div className="ro-copy"><div><p>{uiText(room.copy)}</p><h2><Link to={roomPath(room.name)}>{uiText(room.name)}</Link></h2></div><p>{uiText(descriptions[room.slug])}</p></div><Link className="ro-explore" to={roomPath(room.name)}>{uiText("Explore ")}{uiText(room.name)}<ArrowUpRight size={17}/></Link></article>)}</section><div className="ro-bottom"><p>{uiText("Start with a room. Bring it together with a mood.")}</p><Link to="/moods">{uiText("Find your mood ")}<ArrowUpRight size={17}/></Link></div></main>
}
