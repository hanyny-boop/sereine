import {translate as uiText,useLanguage,localeTag} from './i18n'
import React, {useEffect, useState} from 'react'

// Optional detail stays available on phones; desktop keeps the original content flow.
export default function PhoneDetails({title, children, className=''}) {useLanguage();
  const [phone, setPhone] = useState(() => matchMedia('(max-width: 680px)').matches)
  useEffect(() => {
    const query = matchMedia('(max-width: 680px)')
    const update = () => setPhone(query.matches)
    query.addEventListener('change', update)
    return () => query.removeEventListener('change', update)
  }, [])
  return phone ? <details className={`phone-details ${className}`}><summary>{uiText(title)}</summary><div>{uiText(children)}</div></details> : <>{uiText(children)}</>
}
