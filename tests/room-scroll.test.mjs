import test from 'node:test'
import assert from 'node:assert/strict'
import {roomAtProgress,roomReadingPosition} from '../src/room-scroll.js'

test('forward and reverse scrolling give every room a full reading interval',()=>{
  let current=0
  const forward=[]
  for(const p of [0,.125,.24,.3,.375,.49,.55,.625,.74,.8,.875,.99,1]){
    current=roomAtProgress(p,4,current);forward.push(current)
  }
  assert.deepEqual(forward,[0,0,0,1,1,1,2,2,2,3,3,3,3])
  const reverse=[]
  for(const p of [1,.875,.76,.7,.625,.51,.45,.375,.26,.2,.125,0]){
    current=roomAtProgress(p,4,current);reverse.push(current)
  }
  assert.deepEqual(reverse,[3,3,3,2,2,2,1,1,1,0,0,0])
})
test('arrows land inside each reading interval, never at the section exit',()=>{
  for(let i=0;i<4;i++){
    const p=roomReadingPosition(i,4)
    assert.equal(roomAtProgress(p,4,i),i)
    assert(p>i/4&&p<(i+1)/4)
  }
  assert.equal(roomAtProgress(-1,4,0),0)
  assert.equal(roomAtProgress(2,4,3),3)
  assert.equal(roomAtProgress(.5,1),0)
})
