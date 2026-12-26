import {stateOf,append,problem} from './db.js'
import {applyBall,draw,ended,nextInnings,pointsFor,buckets,predictionTarget,toEvent} from './scoring.js'

export async function predict(db,userId,input) {
  return db.transaction(async tx=>{
    const {state}=await stateOf(tx,true)
    const target=predictionTarget(state)
    if(input.innings!==target.innings || input.over!==target.over ||
       (input.cycle != null && input.cycle!==target.cycle)) throw problem(409,'That over is locked. Pick the next one.')
    const {rows}=await tx.query(`INSERT INTO predictions(match_id,cycle,innings,over_no,user_id,bucket)
      VALUES ('demo',$1,$2,$3,$4,$5) ON CONFLICT DO NOTHING RETURNING bucket`,
      [target.cycle,target.innings,target.over,userId,input.bucket])
    if(!rows.length)throw problem(409,'You already picked this over.')
    return {...target,bucket:input.bucket}
  })
}
export async function settle(tx,s,complete) {
  if (complete) {
    const points=buckets.map(b=>pointsFor(b,s.overRuns))
    await tx.query(`UPDATE predictions SET points=CASE bucket WHEN '0-5' THEN $4::smallint
      WHEN '6-10' THEN $5::smallint ELSE $6::smallint END
      WHERE match_id='demo' AND cycle=$1 AND innings=$2 AND over_no=$3 AND points IS NULL AND NOT void`,
      [s.cycle,s.innings,s.over,...points])
  }
  // A short chase, or an all-out, can leave the current and a future pick unsettled.
  if (ended(s)) await tx.query(`UPDATE predictions SET void=true WHERE match_id='demo'
    AND cycle=$1 AND innings=$2 AND points IS NULL AND NOT void`,[s.cycle,s.innings])
}
export async function rankings(db) {
  const {rows}=await db.query(`SELECT users.id, users.name, SUM(p.points)::integer AS points,
    COUNT(*)::integer AS picks, COUNT(*) FILTER (WHERE points=10)::integer AS exact
    FROM predictions p JOIN users ON p.user_id=users.id WHERE p.match_id='demo'
    AND points IS NOT NULL GROUP BY users.id ORDER BY points DESC, exact DESC, users.id`)
  return rows.map((row,i)=>({...row,rank:i+1}))
}
export function simulator(db, publish, {now=Date.now,random=Math.random,interval=2500}={}) {
  let timeout,stopped=true,tail=Promise.resolve()
  // Serialize timer and admin writes through publication. The row lock also
  // prevents two overlapping deployments from both claiming the same tick.
  function tick(force=false,fixed) {
    const work=tail.then(async()=>{
      const result=await db.transaction(async tx=>{
        const {state,next_due_at}=await stateOf(tx,true)
        const createdAtMs=now()
        if(!force && Number(next_due_at)>createdAtMs)return {due:Number(next_due_at)}
        const s=ended(state)?nextInnings(state):state
        const b=applyBall(s,fixed??draw(s,random))
        const due=createdAtMs+interval
        await append(tx,b,createdAtMs,due)
        const update=b.complete || ended(b.after)
        if(update)await settle(tx,b.after,b.complete)
        return {due,ball:toEvent({...b,createdAtMs}),update}
      })
      if(result.ball) {
        publish(result.ball)
        if(result.update)rankings(db).then(leaderboard=>publish({type:'leaderboard',leaderboard})).catch(log)
      }
      return result
    })
    tail=work.catch(()=>{})
    return work
  }
  async function loop() {
    let delay=500
    try {delay=(await tick()).due-now()}catch(err){log(err)}
    if(!stopped)timeout=setTimeout(loop,Math.max(10,delay))
  }
  return {tick,start(){if(stopped){stopped=false;void loop()}},stop(){stopped=true;clearTimeout(timeout);return tail}}
}
function log(err){console.error('Clock or rank update failed',err.code||err.name)}
