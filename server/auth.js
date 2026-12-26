import {randomUUID} from 'node:crypto'
import argon2 from 'argon2'
import jwt from 'jsonwebtoken'
import {z} from 'zod'
import {problem} from './db.js'

const credentials=z.object({
  email:z.string().trim().toLowerCase().max(254).email(),
  password:z.string().min(8).max(128)
})
const profile=credentials.extend({name:z.string().trim().min(1).max(40).regex(/^[\p{L}\p{M}\p{N} ._'-]+$/u)})
const claims={issuer:'krikbuzz',audience:'fans'}
const safe='id, name, email, role'
export function validate(schema,body) {
  const result=schema.safeParse(body)
  if(!result.success)throw problem(400,'Check the '+(result.error.issues[0]?.path[0]||'request')+' field.')
  return result.data
}
export function rollingWindow(limit,milliseconds,now=Date.now) {
  const records=new Map()
  let pruneAt=0
  return key=>{
    const at=now()
    if (at>=pruneAt) {
      for(const [id,times] of records)if(times.at(-1)<=at-milliseconds)records.delete(id)
      pruneAt=at+milliseconds
    }
    const times=(records.get(key)||[]).filter(t=>t>at-milliseconds)
    if(times.length>=limit) {
      const seconds=Math.max(1,Math.ceil((times[0]+milliseconds-at)/1000))
      throw Object.assign(problem(429,'Slow down. Try again in '+seconds+'s.'),{seconds})
    }
    times.push(at)
    records.set(key,times)
  }
}
let active=0
async function hashTask(fn) {
  if(active>=3)throw problem(503,'Sign-in is busy. Please try again.')
  active++
  try{return await fn()}finally{active--}
}
export async function register(db,body,role='fan') {
  const {name,email,password}=validate(profile,body)
  const hash=await hashTask(()=>argon2.hash(password,{type:argon2.argon2id,memoryCost:19456,timeCost:2,parallelism:1}))
  const {rows}=await db.query(`INSERT INTO users VALUES ($1,$2,$3,$4,$5)
    ON CONFLICT(email) DO NOTHING RETURNING ${safe}`,[randomUUID(),email,name,hash,role])
  if(!rows.length)throw problem(409,'This email is already in use.')
  return rows[0]
}
export const demo={email:'fan@krikbuzz.example',password:'TryMatch24!',name:'Demo fan'}
export async function seedFan(db) {
  if(!(await db.query('SELECT 1 FROM users WHERE email=$1',[demo.email])).rows.length)
    await register(db,demo).catch(e=>{if(e.status!==409)throw e})
}
export function auth(app,db,secret) {
  const attempt=rollingWindow(30,60000)
  function issue(res,user) {
    const token=jwt.sign({sub:user.id},secret,{...claims,expiresIn:'12h',algorithm:'HS256'})
    res.json({user,token})
  }
  app.post('/api/auth/signup',async(req,res)=>{
    attempt(req.ip)
    issue(res,await register(db,req.body))
  })
  app.post('/api/auth/login',async(req,res)=>{
    attempt(req.ip)
    const {email,password}=validate(credentials,req.body)
    const {rows}=await db.query('SELECT * FROM users WHERE email=$1',[email])
    const {password_hash,...user}=rows[0]||{}
    if(!password_hash || !await hashTask(()=>argon2.verify(password_hash,password)))
      throw problem(401,'Email or password is incorrect.')
    issue(res,user)
  })
  return async (req,_res,next)=>{
    let id
    try {
      const token=req.get('authorization')?.match(/^Bearer (\S+)$/i)?.[1]
      id=jwt.verify(token,secret,{...claims,algorithms:['HS256']}).sub
    } catch { throw problem(401,'Sign in to continue.') }
    const {rows}=await db.query(`SELECT ${safe} FROM users WHERE id=$1`,[id])
    if(!rows.length)throw problem(401,'Please sign in again.')
    req.user=rows[0]
    next()
  }
}
