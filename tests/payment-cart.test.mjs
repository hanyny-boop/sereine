import test from 'node:test'
import assert from 'node:assert/strict'
import {syncPaidOrderCart,paymentSnapshot,hasPaymentSnapshot} from '../src/payment-cart.js'

function fixture(id){
 const entries=new Map(),storage={getItem:key=>entries.get(key)||null,setItem:(key,value)=>entries.set(key,value)}
 let cart={1:3,2:1,3:1},calls=0
 return {options:{orderId:id,payment:{status:'paid',orderState:'confirmed'},storage,session:storage,setCart:change=>{calls++;cart=change(cart)}},cart:()=>cart,calls:()=>calls,storage}
}
test('pending, failed, cancelled, and payment-review orders retain the cart',async()=>{
 for(const [status,orderState] of [['pending','awaiting_details'],['pending','awaiting_payment'],['failed','cancelled'],['paid','payment_review'],['paid','cancelled']]){
  const f=fixture('not-paid-'+status+orderState)
  assert.equal(await syncPaidOrderCart({...f.options,payment:{status,orderState},snapshot:paymentSnapshot({orderId:f.options.orderId},[{product_id:1,quantity:2}])}),false)
  assert.equal(f.calls(),0)
 }
})
test('paid order resumed with itemless navigation state uses the checkout snapshot',async()=>{
 const f=fixture('resumed-order')
 f.storage.setItem('sereine:payment:resumed-order',JSON.stringify({orderId:'resumed-order',items:[{product_id:1,quantity:2},{product_id:2,quantity:1}]}))
 assert.equal(hasPaymentSnapshot(f.storage,'resumed-order'),true)
 assert.equal(await syncPaidOrderCart({...f.options,snapshot:{orderId:'resumed-order',token:'token'}}),true)
 assert.deepEqual(f.cart(),{1:1,3:1})
 await syncPaidOrderCart({...f.options,snapshot:{items:[{product_id:1,quantity:2}]}})
 assert.equal(f.calls(),1,'Revisiting a paid order must not remove new cart additions')
})
test('paid return without browser snapshot retrieves owned order items',async()=>{
 const f=fixture('fresh-tab-order')
 await syncPaidOrderCart({...f.options,loadItems:async()=>[{product_id:1,quantity:3}]})
 assert.deepEqual(f.cart(),{2:1,3:1})
})
test('failed item retrieval is retryable and never marks the cart cleared',async()=>{
 const f=fixture('retry-order')
 await assert.rejects(syncPaidOrderCart({...f.options,loadItems:async()=>null}),/bag could not be updated/)
 assert.equal(f.calls(),0)
 assert.equal(f.storage.getItem('sereine:payment-cleared:retry-order'),null)
 await syncPaidOrderCart({...f.options,loadItems:async()=>[{product_id:2,quantity:1}]})
 assert.deepEqual(f.cart(),{1:3,3:1})
})
test('unmounted payment pages and snapshots for another order cannot clear a cart',async()=>{
 const f=fixture('cancelled-effect')
 await syncPaidOrderCart({...f.options,loadItems:async()=>[{product_id:1,quantity:1}],isCurrent:()=>false})
 assert.equal(f.calls(),0)
 await assert.rejects(syncPaidOrderCart({...f.options,snapshot:{orderId:'different-order',items:[{product_id:1,quantity:1}]}}),/bag could not be updated/)
})
test('persisted completion marker preserves cart after refresh',async()=>{
 const f=fixture('already-cleared')
 f.storage.setItem('sereine:payment-cleared:already-cleared','yes')
 await syncPaidOrderCart({...f.options,loadItems:()=>{throw Error('Should not fetch')}})
 assert.equal(f.calls(),0)
})
