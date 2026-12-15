import test from 'node:test'
import assert from 'node:assert/strict'
import {chatlingViewport,watchChatlingViewport} from '../src/chatling-viewport.js'

test('chat and launcher stay inside visible viewport during pinch zoom and panning',()=>{
 for(const scale of [1,1.25,1.5,2,3])for(const left of [0,48.3,220.6]){
  const v={width:1400/scale,height:900/scale,left,top:97.25,layoutWidth:1400}
  const b=chatlingViewport(v)
  assert.ok(b.width<=380&&b.height<=560)
  assert.ok(b.left>=v.left&&b.top>=v.top)
  assert.ok(b.left+b.width<=v.left+v.width+1)
  assert.ok(b.top+b.height<=v.top+v.height+1)
  assert.ok(b.launcherLeft+55<=v.left+v.width)
  assert.ok(b.launcherTop+55<=v.top+v.height)
  assert.ok(Number.isInteger(b.width)&&Number.isInteger(b.height))
 }
})
test('mobile composer area follows the keyboard viewport, including its offset',()=>{
 for(const width of [320,360,375,390,430]){
  const b=chatlingViewport({width,height:310,left:0,top:165,layoutWidth:width,touch:true})
  assert.deepEqual([b.left,b.top,b.width,b.height],[0,165,width,310])
 }
 const b=chatlingViewport({width:844,height:390,layoutWidth:844})
 assert.ok(b.top>=0&&b.top+b.height<390)
})
test('viewport changes resize the existing frame without reloading and remove listeners on cleanup',()=>{
 const events=new Map(),styles=new Map(),attributes=new Map()
 const target=()=>({addEventListener:(k,fn)=>events.set(k,fn),removeEventListener:(k)=>events.delete(k)})
 const viewport={...target(),width:1200,height:800,offsetLeft:0,offsetTop:0}
 let pending
 const win={...target(),visualViewport:viewport,requestAnimationFrame:fn=>(pending=fn,1),cancelAnimationFrame:()=>{pending=null}}
 const frame={dataset:{},getAttribute:k=>attributes.get(k),style:{setProperty:(k,v)=>styles.set(k,v)},setAttribute:(k,v)=>attributes.set(k,v)}
 const doc={documentElement:{clientWidth:1200},getElementById:id=>id==='chtl-chat-iframe'?frame:null}
 const stop=watchChatlingViewport(win,doc)
 assert.equal(styles.get('--sereine-chat-width'),'380px')
 Object.assign(viewport,{width:310,height:410,offsetLeft:250,offsetTop:70})
 events.get('resize')();events.get('scroll')();pending()
 assert.equal(styles.get('--sereine-chat-width'),'280px')
 assert.equal(styles.get('--sereine-chat-left'),'265px')
 assert.deepEqual([...attributes.keys()],['width','height'])
 assert.equal(frame.dataset.sereineChatLayout,'compact')
 stop();assert.equal(events.size,0)
})

test('desktop zoom keeps a floating panel with usable height and no overflow',()=>{
 const frame=chatlingViewport({width:601.8,height:340.9,left:11.4,top:9.35,layoutWidth:602})
 assert.equal(frame.mobile,false)
 assert.equal(frame.compact,true)
 assert.equal(frame.width,380)
 assert.ok(frame.height>=300)
 assert.ok(frame.left+frame.width<=613.2)
 assert.ok(frame.top+frame.height<=350.25)
 const tiny=chatlingViewport({width:43,height:37,layoutWidth:43})
 assert.ok(tiny.launcherLeft>=0&&tiny.launcherTop>=0)
 assert.ok(tiny.launcherLeft+tiny.launcherSize<=43)
 assert.ok(tiny.launcherTop+tiny.launcherSize<=37)
})
