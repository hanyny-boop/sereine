import test from 'node:test'
import assert from 'node:assert/strict'
import {validateCustomer,cartAfterPayment,normalizeCart} from '../src/commerce-utils.js'

const valid={name:'Test Customer',phone:'0912 345 678',email:'customer@example.test',address:'123 Example Street, Ward 1, Ho Chi Minh City'}
test('checkout validates empty and malformed fields individually',()=>{
  assert.deepEqual(Object.keys(validateCustomer({})),['name','phone','address'])
  assert.deepEqual(validateCustomer(valid),{})
  assert.deepEqual(validateCustomer({...valid,phone:'+84 912 345 678'}),{})
  for(const phone of ['1','0000000000','09123456789','abcd'])assert.ok(validateCustomer({...valid,phone}).phone)
  assert.ok(validateCustomer({...valid,email:'a@b'}).email)
  assert.ok(validateCustomer({...valid,address:'Street'}).address)
})
test('payment removes only purchased quantities and preserves later additions',()=>{
  const cart={100001:4,100002:1,100003:2}
  const result=cartAfterPayment(cart,[{product_id:100001,quantity:2},{product_id:100002,quantity:1}])
  assert.deepEqual(result,{100001:2,100003:2})
  assert.deepEqual(cart,{100001:4,100002:1,100003:2})
  assert.deepEqual(cartAfterPayment(cart,[]),cart)
  assert.deepEqual(cartAfterPayment({},[{product_id:100001,quantity:2}]),{})
})
test('persisted cart rejects corrupted values and enforces quantity limits',()=>{
  assert.deepEqual(normalizeCart(null),{})
  assert.deepEqual(normalizeCart([]),{})
  assert.deepEqual(normalizeCart({100001:150,100002:-1,100003:1.5,100004:'2',bad:3,100005:2}),{100001:99,100005:2})
})
