import {normalizeCart} from './commerce-utils.js'

export const cartKey = owner => `sereine:cart:v2:${owner}`
const normalize = value => ({items:normalizeCart(value?.items), excluded:[...new Set((Array.isArray(value?.excluded)?value.excluded:[]).filter(id=>Number.isSafeInteger(id)&&id>0))]})
const empty = () => ({items:{},excluded:[]})

// Legacy sereine:cart has no owner. Keep it intact, but never assign it to a login.
export function createCartStore(storage) {
 let snapshot={owner:null,...empty()},listeners=new Set()
 const emit=()=>listeners.forEach(listener=>listener())
 const read=owner=>{try{return normalize(JSON.parse(storage?.getItem(cartKey(owner))||'null'))}catch{return empty()}}
 const save=value=>{try{storage?.setItem(cartKey(value.owner),JSON.stringify({items:value.items,excluded:value.excluded}))}catch{}}
 function update(owner,field,change) {
  if(!owner||snapshot.owner!==owner)return false
  const value=typeof change==='function'?change(snapshot[field]):change
  snapshot={owner,...normalize({...snapshot,[field]:value})};save(snapshot);emit();return true
 }
 return {
  subscribe(listener){listeners.add(listener);return()=>listeners.delete(listener)},
  getSnapshot:()=>snapshot,
  setOwner(owner){if(snapshot.owner===owner)return;snapshot={owner,...(owner?read(owner):empty())};emit()},
  refresh(){if(!snapshot.owner)return;snapshot={owner:snapshot.owner,...read(snapshot.owner)};emit()},
  setCart:(owner,change)=>update(owner,'items',change),
  setExcluded:(owner,change)=>update(owner,'excluded',change)
 }
}
