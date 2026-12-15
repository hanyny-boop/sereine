import {createContext,useCallback,useEffect,useMemo,useSyncExternalStore} from 'react'
import {cartKey,createCartStore} from './cart-store.js'
export const PurchaseOwnerContext=createContext('guest')
const EMPTY_CART=Object.freeze({}),EMPTY_SELECTION=Object.freeze([])
export default function useCart({user,authReady}) {
 const store=useMemo(()=>{let storage;try{storage=window.localStorage}catch{}return createCartStore(storage)},[])
 const snapshot=useSyncExternalStore(store.subscribe,store.getSnapshot,store.getSnapshot)
 const owner=authReady?(user?.id||'guest'):null
 useEffect(()=>{store.setOwner(owner)},[store,owner])
 useEffect(()=>{
  const refresh=e=>{if(e.key===null||e.key===cartKey(store.getSnapshot().owner))store.refresh()}
  window.addEventListener('storage',refresh);return()=>window.removeEventListener('storage',refresh)
 },[store])
 const setCart=useCallback(change=>store.setCart(owner,change),[store,owner])
 const setExcluded=useCallback(change=>store.setExcluded(owner,change),[store,owner])
 const cartReady=Boolean(owner&&snapshot.owner===owner)
 return {cartOwner:owner,cartReady,cart:cartReady?snapshot.items:EMPTY_CART,excluded:cartReady?snapshot.excluded:EMPTY_SELECTION,setCart,setExcluded}
}
