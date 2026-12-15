import test from 'node:test'
import assert from 'node:assert/strict'
import {createWishlistStore, normalizeWishlist, applyWishlistChange, WISHLIST_METADATA_KEY} from '../src/wishlist-store.js'
import {createAccountWishlist} from '../src/wishlist-account.js'

const products = [{id: 100001}, {id: 100092}, {id: 100061}]
const deferred = () => {
  let resolve, reject
  const promise = new Promise((a, b) => { resolve = a; reject = b })
  return {promise, resolve, reject}
}
function fixture({guest = [], account: overrides = {}} = {}) {
  let guestIds = guest
  const accounts = new Map([['alice', [100001]], ['bob', [100092]]]), messages = [], saves = []
  const account = {
    read: async owner => accounts.get(owner) || [],
    apply: async (owner, operation, allowed) => {
      const ids = applyWishlistChange(accounts.get(owner), operation).filter(id => allowed.includes(id))
      accounts.set(owner, ids); saves.push(owner)
      return ids
    },
    ...overrides
  }
  const store = createWishlistStore({
    readGuest: () => guestIds,
    writeGuest: ids => { guestIds = ids },
    account, notice: message => messages.push(message)
  })
  store.setProducts(products)
  return {store, accounts, messages, saves, guest: () => guestIds}
}
test('old product ids, duplicates and string ids cannot create phantom counts', async () => {
  const f = fixture({guest: ['100001', 100001, 7, false, null, 'bad', 100092]})
  await f.store.setOwner('guest')
  assert.deepEqual(f.store.getSnapshot().ids, [100001, 100092])
  await f.store.toggle(100001)
  await f.store.toggle(100092)
  assert.deepEqual(f.store.getSnapshot().ids, [])
  assert.deepEqual(f.guest(), [])
  assert.deepEqual(normalizeWishlist({100001: true}), [])
  assert.deepEqual(normalizeWishlist([-1, 0, 1.5, '', true, {}, '100061']), [100061])
})
test('sign in, account switching and sign out keep three wishlists separate', async () => {
  const f = fixture({guest: [100061]})
  await f.store.setOwner('guest')
  assert.deepEqual(f.store.getSnapshot().ids, [100061])
  const signingIn = f.store.setOwner('alice')
  assert.deepEqual(f.store.getSnapshot().ids, [])
  await signingIn
  assert.deepEqual(f.store.getSnapshot().ids, [100001])
  await f.store.toggle(100001)
  assert.deepEqual(f.accounts.get('alice'), [])
  await f.store.setOwner('bob')
  assert.deepEqual(f.store.getSnapshot().ids, [100092])
  await f.store.setOwner('guest')
  assert.deepEqual(f.store.getSnapshot().ids, [100061])
  await f.store.setOwner('alice')
  assert.deepEqual(f.store.getSnapshot().ids, [])
  assert.deepEqual(f.guest(), [100061])
})
test('another device reloads account changes, including removing the final piece', async () => {
  const f = fixture()
  await f.store.setOwner('alice')
  f.accounts.set('alice', [100061])
  await f.store.refresh()
  assert.deepEqual(f.store.getSnapshot().ids, [100061])
  await f.store.toggle(100061)
  await f.store.refresh()
  assert.deepEqual(f.store.getSnapshot().ids, [])
})
test('failed catalogue loading cannot erase stored favourites before products arrive', async () => {
  let saved = [100001], writes = []
  const store = createWishlistStore({readGuest: () => saved, writeGuest: ids => {writes.push(ids); saved = ids}, account: {}})
  await store.setOwner('guest')
  assert.deepEqual(store.getSnapshot().ids, [])
  assert.deepEqual(saved, [100001])
  store.setProducts(products)
  assert.deepEqual(store.getSnapshot().ids, [100001])
  assert(writes.every(ids => ids.includes(100001)))
})
test('a failed account read does not copy guest data or write an empty account list', async () => {
  let writes = 0
  const f = fixture({guest: [100061], account: {read: async () => {throw Error('offline')}, apply: async () => {writes++}}})
  await f.store.setOwner('alice')
  assert(f.store.getSnapshot().error)
  assert.equal(await f.store.toggle(100092), false)
  assert.equal(writes, 0)
  assert.deepEqual(f.guest(), [100061])
})
test('a late read from the previous account is discarded', async () => {
  const slow = deferred()
  const f = fixture({account: {read: owner => owner === 'alice' ? slow.promise : Promise.resolve([100092])}})
  const first = f.store.setOwner('alice')
  await f.store.setOwner('bob')
  slow.resolve([100001]); await first
  assert.equal(f.store.getSnapshot().owner, 'bob')
  assert.deepEqual(f.store.getSnapshot().ids, [100092])
})
test('pending writes never overwrite the next account, and failures roll back the badge', async () => {
  const pending = deferred()
  const f = fixture({account: {apply: () => pending.promise}})
  await f.store.setOwner('alice')
  const write = f.store.toggle(100061)
  assert.deepEqual(f.store.getSnapshot().ids, [100001, 100061])
  await f.store.setOwner('bob')
  pending.resolve([100001, 100061]); await write
  assert.deepEqual(f.store.getSnapshot().ids, [100092])
  const failure = fixture({account: {apply: async () => {throw Error('offline')}}})
  await failure.store.setOwner('alice')
  await failure.store.toggle(100001)
  assert.deepEqual(failure.store.getSnapshot().ids, [100001])
  assert(failure.store.getSnapshot().error)
  assert(!failure.messages.includes('Removed from wishlist'))
})
test('rapid add then remove is serialized and persists the final empty state', async () => {
  const gate = deferred(), saved = []
  let calls = 0
  const f = fixture({account: {
    read: async () => [],
    apply: async (_, operation) => {
      calls++
      if (calls === 1) await gate.promise
      const next = applyWishlistChange(saved, operation); saved.splice(0, saved.length, ...next)
      return [...saved]
    }
  }})
  await f.store.setOwner('alice')
  const adding = f.store.toggle(100061), removing = f.store.toggle(100061)
  assert.deepEqual(f.store.getSnapshot().ids, [])
  gate.resolve(); await Promise.all([adding, removing])
  assert.deepEqual(saved, [])
  assert.equal(calls, 2)
  assert.equal(f.store.getSnapshot().saving, false)
})
test('account requests bind to the original token and update only wishlist metadata', async () => {
  let current = {user: {id: 'alice'}, access_token: 'alice-token'}
  const users = {alice: {id: 'alice', user_metadata: {full_name: 'A', [WISHLIST_METADATA_KEY]: [100001, 999]}}, bob: {id: 'bob', user_metadata: {[WISHLIST_METADATA_KEY]: [100092]}}}
  const writes = []
  const account = createAccountWishlist({
    url: 'https://example.supabase.co', key: 'public-key',
    client: {auth: {getSession: async () => ({data: {session: current}})}},
    request: async (_, init) => {
      const owner = init.headers.Authorization === 'Bearer alice-token' ? 'alice' : 'bob'
      if (init.method === 'PUT') {
        const body = JSON.parse(init.body)
        assert.deepEqual(Object.keys(body.data), [WISHLIST_METADATA_KEY])
        Object.assign(users[owner].user_metadata, body.data); writes.push(owner)
      } else current = {user: {id: 'bob'}, access_token: 'bob-token'}
      return new Response(JSON.stringify(users[owner]), {status: 200})
    }
  })
  const result = await account.apply('alice', {id: 100061, saved: true}, products.map(p => p.id), () => true)
  assert.deepEqual(result, [100001, 100061])
  assert.deepEqual(writes, ['alice'])
  assert.deepEqual(users.bob.user_metadata[WISHLIST_METADATA_KEY], [100092])
  assert.equal(users.alice.user_metadata.full_name, 'A')
  await assert.rejects(account.read('alice'), /Account changed/)
})
