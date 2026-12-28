import {readFile} from 'node:fs/promises'
import pg from 'pg'
import {initial, toEvent} from './scoring.js'

export async function database(url=process.env.DATABASE_URL, dir='data/local-pg') {
  let db
  if (url) {
    const pool=new pg.Pool({connectionString:url,max:8,connectionTimeoutMillis:5000,idleTimeoutMillis:30000})
    pool.on('error', e=>console.error('Idle database connection',e.code))
    db={
      query:(sql,args)=>pool.query(sql,args), exec:sql=>pool.query(sql), close:()=>pool.end(),
      async transaction(fn) {
        const client=await pool.connect()
        try {
          await client.query('BEGIN')
          const result=await fn(client)
          await client.query('COMMIT')
          return result
        } catch (e) {
          await client.query('ROLLBACK').catch(()=>{})
          throw e
        } finally {client.release()}
      }
    }
  } else {
    if(dir!=='memory://')await (await import('node:fs/promises')).mkdir(dir,{recursive:true})
    const {PGlite}=await import('@electric-sql/pglite')
    db=new PGlite(dir)
  }
  try {
    await db.exec(await readFile(new URL('./schema.sql',import.meta.url),'utf8'))
    await db.query("INSERT INTO matches VALUES ('demo',$1,0) ON CONFLICT DO NOTHING",[JSON.stringify(initial())])
    return db
  } catch (err) {
    await db.close().catch(()=>{})
    throw err
  }
}
export async function stateOf(db,locked=false) {
  const {rows}=await db.query("SELECT * FROM matches WHERE id='demo'"+(locked?' FOR UPDATE':''))
  return rows[0]
}
export async function append(tx,b,createdAtMs,due) {
  const s=b.after
  await tx.query(`INSERT INTO balls(match_id,seq,cycle,innings,over_no,batter,bat_runs,extra,
    wicket,runs,wickets,legal_balls,striker,partner,free_hit,first_runs,first_wickets,first_legal,created_ms)
    VALUES('demo',$1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18)`,
    [s.lastSeq,s.cycle,s.innings,s.over,b.batter,b.batRuns,b.extraType,b.wicket,s.runs,
      s.wickets,s.legalBalls,s.striker,s.partner,s.freeHit,s.first?.runs??null,
      s.first?.wickets??null,s.first?.legalBalls??null,createdAtMs])
  await tx.query("UPDATE matches SET state=$1,next_due_at=$2 WHERE id='demo'",[JSON.stringify(s),due])
}
export function decode(row) {
  const first=row.first_runs===null?null:{runs:row.first_runs,wickets:row.first_wickets,legalBalls:row.first_legal}
  return toEvent({after:{cycle:row.cycle,innings:row.innings,over:row.over_no,lastSeq:row.seq,
    runs:row.runs,wickets:row.wickets,legalBalls:row.legal_balls,striker:row.striker,partner:row.partner,
    freeHit:row.free_hit,first}, batter:row.batter,batRuns:row.bat_runs,wicket:row.wicket,
    extraType:row.extra,createdAtMs:Number(row.created_ms),commentary:row.line,source:row.source})
}
export async function history(db,since,through,cycle=null) {
  const {rows}=await db.query(`SELECT * FROM balls WHERE match_id='demo'
    AND seq>$1 AND seq<=$2 ${cycle===null?'':'AND cycle=$3'} ORDER BY seq`,
    cycle===null?[since,through]:[since,through,cycle])
  return rows.map(decode)
}
export const problem = (status,message)=>Object.assign(new Error(message),{status})


export function canUseTemporaryStorage(env=process.env,now=Date.now()) {
  return Boolean(env.RENDER && env.DATABASE_URL && now>=Date.parse(env.DEMO_FALLBACK_AFTER))
}

export async function openStorage(primary=database, env=process.env, path) {
  try { return await primary() }
  catch(error) {
    if(!canUseTemporaryStorage(env))throw error
    console.warn('Managed demo storage unavailable after expiry. Starting a separate practice session.')
    const {temporaryStore}=await import('./temporary.js')
    return temporaryStore(path)
  }
}
