import React,{useState,useEffect,useRef} from 'react'
import {Target, CircleHelp, LockKeyhole, Check, Trophy, MessageCircle, Send, Mic, Sparkles, ArrowRight, ChartNoAxesColumn, ShieldCheck, Medal, ArrowUpRight, UserRound} from 'lucide-react'
import {matchPath} from './useMatch.js'

const key=p=>[p.cycle,p.innings,p.over].join('-')
const display=s=>s.replace('-','–')
export function Prediction({match,session,request,login,help,live}){
  const target=match.nextPrediction
  const id=key(target)
  const [candidate,setCandidate]=useState(null)
  const [picks,setPicks]=useState([])
  const [pending,setPending]=useState(false)
  const [error,setError]=useState('')
  const selection=candidate?.id===id?candidate.pick:null
  const current=session&&picks.find(p=>key(p)===id)
  const previous=picks.find(p=>key(p)!==id)
  const shown=current?.bucket||selection
  const [reload,setReload]=useState(0)
  useEffect(()=>{
    let canceled=false
    setError('')
    if(!session){setPicks([]);return}
    if(live)request('predictions').then(({predictions})=>{if(!canceled)setPicks(predictions)})
      .catch(e=>{if(!canceled)setError(e.message)})
    return ()=>{canceled=true}
  },[session,id,live,reload])
  async function lock(){
    if(!session)return login()
    if(!selection||current||pending||!live)return
    setError('')
    setPending(true)
    try{
      const {prediction}=await request('predictions',{...target,bucket:selection})
      setPicks(prev=>[prediction,...prev.filter(p=>key(p)!==id)])
      setReload(r=>r+1)
    }catch(e){
      setError(e.message)
      if(e.status===409)setReload(r=>r+1)
    }finally{setPending(false)}
  }
  return <section className="panel prediction">
    <div className="panelHead">
      <h2><Target className="green" size={21}/>Predict the next over</h2>
      <button className="icon" onClick={help} aria-label="Prediction rules"><CircleHelp size={18}/></button>
    </div>
    <p>How many runs will <strong>{match.teams[target.innings-1].name}</strong> score in <strong>over {target.over}</strong>?</p>
    <div className="choices" role="group" aria-label="Predicted runs">
      {['0-5','6-10','11+'].map(pick=><button key={pick} aria-pressed={shown===pick} disabled={!!current||pending||!live} onClick={()=>setCandidate({id,pick})}>{display(pick)}</button>)}
    </div>
    <button className={'primary lock '+(current?'done':'')} disabled={!live||pending||!!current||(!!session&&!selection)} onClick={lock}>
      {current?<><Check size={18}/>Locked in · {display(current.bucket)} runs</>:pending?'Locking…':!live?'Waiting for live score':!session?<><LockKeyhole size={16}/>Sign in to predict</>:<><LockKeyhole size={16}/>Lock prediction</>}
    </button>
    {error&&<p role="alert" className="error">{error}</p>}
    {session&&previous&&<div className="past">Over {previous.over} · {display(previous.bucket)} runs <b>{previous.void?'Voided':previous.points==null?'In play':'+'+previous.points+' pts'}</b></div>}
  </section>
}
export function Rankings({session,leaders,picks,login}){
  return <section className="panel detail ranks">
    <div className="panelHead"><h2><Trophy size={21} className="gold"/>Leaderboard</h2><span className="eyebrow">All matches</span></div>
    {!leaders?<p className="footnote">Loading standings…</p>:!leaders.length?
      <div className="empty"><Medal size={32}/><b>Top spot is open</b><span>Rankings appear after the first predicted over is scored.</span></div>:
      <table><thead><tr><th>Rank</th><th>Fan</th><th>Picks</th><th>Exact</th><th>Points</th></tr></thead>
        <tbody>{leaders.map(l=><tr key={l.id} className={l.id===session?.user.id?'total':''}>
          <td>{l.rank===1?<Trophy size={18} className="gold"/>:'#'+l.rank}</td>
          <th>{l.name}{l.id===session?.user.id?' (you)':''}</th>
          <td>{l.picks}</td><td>{l.exact}</td><td><b>{l.points}</b></td></tr>)}</tbody></table>}
    {!session&&<button className="linkButton" onClick={login}>Sign in to join the leaderboard <ArrowRight size={15}/></button>}
  </section>
}
const starters=['Who is the top scorer?','Last over runs?','Current run rate?']
const Speech=window.SpeechRecognition||window.webkitSpeechRecognition
export function FanRoom({messages,session,request,login,live,match,room,setRoom}){
  const chat=room==='chat'
  const [text,setText]=useState(''),[question,setQuestion]=useState('')
  const [error,setError]=useState(''),[loading,setLoading]=useState(false)
  const [answers,setAnswers]=useState([]),[listening,setListening]=useState(false)
  const panel=useRef(),mic=useRef(),follow=useRef(true)
  useEffect(()=>{
    if(follow.current&&panel.current)panel.current.scrollTop=panel.current.scrollHeight
  },[messages,answers,room,loading])
  useEffect(()=>{setAnswers([]);setQuestion('');setText('')},[session?.user?.id])
  useEffect(()=>()=>mic.current?.abort(),[])
  const value=chat?text:question
  const edit=chat?setText:setQuestion
  function voice(){
    if(listening)return mic.current?.stop()
    const rec=mic.current=new Speech()
    rec.lang='en-IN'
    rec.onresult=e=>setQuestion(e.results[0][0].transcript.slice(0,250))
    rec.onend=()=>setListening(false)
    rec.onerror=()=>{setListening(false);setError('Voice unavailable. Type your question below.')}
    setError('')
    try{rec.start();setListening(true)}catch{setError('Voice input is unavailable.')}
  }
  async function send(message){
    if(!session){if(!chat)setQuestion(message);return login()}
    if(!message.trim()||loading||!live)return
    setError('')
    setLoading(true)
    follow.current=true
    try {
      if(chat)await request('chat',{text:message})
      else{
        const {answer}=await request('ask',{question:message})
        setAnswers(prev=>[...prev.slice(-12),{question:message,answer,over:match.score.overs}])
      }
      edit('')
    }catch(e){setError(e.message)}finally{setLoading(false)}
  }
  return <section className="panel room" id="fan-room">
    <div className="tabs" role="group" aria-label="Fan interaction">
      <button aria-pressed={chat} onClick={()=>{setRoom('chat');setError('');follow.current=true;mic.current?.abort()}}><MessageCircle size={18}/>Fan chat</button>
      <button aria-pressed={!chat} onClick={()=>{setRoom('ask');setError('');follow.current=true}}><Sparkles size={17}/>Ask the match</button>
    </div>
    <div className="thread" ref={panel} role="log" aria-label={chat?'Fan messages':'Match answers'} onScroll={e=>{const p=e.currentTarget;follow.current=p.scrollHeight-p.scrollTop-p.clientHeight<45}}>
      {chat?(messages.length?messages.map(m=><div className="message" key={m.id}>
        <div className={'avatar tone'+m.userId.charCodeAt(1)%4}>{m.name[0]?.toUpperCase()}</div>
        <div><b>{m.name}{m.userId===session?.user.id?' (you)':''}</b><small>{new Date(m.createdAtMs).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'})}</small><p>{m.text}</p></div>
      </div>):<div className="empty"><MessageCircle/><b>Start the conversation</b><span>Share your take on the match.</span></div>):
      <>
        {!answers.length&&<div className="suggestions">
          <p>Ask about a score, player or over.</p>
          {starters.map(q=><button key={q} onClick={()=>send(q)} disabled={!live||loading}>{q}<ArrowUpRight size={15}/></button>)}
        </div>}
        {answers.map((item,i)=><div key={i} className="answer"><b>{item.question}</b><p>{item.answer}</p></div>)}
        {loading&&<p className="footnote">Checking the scorecard…</p>}
      </>}
    </div>
    {error&&<p role="alert" className="error">{error}</p>}
    <form className="composer" onSubmit={e=>{e.preventDefault();send(value)}}>
      <input maxLength={chat?280:250} value={value} disabled={loading||listening} onChange={e=>edit(e.target.value)}
        placeholder={listening?'Listening…':chat?'Write a message…':'Ask a question…'} aria-label={chat?'Chat message':'Match question'}/>
      {!chat&&Speech&&<button className={'icon '+(listening?'red':'')} type="button" onClick={voice} aria-label={listening?'Stop listening':'Dictate a question'} disabled={!live}><Mic size={18}/></button>}
      <button type="submit" disabled={!live||loading||listening||(!value.trim()&&!!session)} aria-label={chat?'Send message':'Send question'}><Send size={16}/></button>
    </form>
    <p className="roomNote"><ShieldCheck size={13}/>{chat?'AI-moderated chat':'Answers use recorded match data'}</p>
  </section>
}
