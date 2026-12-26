import { test } from 'node:test'
import assert from 'node:assert/strict'
import {initial, applyBall, summary, pointsFor, predictionTarget, toEvent} from '../server/scoring.js'

test('scores all eight sample deliveries, rotating strike and tracking free hits', () => {
  let s=initial()
  const deliveries=[{}, {extraType:'wide'}, {batRuns:4}, {wicket:true}, {batRuns:2},
    {extraType:'no-ball',batRuns:2},{batRuns:1},{}]
  const scores=deliveries.map((d,i)=>{
    const result=applyBall(s,d)
    s=result.after
    assert.equal(s.lastSeq,i+1)
    if(i===5) assert.throws(()=>applyBall(s,{wicket:true}))
    return [s.runs,s.wickets,summary(s).overs]
  })
  assert.deepEqual(scores,[[0,0,'0.1'],[1,0,'0.1'],[5,0,'0.2'],[5,1,'0.3'],
    [7,1,'0.4'],[10,1,'0.4'],[11,1,'0.5'],[11,1,'1.0']])
  assert.equal(summary(s).runRate,11)
  assert.equal(s.striker,2)
  assert.equal(s.overRuns,11)
  assert.equal(predictionTarget(s).over,2)
  s=applyBall(s,{extraType:'wide'}).after
  assert.equal(predictionTarget(s).over,3)
  assert.equal(s.overRuns,1)
})
test('target, chase and new cycle preserve final delivery and sequence',()=>{
  let s=initial()
  for (let i=0;i<30;i++) s=applyBall(s,{}).after
  assert.equal(summary(s).finished,true)
  assert.deepEqual(predictionTarget(s),{cycle:1,innings:2,over:1})
  const chase=applyBall(s,{extraType:'wide'})
  assert.equal(toEvent(chase).score.target,1)
  assert.deepEqual(predictionTarget(chase.after),{cycle:2,innings:1,over:1})
  const next=applyBall(chase.after,{})
  assert.deepEqual([next.after.cycle,next.after.lastSeq,next.after.runs],[2,32,0])
})
test('bucket boundaries are inclusive, adjacent picks earn 3',()=>{
  for (const [n,row] of [[5,[10,3,0]],[6,[3,10,3]],[10,[3,10,3]],[11,[0,3,10]]]) {
    assert.deepEqual(['0-5','6-10','11+'].map(b=>pointsFor(b,n)),row)
  }
})
