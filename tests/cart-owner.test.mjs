import test from 'node:test'
import assert from 'node:assert/strict'
import {cartKey,createCartStore} from '../src/cart-store.js'
const memory=()=>{const data=new Map();return {getItem:k=>data.get(k)||null,setItem:(k,v)=>data.set(k,v)}}
test('account A, account B and guest keep separate carts and checkout selections',()=>{
 const storage=memory(),s=createCartStore(storage)
 s.setOwner('A');s.setCart('A',{12:3});s.setExcluded('A',[12])
 s.setOwner(null);assert.deepEqual(s.getSnapshot().items,{})
 s.setOwner('B');assert.deepEqual(s.getSnapshot().items,{});assert.deepEqual(s.getSnapshot().excluded,[])
 s.setCart('B',{24:1});s.setOwner('guest');assert.deepEqual(s.getSnapshot().items,{})
 s.setCart('guest',{99:2});s.setOwner('A');assert.deepEqual(s.getSnapshot().items,{12:3});assert.deepEqual(s.getSnapshot().excluded,[12])
 const reload=createCartStore(storage);reload.setOwner('B');assert.deepEqual(reload.getSnapshot().items,{24:1})
})
test('late callbacks for a previous account cannot mutate the active account',()=>{
 const s=createCartStore(memory());s.setOwner('A');s.setCart('A',{1:1});s.setOwner('B')
 let called=false;assert.equal(s.setCart('A',()=>{called=true;return {1:20}}),false)
 assert.equal(s.setExcluded('A',[1]),false);assert.equal(called,false);assert.deepEqual(s.getSnapshot().items,{})
})
test('ownerless legacy data is preserved but never assigned to a Google login or guest',()=>{
 const storage=memory();storage.setItem('sereine:cart',JSON.stringify({8:4}));storage.setItem('sereine:cart-excluded','[8]')
 const s=createCartStore(storage);for(const owner of ['google-account','guest']){s.setOwner(owner);assert.deepEqual(s.getSnapshot().items,{});assert.deepEqual(s.getSnapshot().excluded,[])}
 assert.equal(storage.getItem('sereine:cart'),'{"8":4}')
})
test('refresh reads only the active owner, malformed storage is normalized and unavailable storage stays usable',()=>{
 const storage=memory(),s=createCartStore(storage);s.setOwner('A');storage.setItem(cartKey('A'),JSON.stringify({items:{1:1000,2:-1,x:2},excluded:[1,'x',1,-3]}));s.refresh()
 assert.deepEqual(s.getSnapshot().items,{1:99});assert.deepEqual(s.getSnapshot().excluded,[1])
 const blocked=createCartStore({getItem(){throw Error()},setItem(){throw Error()}});blocked.setOwner('B');assert.equal(blocked.setCart('B',{7:2}),true);assert.deepEqual(blocked.getSnapshot().items,{7:2})
})

test('checkout and Buy now intents cannot be reused by another account; guests can continue their explicit purchase after sign-in',async()=>{
 const {writePurchaseIntent,readPurchaseIntent}=await import('../src/purchase-selection.js')
 const storage=memory(),id=url=>new URL(url,'https://example.test').searchParams.get('purchase')
 for(const source of ['cart','buy_now']){
  const key=id(writePurchaseIntent(storage,{12:1},source,'A'))
  assert.equal(readPurchaseIntent(storage,key,'B'),null)
  assert.deepEqual(readPurchaseIntent(storage,key,'A').items,{12:1})
 }
 const key=id(writePurchaseIntent(storage,{12:1},'buy_now','guest'))
 assert.equal(readPurchaseIntent(storage,key,'A').owner,'A');assert.equal(readPurchaseIntent(storage,key,'B'),null)
})
