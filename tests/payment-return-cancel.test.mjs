import test from 'node:test'
import assert from 'node:assert/strict'
import {cancelReturnedSandboxOrder} from '../src/order-api.js'

const pending = {
  status: 'pending', orderState: 'awaiting_payment', paymentMethod: 'sepay_sandbox',
  paymentMode: 'sepay_sandbox', commerceVersion: 3, isTest: true, revision: 4,
}

test('SePay cancel return sends the verified revision to the owner-only cancellation action', async () => {
  const cancelled = {status: 'cancelled', orderState: 'cancelled'}
  const client = {functions: {async invoke(name, {body}) {
    assert.equal(name, 'order-actions')
    assert.equal(body.id, 'test-order')
    assert.equal(body.action, 'cancel')
    assert.equal(body.record.revision, 4)
    assert.ok(body.record.reason)
    return {data: cancelled}
  }}}
  assert.equal(await cancelReturnedSandboxOrder(client, 'test-order', pending), cancelled)
})

test('SePay cancel return skips paid, closed and non-Sandbox orders', async () => {
  const client = {functions: {invoke() {assert.fail('Must not request cancellation')}}}
  for (const change of [
    {status: 'paid'}, {status: 'cancelled'}, {orderState: 'payment_review'},
    {paymentMethod: 'cod_sandbox'}, {isTest: false}, {revision: undefined},
  ]) {
    assert.equal(await cancelReturnedSandboxOrder(client, 'test-order', {...pending, ...change}), null)
  }
})

test('An unconfirmed cancellation must not show the order as cancelled', async () => {
  const client = {functions: {async invoke() {
    return {data: {status: 'paid', orderState: 'confirmed', cancellationRequested: true}}
  }}}
  await assert.rejects(cancelReturnedSandboxOrder(client, 'test-order', pending), /could not be confirmed/)
})
