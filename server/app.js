import express from 'express'
import {createServer} from 'node:http'
import {once} from 'node:events'
import {z} from 'zod'
import {hub,cursor} from './hub.js'
import {auth,validate,rollingWindow,seedFan} from './auth.js'
import {stateOf,history,problem} from './db.js'
import {teams,summary,predictionTarget,buckets,oversLimit} from './scoring.js'
import {simulator,predict,rankings} from './simulator.js'
import {answer,moderate,startCommentary} from './ai.js'

const predictionBody=z.object({cycle:z.number().int().positive().optional(),
  innings:z.number().int().min(1).max(2),over:z.number().int().min(1).max(oversLimit),bucket:z.enum(buckets)})
const chatBody=z.object({text:z.string().trim().min(1).max(280)})
const askBody=z.object({question:z.string().trim().min(1).max(250)})
const root='/api/matches/:id'

export async function matchServer({db,secret,ai,clock=Date.now,active=true}) {
  await seedFan(db)
  const app=express()
  const http=createServer(app)
  const room=hub(http,db)
  const sim=simulator(db,room.publish,{now:clock})
  const canChat=rollingWindow(5,10000,clock)
  const canAsk=rollingWindow(12,30000,clock)
  const canSimulate=rollingWindow(5,10000,clock)
  app.disable('x-powered-by')
  if(process.env.RENDER)app.set('trust proxy',1)
  app.use((req,res,next)=>{
    res.set('Content-Security-Policy',"default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; connect-src 'self' wss: ws:; frame-ancestors 'none'; object-src 'none'; base-uri 'none'")
    res.set('X-Content-Type-Options','nosniff')
    res.set('Referrer-Policy','no-referrer')
    if(req.path.startsWith('/api/'))res.set('Cache-Control','no-store')
    next()
  })
  app.use(express.json({limit:'16kb'}))
  const login=auth(app,db,secret)
  app.get('/api/health',(_req,res)=>res.json({status:'ok'}))
  app.get('/api/matches',async(_req,res)=>{
    const {state:s}=await stateOf(db)
    const recentBalls=await history(db,0,s.lastSeq,s.cycle)
    res.json({matches:[{id:'demo',teams,oversLimit,cycle:s.cycle,innings:s.innings,
      lastSeq:s.lastSeq,score:summary(s),recentBalls,nextPrediction:predictionTarget(s),
      ai:ai.name,temporary:!!db.temporary,viewers:room.viewers()}]})
  })
  app.use(root,(req,_res,next)=>req.params.id==='demo'?next():next(problem(404,'Match not found.')))
  app.get(root+'/balls',async(req,res)=>{
    let after=cursor(req.query.since??'0')
    const high=(await stateOf(db)).state.lastSeq
    res.type('json')
    res.write('{"balls":[')
    let comma=false
    while(after<high&&!res.destroyed) {
      const events=await history(db,after,Math.min(after+256,high))
      if(!events.length)throw new Error('Incomplete history')
      const chunk=JSON.stringify(events).slice(1,-1)
      if(!res.write((comma?',':'')+chunk)){
        const controller=new AbortController()
        const stop=()=>controller.abort()
        res.on('close',stop)
        try{await once(res,'drain',{signal:controller.signal})}finally{res.off('close',stop)}
      }
      comma=true
      after=events.at(-1).seq
    }
    res.end(']}')
  })
  app.post(root+'/predictions',login,async(req,res)=>{
    const pick=await predict(db,req.user.id,validate(predictionBody,req.body))
    res.json({prediction:pick})
  })
  app.get(root+'/predictions',login,async(req,res)=>{
    const {rows}=await db.query(`SELECT cycle,innings,over_no AS "over",bucket,points,void
      FROM predictions WHERE match_id='demo' AND user_id=$1
      ORDER BY cycle DESC, innings DESC,over_no DESC LIMIT 20`,[req.user.id])
    res.json({predictions:rows})
  })
  app.get(root+'/leaderboard',async(_req,res)=>res.json({leaderboard:await rankings(db)}))
  app.get(root+'/chat',async(_req,res)=>{
    const {rows}=await db.query(`SELECT c.id, u.name, c.user_id AS "userId", c.body AS text,
      c.created_ms::float8 AS "createdAtMs" FROM chat c JOIN users u ON u.id=c.user_id
      WHERE match_id='demo' ORDER BY c.id DESC LIMIT 60`)
    res.json({messages:rows.reverse()})
  })
  app.post(root+'/chat',login,async(req,res)=>{
    const {text}=validate(chatBody,req.body)
    canChat(req.user.id)
    if(!await moderate(ai,text))throw problem(422,'Keep it friendly. Your message was blocked.')
    const createdAtMs=clock()
    const {rows}=await db.query(`INSERT INTO chat(match_id,user_id,body,created_ms)
      VALUES ('demo',$1,$2,$3) RETURNING id`,[req.user.id,text,createdAtMs])
    const message={id:rows[0].id,name:req.user.name,userId:req.user.id,text,createdAtMs}
    room.publish({type:'chat',matchId:'demo',...message})
    res.json({message})
  })
  app.post(root+'/ask',login,async(req,res)=>{
    const {question}=validate(askBody,req.body)
    canAsk(req.user.id)
    const {state:s}=await stateOf(db)
    const balls=await history(db,0,s.lastSeq,s.cycle)
    res.json({answer:await answer(ai,question,s,balls)})
  })
  app.post(root+'/simulate',login,async(req,res)=>{
    if(req.user.role!=='admin')throw problem(403,'Admin access required.')
    canSimulate(req.user.id)
    res.json({ball:(await sim.tick(true)).ball})
  })
  app.use('/api',(_req,_res,next)=>next(problem(404,'Route not found.')))
  app.use(express.static('client/dist'))
  app.use((err,_req,res,_next)=>{
    if(res.headersSent)return res.destroy()
    if(err.seconds)res.set('Retry-After',String(err.seconds))
    if(err.type==='entity.parse.failed')return res.status(400).json({error:'Invalid JSON.'})
    if(!err.status)console.error('API request failed',err.code||err.name)
    res.status(err.status||500).json({error:err.status?err.message:'Something went wrong. Please retry.'})
  })
  const commentary=active?startCommentary(db,ai,room.publish):null
  if(active)sim.start()
  return {http,sim,room,async close(){
    room.close()
    await Promise.all([new Promise(r=>http.close(r)),sim.stop(),commentary?.stop()])
    await db.close()
    await ai.dispose?.()
  }}
}
