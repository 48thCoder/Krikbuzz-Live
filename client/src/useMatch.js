import {useEffect,useRef,useState} from 'react'

export async function api(path,{token,body}={}) {
  const res=await fetch('/api/'+path,{method:body?'POST':'GET',cache:'no-store',
    headers:{...(token?{Authorization:'Bearer '+token}:{}),...(body?{'Content-Type':'application/json'}:{})},
    body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(15000)})
  const data=await res.json().catch(()=>null)
  if(!res.ok||!data)throw Object.assign(Error(data?.error||'Could not reach the match. Try again.'),{status:res.status})
  return data
}
export const matchPath='matches/demo/'
const storage=new Promise(resolve=>{
  try{
    const req=indexedDB.open('krikbuzz-public',1)
    req.onupgradeneeded=()=>req.result.createObjectStore('score')
    req.onsuccess=()=>resolve(req.result)
    req.onerror=()=>resolve(null)
  }catch{resolve(null)}
})
async function cached() {
  const db=await storage
  if(!db)return
  return new Promise(resolve=>{
    const req=db.transaction('score').objectStore('score').get('demo')
    req.onsuccess=()=>resolve(req.result)
    req.onerror=()=>resolve(null)
  })
}
async function save(match) {
  const db=await storage
  db?.transaction('score','readwrite').objectStore('score').put(match,'demo')
}
export function joinMessages(prev,items){
  return [...new Map([...prev,...items].map(m=>[m.id,m])).values()].sort((a,b)=>a.id-b.id).slice(-60)
}

export function useMatch() {
  const [match,setMatch]=useState(null),[status,setStatus]=useState('Connecting')
  const [messages,setMessages]=useState([]),[leaders,setLeaders]=useState(null)
  const [attempt,retry]=useState(0),[error,setError]=useState('')
  const version=useRef(0)
  useEffect(()=>{
    let closed=false,ws,timer,delay=700,current,watchdog
    const update=m=>{current=m;setMatch(m);save(m).catch(()=>{})}
    const later=()=>{
      clearTimeout(timer)
      if(closed)return
      setStatus(navigator.onLine?'Reconnecting':'Offline')
      if(navigator.onLine)timer=setTimeout(connect,delay)
      delay=Math.min(10000,delay*1.7)
    }
    function extras(socket){
      const seenVersion=version.current
      Promise.all([api(matchPath+'chat'),api(matchPath+'leaderboard')]).then(([a,b])=>{
        if(closed||ws!==socket)return
        setMessages(prev=>joinMessages(prev,a.messages))
        if(version.current===seenVersion)setLeaders(b.leaderboard)
      }).catch(()=>{if(!closed&&ws===socket)setError('Chat and rankings are unavailable. Reconnect to retry.')})
    }
    function connect(){
      if(closed)return
      if(!current){void init();return}
      if(!navigator.onLine){later();return}
      const url=new URL('/ws',location.href)
      url.protocol=location.protocol==='https:'?'wss:':'ws:'
      url.searchParams.set('matchId','demo')
      url.searchParams.set('since',String(current.lastSeq))
      const socket=ws=new WebSocket(url)
      const arm=()=>{
        clearTimeout(watchdog)
        watchdog=setTimeout(()=>{if(ws===socket)socket.close()},12500)
      }
      arm()
      socket.onmessage=({data})=>{
        if(closed||ws!==socket)return
        const m=JSON.parse(data)
        if(m.type==='ball'){
          arm()
          if(m.seq<=current.lastSeq)return
          if(m.seq!==current.lastSeq+1){socket.close();return}
          const recentBalls=m.cycle===current.cycle?[...current.recentBalls,m]:[m]
          update({...current,lastSeq:m.seq,cycle:m.cycle,innings:m.innings,
            score:m.score,nextPrediction:m.nextPrediction,recentBalls})
        }
        if(m.type==='ready'){
          if(current.lastSeq!==m.seq || !!m.temporary!==!!current.temporary){
            current=null
            socket.close()
            return
          }
          delay=700;setStatus('Live');setError('')
          extras(socket)
          const unfinished=current.recentBalls.find(b=>!b.commentary)
          if(unfinished)api(matchPath+'balls?since='+(unfinished.seq-1)).then(({balls})=>{
            if(closed||ws!==socket)return
            const lines=new Map(balls.filter(b=>b.commentary).map(b=>[b.seq,b]))
            update({...current,recentBalls:current.recentBalls.map(b=>lines.get(b.seq)??b)})
          }).catch(()=>{})
        }
        if(m.type==='ready'||m.type==='presence')update({...current,viewers:m.viewers})
        if(m.type==='commentary')update({...current,recentBalls:current.recentBalls.map(b=>
          b.seq===m.seq?{...b,commentary:m.commentary,source:m.source}:b)})
        if(m.type==='leaderboard'){version.current++;setLeaders(m.leaderboard)}
        if(m.type==='chat')setMessages(prev=>joinMessages(prev,[m]))
      }
      socket.onclose=e=>{
        if(closed||socket!==ws)return
        clearTimeout(watchdog)
        if(e.code===1008)current=null
        if(!current){setMessages([]);setLeaders(null)}
        later()
      }
    }
    async function init(){
      try{
        const {matches}=await api('matches')
        if(closed)return
        update(matches.find(m=>m.id==='demo'))
        connect()
      }catch{
        if(closed)return
        const last=await cached().catch(()=>null)
        if(closed)return
        if(last)update(last)
        else setError('The match could not load. Check your connection and try again.')
        later()
      }
    }
    const online=()=>{clearTimeout(timer);connect()}
    const offline=()=>{clearTimeout(timer);clearTimeout(watchdog);ws?.close();setStatus('Offline')}
    window.addEventListener('online',online)
    window.addEventListener('offline',offline)
    if(!navigator.onLine)cached().catch(()=>null).then(last=>{if(!closed&&last)update(last);if(!closed)later()})
    else void init()
    return ()=>{
      closed=true;clearTimeout(timer);clearTimeout(watchdog);ws?.close()
      window.removeEventListener('online',online);window.removeEventListener('offline',offline)
    }
  },[attempt])
  return {match,status,messages,leaders,error,reconnect:()=>retry(i=>i+1)}
}
