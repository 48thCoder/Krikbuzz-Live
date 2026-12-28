import { WebSocketServer, WebSocket } from 'ws'
import { setTimeout as wait } from 'node:timers/promises'
import { history, stateOf, problem } from './db.js'

export function cursor(value) {
  if(typeof value!=='string'||!/^\d{1,10}$/.test(value)||Number(value)>2147483647)
    throw problem(400,'Use a non-negative sequence number.')
  return Number(value)
}
const limit=1024*1024
export function hub(server,db) {
  const sockets=new WebSocketServer({server,path:'/ws',maxPayload:1024,perMessageDeflate:false})
  const room=new Set()
  function send(peer,{msg,json}) {
    const ws=peer.ws
    if(ws.readyState!==WebSocket.OPEN)return
    if(ws.bufferedAmount>limit)return ws.close(1013,'Slow connection')
    if(msg.type==='ball'){
      if(msg.seq<=peer.last)return
      if(msg.seq!==peer.last+1)return ws.close(1013,'Resume from your last delivery')
      peer.last=msg.seq
    }
    ws.send(json)
  }
  function publish(msg) {
    const data={msg,json:JSON.stringify(msg)}
    for(const peer of room) {
      if(peer.queue) {
        if(peer.queue.length<512)peer.queue.push(data)
        else peer.ws.close(1013,'Replay too slow')
      } else send(peer,data)
    }
  }
  async function replay(peer) {
    const {ws}=peer
    const high=(await stateOf(db)).state.lastSeq
    if(peer.last>high)return ws.close(1008,'Cursor ahead of match')
    while(peer.last<high && ws.readyState===WebSocket.OPEN) {
      const rows=await history(db,peer.last,Math.min(high,peer.last+128))
      if(!rows.length)throw new Error('History unavailable')
      for(const msg of rows){
        while(ws.bufferedAmount>limit/2 && ws.readyState===WebSocket.OPEN)await wait(20)
        if(ws.readyState!==WebSocket.OPEN)return
        send(peer,{msg,json:JSON.stringify(msg)})
      }
    }
    // No await between draining the tail and switching to direct publishing.
    for(const entry of peer.queue)send(peer,entry)
    peer.queue=null
    if(ws.readyState===WebSocket.OPEN)ws.send(JSON.stringify({type:'ready',seq:peer.last,viewers:room.size,temporary:!!db.temporary}))
  }
  sockets.on('connection',(ws,req)=>{
    ws.on('error',()=>ws.terminate())
    let last
    try {
      const params=new URL(req.url,'http://localhost').searchParams
      if(params.get('matchId')!=='demo')throw new Error()
      last=cursor(params.get('since')??'0')
    } catch {return ws.close(1008,'Invalid match or cursor')}
    const peer={ws,last,queue:[],alive:true}
    room.add(peer)
    ws.on('pong',()=>{peer.alive=true})
    ws.on('close',()=>room.delete(peer))
    replay(peer).catch(()=>ws.close(1011,'History unavailable'))
  })
  const heartbeat=setInterval(()=>{
    for(const p of room) {
      if(!p.alive){p.ws.terminate();continue}
      p.alive=false
      p.ws.ping()
    }
    publish({type:'presence',viewers:room.size})
  },15000)
  heartbeat.unref()
  return {publish, viewers:()=>room.size,close(){
    clearInterval(heartbeat)
    for(const p of room)p.ws.terminate()
    sockets.close()
  }}
}
