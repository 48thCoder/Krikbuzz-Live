import 'dotenv/config'
import {randomBytes} from 'node:crypto'
import {openStorage,canUseTemporaryStorage} from './db.js'
import {createModel} from './model.js'
import {matchServer} from './app.js'

if(process.env.RENDER&&(!process.env.DATABASE_URL||!process.env.JWT_SECRET)){
  throw Error('Configure DATABASE_URL and JWT_SECRET on Render.')
}
const secret=process.env.JWT_SECRET||randomBytes(32).toString('hex')
if(secret.length<32)throw Error('JWT_SECRET must contain at least 32 characters.')
const [db,ai]=await Promise.all([openStorage(),createModel()])
const app=await matchServer({db,secret,ai})
const port=Number(process.env.PORT||3000)
app.http.listen(port,'0.0.0.0',()=>console.log('Krikbuzz listening on',port,'with',ai.name))
let consecutiveFailures=0
const metrics=setInterval(async()=>{
  try {
    const {rows}=await db.query(`SELECT max(seq) AS seq,
      (SELECT count(*) FROM balls WHERE match_id='demo' AND line IS NULL) AS pending,
      (SELECT created_ms FROM balls WHERE match_id='demo' ORDER BY seq DESC LIMIT 1) AS latest
      FROM balls WHERE match_id='demo'`)
    consecutiveFailures=0
    console.log({seq:rows[0].seq,ageMs:Date.now()-Number(rows[0].latest),
      pending:Number(rows[0].pending),viewers:app.room.viewers()})
  }catch(e){
    console.error('Metrics failed',e.code)
    // If expiry happens while the service is awake, let the supervisor restart
    // it after consecutive failures. Boot always attempts the primary first.
    if(!db.temporary && canUseTemporaryStorage() && ++consecutiveFailures>=2){
      process.exitCode=1
      await stop()
    }
  }
},60000)
async function stop() {
  clearInterval(metrics)
  await app.close()
}
process.once('SIGINT',stop)
process.once('SIGTERM',stop)
