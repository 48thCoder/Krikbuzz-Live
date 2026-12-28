// Opt-in, single-process practice store for the demo *only* after the managed
// database expires. No production rows, credentials or tokens are copied.
import { DatabaseSync } from 'node:sqlite'
import { readFile, mkdir } from 'node:fs/promises'
import { dirname } from 'node:path'
import { initial } from './scoring.js'

export async function temporaryStore(path='data/practice.sqlite') {
  if(path!==':memory:')await mkdir(dirname(path),{recursive:true})
  const sqlite=new DatabaseSync(path)
  sqlite.exec('PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL;')

  // Only transform our static DDL and parameterized statement text. Values,
  // including chat and account input, are bound separately by the driver.
  const schema=await readFile(new URL('./schema.sql',import.meta.url),'utf8')
  sqlite.exec(schema
    .replace('integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY','INTEGER PRIMARY KEY')
    .replace(' WITH (fillfactor=75)','')
    .replace('state jsonb','state text'))
  function query(sql,values=[]){
    const statement=sqlite.prepare(sql
      .replace(/::(integer|smallint|float8)/g,'')
      .replace(/ FOR UPDATE( SKIP LOCKED)?/g,''))
    const params=Object.fromEntries(values.map((v,i)=>['$'+(i+1),typeof v==='boolean'?Number(v):v]))
    const rows=statement.all(params).map(row=>{
      const result={...row}
      if(result.state)result.state=JSON.parse(result.state)
      for(const key of ['wicket','free_hit','void'])if(key in result)result[key]=!!result[key]
      return result
    })
    return {rows}
  }
  query("INSERT INTO matches VALUES ('demo',$1,0) ON CONFLICT DO NOTHING",[JSON.stringify(initial())])
  // SQLite has a single writer. Reserve the entire transaction across awaits,
  // so even a read cannot see another request's uncommitted changes.
  let tail=Promise.resolve()
  function serial(work){
    const result=tail.then(work)
    tail=result.catch(()=>{})
    return result
  }
  return {
    temporary:true,
    query:(...args)=>serial(()=>query(...args)),
    transaction:fn=>serial(async()=>{
      sqlite.exec('BEGIN IMMEDIATE')
      try{
        const result=await fn({query})
        sqlite.exec('COMMIT')
        return result
      }catch(error){
        sqlite.exec('ROLLBACK')
        throw error
      }
    }),
    close:()=>serial(()=>sqlite.close())
  }
}
