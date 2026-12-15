import {translate as uiText,useLanguage,localeTag} from './i18n'
import React from 'react'
import {proposedTeam} from './about-team'

export default function AdminTeamEditor({members,onChange}){useLanguage();
 const team=members??proposedTeam
 return <section className="admin-team-editor"><h3>{uiText("The Sereine design team")}</h3><p>{uiText("The five names come from the project report. Roles and biographies are proposed copy; unconfirmed profiles carry a visible concept label. Add member portraits when available.")}</p>{team.map((member,index)=>{
  const update=(key,value)=>onChange(team.map((m,i)=>i===index?{...m,[key]:value}:m))
  return <fieldset key={index}><legend>{uiText("Member ")}{uiText(index+1)}</legend>{[['name','Full name',100],['role','Design role',120],['photo','Portrait URL · optional',2000]].map(([key,label,max])=><label key={key}>{uiText(label)}<input type={key==='photo'?'url':'text'} required={key!=='photo'} maxLength={max} value={member[key]||''} onChange={e=>update(key,e.target.value)} pattern={key==='photo'?'https://.*':undefined}/></label>)}<label>{uiText("Profile introduction")}<textarea required rows={3} maxLength={700} value={member.bio} onChange={e=>update('bio',e.target.value)}/></label><label><input type="checkbox" checked={member.confirmed===true} onChange={e=>update('confirmed',e.target.checked)}/>{uiText(" This member has confirmed their role and profile.")}</label><button type="button" onClick={()=>onChange(team.filter((_,i)=>i!==index))}>{uiText("Remove member")}</button></fieldset>
 })}<button type="button" disabled={team.length>=20} onClick={()=>onChange([...team,{name:'',role:'',bio:'',photo:'',confirmed:false}])}>{uiText("Add member")}</button></section>
}
