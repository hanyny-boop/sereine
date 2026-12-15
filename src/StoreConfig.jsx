import {translate as uiText,useLanguage,localeTag} from './i18n'
import React,{createContext,useContext,useEffect,useState} from 'react'
import {supabase} from './supabase-client'
import fallbackPromotion from '../supabase/functions/_shared/promotion-config.json'
const initial={settings:{hcm_free:true,pickup_enabled:false,cod_sandbox_enabled:false,delivery_estimate:'',contact_email:'',contact_phone:''},promotion:{...fallbackPromotion,enabled:false},posts:[],loading:true,error:''}
const Context=createContext(initial)
export function StoreConfigProvider({children}){useLanguage();
 const [state,setState]=useState(initial)
 useEffect(()=>{let live=true;async function read(){if(!supabase){setState({...initial,loading:false});return}try{const results=await Promise.all([supabase.from('commerce_settings').select('*').single(),supabase.from('store_promotions').select('config').single(),supabase.from('journal_posts').select('*').eq('published',true).order('updated_at',{ascending:false})]);if(results.some(r=>r.error))throw Error();if(live)setState({settings:results[0].data,promotion:results[1].data.config,posts:results[2].data,loading:false,error:''})}catch{if(live)setState(s=>({...s,loading:false,error:'Store options could not be refreshed.'}))}}read();const timer=setInterval(read,60000);window.addEventListener('focus',read);window.addEventListener('sereine:config',read);return()=>{live=false;clearInterval(timer);window.removeEventListener('focus',read);window.removeEventListener('sereine:config',read)}},[])
 return <Context.Provider value={state}>{uiText(children)}</Context.Provider>
}
export const useStoreConfig=()=>useContext(Context)
