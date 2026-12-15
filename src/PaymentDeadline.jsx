import {translate as uiText,useLanguage,localeTag} from './i18n'
import React,{useEffect,useRef,useState} from 'react'
import {formatPaymentTime,paymentTimeLeft} from './payment-deadline'

export default function PaymentDeadline({expiresAt,clockOffset=0,onExpired}) {useLanguage();
  const [now,setNow]=useState(()=>Date.now()),notified=useRef(null),callback=useRef(onExpired)
  callback.current=onExpired
  useEffect(()=>{setNow(Date.now());const timer=setInterval(()=>setNow(Date.now()),1000);return()=>clearInterval(timer)},[expiresAt])
  const seconds=paymentTimeLeft(expiresAt,now+clockOffset)
  useEffect(()=>{if(seconds===0&&notified.current!==expiresAt){notified.current=expiresAt;callback.current?.()}},[seconds,expiresAt])
  if(seconds===null)return null
  return <section className={`payment-deadline${seconds<=300?' is-ending':''}`} aria-label={uiText("Payment deadline")}>
    <div><strong>{uiText(seconds===0?'Payment time has ended':'Time left to pay')}</strong><span role="timer" aria-live="off" aria-label={uiText(`${Math.floor(seconds/60)} minutes ${seconds%60} seconds remaining`)}>{uiText(formatPaymentTime(seconds))}</span></div>
    <p>{uiText(seconds===0?'Checking the final payment result. Unpaid orders are automatically cancelled.':'You have 30 minutes from when payment becomes available. Unpaid orders are automatically cancelled when time runs out.')}</p>
    <small>{uiText("Pay by ")}<time dateTime={expiresAt}>{uiText(new Date(expiresAt).toLocaleString(localeTag()))}</time>{uiText(". You can cancel before payment is completed.")}</small>
  </section>
}
