import test from 'node:test'
import assert from 'node:assert/strict'
import {answerHelp,helpTopics} from '../src/support-faq.js'
import {mergeMessages,chatError,chatRequest} from '../src/support-chat-api.js'
test('FAQ answers give verified steps without invented return or warranty deadlines',()=>{
 assert.equal(helpTopics.filter(t=>t.short).length,4)
 assert.match(answerHelp('Cancel an order').text,/only while.*awaiting store confirmation/)
 assert.match(answerHelp('Warranty help').details.join(' '),/not been confirmed/)
 const configured=answerHelp('Returns & warranty',{policies:{returns:'Approved return terms supplied by the store.'}})
 // A suggested question resolves to its own topic even when its label names related services.
 assert.equal(configured.policy,'returns')
 assert.match(answerHelp('return an item',{policies:{returns:'Approved return terms supplied by the store.'}}).details.join(' '),/Approved return terms/)
 assert.doesNotMatch(answerHelp('Delivery fees',{settings:{hcm_free:false}}).text,/is free/)
 assert.match(answerHelp('payment receipt').details.join(' '),/not a tax invoice/)
})
test('chat refresh merges persisted messages without duplicates or losing older history',()=>{
 assert.deepEqual(mergeMessages([{id:2,body:'two'},{id:1,body:'one'}],[{id:2,body:'two'},{id:3,body:'three'}]).map(m=>m.id),[1,2,3])
})
test('chat failures never produce a fake saved message and provide actionable retry guidance',async()=>{
 await assert.rejects(chatRequest({rpc:async()=>({error:{message:'ADMIN_REQUIRED'}})},'send_support_message'),e=>e.message==='ADMIN_REQUIRED')
 assert.match(chatError({message:'NETWORK'}),/text is kept/)
 assert.match(chatError({message:'MESSAGE_LIMIT'}),/wait a minute/)
})

test('archived messages cannot return through polling, earlier pages or duplicate send responses',()=>{
 const merged=mergeMessages([{id:1},{id:2},{id:4}],[{id:2},{id:3},{id:5}],3)
 assert.deepEqual(merged.map(m=>m.id),[4,5])
 assert.deepEqual(mergeMessages([{id:1},{id:2}],[],2),[])
})

test('four customer-supplied suggestions retain every destination and sandbox payment context',()=>{
 const suggested=helpTopics.filter(t=>t.short)
 assert.deepEqual(suggested[0].links.map(link=>link.to),['/quiz','/rooms','/contact'])
 for(const topic of suggested)assert.equal(answerHelp(topic.label).text,topic.text)
 assert.match(answerHelp(suggested[2].label).details.join(' '),/SePay Sandbox/)
 assert.equal(answerHelp(suggested[3].label).to,'/contact')
})
