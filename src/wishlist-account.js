import {WISHLIST_METADATA_KEY, normalizeWishlist, applyWishlistChange} from './wishlist-store.js'

// Bind each operation to its original session token so an account switch cannot
// redirect a pending save into the next user's account.
export function createAccountWishlist({client, url, key, request = fetch}) {
  async function sessionFor(owner) {
    const {data, error} = await client.auth.getSession()
    if (error || data?.session?.user?.id !== owner || !data.session.access_token) throw Error('Account changed')
    return data.session.access_token
  }
  async function userRequest(owner, token, method = 'GET', ids) {
    const response = await request(`${url.replace(/\/$/, '')}/auth/v1/user`, {
      method,
      headers: {apikey: key, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json'},
      ...(method === 'PUT' ? {body: JSON.stringify({data: {[WISHLIST_METADATA_KEY]: ids}})} : {}),
      signal: AbortSignal.timeout(20000)
    })
    if (!response.ok) throw Error('Wishlist request failed')
    const user = await response.json()
    if (user.id !== owner) throw Error('Account changed')
    return normalizeWishlist(user.user_metadata?.[WISHLIST_METADATA_KEY])
  }
  return {
    async read(owner) {
      return userRequest(owner, await sessionFor(owner))
    },
    async apply(owner, operation, productIds, stillCurrent) {
      const token = await sessionFor(owner)
      if (!stillCurrent()) throw Error('Account changed')
      const latest = await userRequest(owner, token)
      if (!stillCurrent()) throw Error('Account changed')
      const allowed = new Set(productIds)
      const ids = applyWishlistChange(latest, operation).filter(id => allowed.has(id))
      return userRequest(owner, token, 'PUT', ids)
    }
  }
}
