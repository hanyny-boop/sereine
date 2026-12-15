import React from 'react'
import {Moon,Sun} from 'lucide-react'
import {useTheme,setTheme} from './theme'
import {translate,useLanguage} from './i18n'

export default function ThemeSwitch({mobile=false}){
 useLanguage()
 const dark=useTheme()==='dark'
 const label=translate(dark?'Switch to light mode':'Switch to dark mode')
 return <button type="button" className={`theme-switch ${mobile?'theme-switch-mobile':'theme-switch-desktop'}`} aria-label={label} title={label} onClick={()=>setTheme(dark?'light':'dark')}>
  {dark?<Sun size={20} aria-hidden="true"/>:<Moon size={20} aria-hidden="true"/>}
  {mobile&&<><span>{translate('Appearance')}</span><span className="theme-switch-value">{translate(dark?'Dark':'Light')}</span></>}
 </button>
}
