import test from 'node:test'
import assert from 'node:assert/strict'
import {watchVisibleReplies} from '../src/support-chat-read.js'

function fixture(){
 const calls=[],listeners=new Map()
 const doc={visibilityState:'visible',addEventListener:(name,fn)=>listeners.set(name,fn),removeEventListener:name=>listeners.delete(name)}
 const markers=[{dataset:{replyId:'8'},getBoundingClientRect:()=>({top:40,bottom:50,left:10,right:90,width:80,height:10})},
  {dataset:{replyId:'9'},getBoundingClientRect:()=>({top:180,bottom:190,left:10,right:90,width:80,height:10})}]
 const container={querySelectorAll:()=>markers,getBoundingClientRect:()=>({top:0,bottom:100,left:0,right:100})}
 let callback,disconnected=false
 class Observer{constructor(cb,options){callback=cb;assert.equal(options.root,container)}observe(){}disconnect(){disconnected=true}}
 const stop=watchVisibleReplies(container,{onRead:id=>calls.push(id),documentTarget:doc,Observer})
 const emit=(id,ratio=1)=>callback([{target:markers.find(m=>m.dataset.replyId===String(id)),isIntersecting:ratio>0,intersectionRatio:ratio}])
 return{calls,doc,emit,stop,listeners,disconnected:()=>disconnected}
}

test('loading replies and clipped endings do not mark customer history read',()=>{
 const f=fixture()
 assert.deepEqual(f.calls,[])
 f.emit(8,0);f.emit(8,0.5);assert.deepEqual(f.calls,[])
 f.emit(8);assert.deepEqual(f.calls,[8])
 f.stop()
})
test('background tabs and closed chats do not mark unread replies read',()=>{
 const f=fixture();f.doc.visibilityState='hidden';f.emit(8)
 assert.deepEqual(f.calls,[])
 f.doc.visibilityState='visible';f.listeners.get('visibilitychange')()
 assert.deepEqual(f.calls,[8],'Only the visible ending is acknowledged when returning')
 f.stop();f.emit(9)
 assert.deepEqual(f.calls,[8]);assert.equal(f.listeners.size,0);assert.equal(f.disconnected(),true)
})
test('unsupported visibility observation keeps customer history unread',()=>{
 let read=false
 const stop=watchVisibleReplies(null,{Observer:null,onRead:()=>{read=true}})
 stop();assert.equal(read,false)
})
