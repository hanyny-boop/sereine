import test from 'node:test'
import assert from 'node:assert/strict'
import {watchUpdates} from '../src/live-updates.js'
import {adminRequest} from '../src/admin-api.js'

test('admin errors show the server reason, including expired sessions and non-JSON failures', async () => {
  const client = error => ({functions:{invoke:async()=>({error})}})
  await assert.rejects(adminRequest(client({context:new Response(JSON.stringify({error:'Payment must be verified before fulfilment'}),{status:400})}),{}), /Payment must be verified/)
  await assert.rejects(adminRequest(client({context:new Response('gateway',{status:401})}),{}), /session has expired/)
  await assert.rejects(adminRequest(client({message:'Edge Function returned a non-2xx status code'}),{}), /check your connection/)
})

test('live updates refresh, avoid overlapping requests, pause hidden tabs, retry and stop safely', async () => {
  const windowTarget=new EventTarget(), documentTarget=new EventTarget()
  documentTarget.visibilityState='visible'
  let tick,cleared=false,resolve,reject,requests=0,signal
  const values=[],errors=[]
  const watcher=watchUpdates({windowTarget,documentTarget,
    timers:{setInterval:fn=>{tick=fn;return 1},clearInterval:()=>{cleared=true}},
    read:s=>{signal=s;requests++;return new Promise((yes,no)=>{resolve=yes;reject=no})},
    onData:data=>values.push(data),onError:e=>errors.push(e.message)
  })
  let pending=watcher.refresh();await Promise.resolve();assert.equal(requests,1)
  windowTarget.dispatchEvent(new Event('focus'));tick();assert.equal(requests,1)
  resolve(['unconfirmed']);await pending;assert.deepEqual(values,[['unconfirmed']])
  documentTarget.visibilityState='hidden';await tick();assert.equal(requests,1)
  documentTarget.visibilityState='visible';documentTarget.dispatchEvent(new Event('visibilitychange'))
  pending=watcher.refresh();await Promise.resolve();resolve(['shipped']);await pending
  assert.deepEqual(values,[['unconfirmed'],['shipped']])
  pending=tick();await Promise.resolve();reject(Error('offline'));await pending
  assert.deepEqual(errors,['offline']);assert.equal(values.length,2,'Existing orders are not cleared on errors')
  windowTarget.dispatchEvent(new Event('online'));pending=watcher.refresh();await Promise.resolve()
  watcher.stop();assert(signal.aborted);assert(cleared)
  resolve(['delivered']);await pending;assert.equal(values.length,2,'Late response cannot update an old account')
  windowTarget.dispatchEvent(new Event('focus'));await tick();assert.equal(requests,4)
})
