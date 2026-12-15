export const WISHLIST_METADATA_KEY = 'sereine_wishlist'
export const GUEST_WISHLIST_KEY = 'sereine:wish:guest'

export function normalizeWishlist(value) {
  if (!Array.isArray(value)) return []
  return [...new Set(value.flatMap(value => {
    if (typeof value !== 'number' && !(typeof value === 'string' && /^\d+$/.test(value.trim()))) return []
    const id = Number(value)
    return Number.isSafeInteger(id) && id > 0 ? [id] : []
  }))]
}

export function applyWishlistChange(ids, {id, saved}) {
  const current = normalizeWishlist(ids).filter(value => value !== id)
  return saved ? [...current, id] : current
}

// Account data stays in memory; the guest storage adapter is never used for an account.
export function createWishlistStore({readGuest, writeGuest, account, notice = () => {}, changed = () => {}}) {
  let context = null, productIds = null
  let snapshot = {owner: null, ids: [], loading: true, saving: false, error: ''}
  const listeners = new Set()
  const clean = ids => normalizeWishlist(ids).filter(id => productIds === null || productIds.has(id))
  const current = ctx => context === ctx
  function publish() {
    if (!context) return
    const ids = context.pending.reduce(applyWishlistChange, context.confirmed)
    snapshot = {
      owner: context.owner,
      ids: productIds === null ? [] : clean(ids),
      loading: !context.ready || productIds === null,
      saving: context.pending.length > 0,
      error: context.error
    }
    listeners.forEach(listener => listener())
  }
  async function refresh() {
    const ctx = context
    if (!ctx || ctx.owner === null || ctx.pending.length) return
    const request = ++ctx.request
    ctx.ready = false
    ctx.error = ''
    publish()
    try {
      const ids = ctx.owner === 'guest' ? readGuest() : await account.read(ctx.owner)
      if (!current(ctx) || ctx.request !== request) return
      ctx.confirmed = clean(ids)
      ctx.ready = true
      if (ctx.owner === 'guest') writeGuest(ctx.confirmed)
    } catch {
      if (!current(ctx) || ctx.request !== request) return
      ctx.error = 'Your wishlist could not be loaded. Please try again.'
    }
    publish()
  }
  async function drain(ctx) {
    while (current(ctx) && ctx.pending.length) {
      const operation = ctx.pending[0]
      try {
        const ids = await account.apply(ctx.owner, operation, [...productIds], () => current(ctx))
        if (!current(ctx)) return false
        ctx.confirmed = clean(ids)
        ctx.pending.shift()
        ctx.error = ''
        publish()
        changed(ctx.owner)
        if (!ctx.pending.length) notice(operation.saved ? 'Saved to wishlist' : 'Removed from wishlist')
      } catch {
        if (!current(ctx)) return false
        ctx.pending = []
        ctx.error = 'Your wishlist change could not be saved. Please try again.'
        publish()
        notice(ctx.error)
        return false
      }
    }
    return true
  }
  return {
    subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener) },
    getSnapshot() { return snapshot },
    setProducts(products) {
      productIds = new Set(products.filter(p => p.active !== false).map(p => Number(p.id)))
      if (!context) return
      context.confirmed = clean(context.confirmed)
      if (context.owner === 'guest' && context.ready) writeGuest(context.confirmed)
      publish()
    },
    setOwner(owner) {
      if (context?.owner === owner) return
      context = {owner, confirmed: [], pending: [], ready: false, error: '', request: 0, job: null}
      publish()
      return refresh()
    },
    refresh,
    toggle(value) {
      const ctx = context, id = normalizeWishlist([value])[0]
      if (!ctx?.ready || productIds === null) {
        notice('Please wait for your wishlist to load.')
        return Promise.resolve(false)
      }
      if (!productIds.has(id)) return Promise.resolve(false)
      const operation = {id, saved: !snapshot.ids.includes(id)}
      ctx.error = ''
      if (ctx.owner === 'guest') {
        ctx.confirmed = clean(applyWishlistChange(ctx.confirmed, operation))
        writeGuest(ctx.confirmed)
        publish()
        notice(operation.saved ? 'Saved to wishlist' : 'Removed from wishlist')
        return Promise.resolve(true)
      }
      ctx.pending.push(operation)
      publish()
      if (!ctx.job) ctx.job = drain(ctx).finally(() => { ctx.job = null })
      return ctx.job
    }
  }
}
