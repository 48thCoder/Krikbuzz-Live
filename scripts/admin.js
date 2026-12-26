import 'dotenv/config'
import {database} from '../server/db.js'
import {register} from '../server/auth.js'
const {ADMIN_EMAIL:email,ADMIN_PASSWORD:password}=process.env
if(!email || !password || password.length<16)throw new Error('Set a new ADMIN_EMAIL and at least 16 characters for ADMIN_PASSWORD.')
const db=await database()
try {
  await register(db,{email,password,name:'Match admin'},'admin')
  console.log('Admin created. Remove the seed settings from your environment.')
} finally {await db.close()}
