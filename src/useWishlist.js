import {useEffect, useMemo, useRef, useSyncExternalStore} from 'react'
import {createWishlistStore, GUEST_WISHLIST_KEY, normalizeWishlist} from './wishlist-store'
import {createAccountWishlist} from './wishlist-account'

function readGuest() {
  try {
    return normalizeWishlist(JSON.parse(localStorage.getItem(GUEST_WISHLIST_KEY) ?? localStorage.getItem('sereine:wish') ?? '[]'))
  } catch { return [] }
}
function writeGuest(ids) {
  try {
    localStorage.setItem(GUEST_WISHLIST_KEY, JSON.stringify(ids))
    localStorage.removeItem('sereine:wish')
  } catch {}
}

export default function useWishlist({supabase, user, authReady, products, catalogLoading, catalogError, setNotice, url, key}) {
  const channel = useRef(null)
  const store = useMemo(() => createWishlistStore({
    readGuest, writeGuest, notice: setNotice,
    account: createAccountWishlist({client: supabase, url, key}),
    changed: owner => channel.current?.postMessage({owner})
  }), [supabase, url, key, setNotice])
  const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot)
  const owner = !authReady ? null : user?.id || 'guest'
  useEffect(() => {
    if (!catalogLoading && !catalogError) store.setProducts(products)
  }, [store, products, catalogLoading, catalogError])
  useEffect(() => { store.setOwner(owner) }, [store, owner])
  useEffect(() => {
    const refresh = () => { if (document.visibilityState === 'visible') store.refresh() }
    const storage = event => {
      if (store.getSnapshot().owner === 'guest' &&
        (event.key === null || event.key === GUEST_WISHLIST_KEY || event.key === 'sereine:wish')) store.refresh()
    }
    if (typeof BroadcastChannel !== 'undefined') {
      channel.current = new BroadcastChannel('sereine:wishlist')
      channel.current.onmessage = event => {
        if (event.data?.owner === store.getSnapshot().owner) store.refresh()
      }
    }
    window.addEventListener('focus', refresh)
    window.addEventListener('storage', storage)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      channel.current?.close()
      channel.current = null
      window.removeEventListener('focus', refresh)
      window.removeEventListener('storage', storage)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [store])
  const matches = snapshot.owner === owner
  return {
    wish: matches ? snapshot.ids : [],
    wishLoading: !matches || snapshot.loading,
    wishSaving: matches && snapshot.saving,
    wishError: matches ? snapshot.error : '',
    toggleWish: id => {
      if (!matches || !authReady) return setNotice('Please wait for your wishlist to load.')
      return store.toggle(id)
    },
    reloadWish: store.refresh
  }
}
