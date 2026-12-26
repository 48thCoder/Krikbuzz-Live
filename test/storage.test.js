import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {database,stateOf,history} from '../server/db.js'
import {simulator,rankings,predict,settle} from '../server/simulator.js'
import {register} from '../server/auth.js'

test('transactional picks, scoring once, persistent login and ordered replay after restart',async()=>{
  const dir=await mkdtemp(join(tmpdir(),'krikbuzz-test-'))
  let db=await database('',dir)
  try {
    let time=1740000000000
    const live=[]
    const sim=simulator(db,e=>{if(e.type==='ball')live.push(e)},{now:()=>time})
    const user=await register(db,{name:'Sam',email:'fan@example.org',password:'PracticePick123',role:'admin'})
    assert.equal(user.role,'fan')
    const pick={cycle:1,innings:1,over:1,bucket:'6-10'}
    const race=await Promise.allSettled([predict(db,user.id,pick),predict(db,user.id,pick)])
    assert.equal(race.filter(r=>r.status==='fulfilled').length,1)
    await sim.tick(false,{extraType:'wide'})
    await assert.rejects(predict(db,user.id,pick),/locked/)
    assert.equal((await sim.tick()).ball,undefined)
    for(let i=0;i<6;i++){time+=2500;await sim.tick(false,{batRuns:1})}
    const {state}=await stateOf(db)
    await settle(db,{...state,overRuns:30},true)
    assert.equal((await rankings(db))[0].points,10)
    assert.deepEqual(await history(db,0,7),live)
    await db.close()
    db=await database('',dir)
    assert.equal((await rankings(db))[0].id,user.id)
    assert.equal((await simulator(db,()=>{}).tick(true)).ball.seq,8)
    assert.deepEqual((await history(db,4,8)).map(b=>b.seq),[5,6,7,8])
  } finally { await db.close(); await rm(dir,{recursive:true,force:true}) }
})
