import React from 'react'
import {setLanguage,useLanguage,translate} from './i18n'
import './language.css'
export default function LanguageSwitch(){
 const language=useLanguage()
 return <><select className="language-switch-compact" aria-label={translate('Language')} value={language} onChange={e=>setLanguage(e.target.value)}><option value="vi" lang="vi" aria-label="Tiếng Việt">VI</option><option value="en" lang="en" aria-label="English">EN</option></select><div className="language-switch" role="group" aria-label={translate('Language')}><button type="button" lang="vi" aria-label="Tiếng Việt" aria-pressed={language==='vi'} onClick={()=>setLanguage('vi')}>VI</button><span aria-hidden="true">/</span><button type="button" lang="en" aria-label="English" aria-pressed={language==='en'} onClick={()=>setLanguage('en')}>EN</button></div></>
}
