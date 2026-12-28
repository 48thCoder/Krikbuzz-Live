import React,{useEffect,useRef,useState} from 'react'
import {AudioLines, ChevronUp, Eye, MapPin, Radio, Sparkles, ArrowUp} from 'lucide-react'
import india from 'flag-icons/flags/4x3/in.svg'
import australia from 'flag-icons/flags/4x3/au.svg'

const flags=[india,australia]
const plural=(n,word)=>n+' '+word+(n===1?'':'s')
export function Chip({b,blank=false}) {
  if(blank)return <span className="chip future" aria-hidden="true"/>
  const result=b.wicket?'W':b.extraType==='wide'?'Wd':b.extraType==='no-ball'?'Nb'+(b.batRuns?'+'+b.batRuns:''):b.batRuns
  const style=b.wicket?'out':b.extraType?'extra':b.batRuns===4?'four':b.batRuns===6?'six':'run'
  const description=b.wicket?'wicket':b.extraType?b.extraType+', '+plural(b.runs,'run'):plural(b.batRuns,'run')
  return <span className={'chip '+style} aria-label={description} title={description}>{result}</span>
}
export function Bat(){return <svg className="bat" width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-label="Batting"><path d="M15.7 3.7 18 6l3.3-3.3L19 .4zM12 5 1.5 15.5a2 2 0 0 0 0 2.8l3.2 3.2a2 2 0 0 0 2.8 0L18 11l-.3-3L15 5.3z"/><circle cx="18.6" cy="18.4" r="3"/></svg>}

function figures(balls,name,bowling=false) {
  const list=balls.filter(b=>(bowling?b.bowler:b.batter)===name)
  const runs=list.reduce((n,b)=>n+(bowling?b.runs:b.batRuns),0)
  const count=list.filter(b=>bowling?b.legal:b.extraType!=='wide').length
  return {runs,count,wickets:list.filter(b=>b.wicket).length,fours:list.filter(b=>b.batRuns===4).length,
    sixes:list.filter(b=>b.batRuns===6).length,overs:Math.floor(count/6)+'.'+count%6}
}
function statusLine(s,teams,left){
  if(s.innings===1)return s.finished?'Australia need '+(s.runs+1)+' runs to win':'India won the toss and chose to bat'
  if(s.finished){
    if(s.runs>=s.target)return 'Australia win by '+plural(10-s.wickets,'wicket')
    if(s.runs===s.target-1)return 'Match tied'
    return 'India win by '+plural(s.target-s.runs-1,'run')
  }
  return teams[1].name+' need '+plural(s.target-s.runs,'run')+' from '+plural(left,'ball')
}

export function Scoreboard({match,status}){
  const {score:s,teams,recentBalls,oversLimit}=match
  const left=oversLimit*6-s.legalBalls
  const all=recentBalls.filter(b=>b.innings===s.innings)
  const current=all.filter(b=>b.over===all.at(-1)?.over)
  const recent=current.slice(-8)
  const remain=Math.min(8-recent.length,6-current.filter(b=>b.legal).length)
  const last=all.at(-1)
  const bowler=last?.bowler||teams[2-s.innings].players.at(-1)
  const spell=figures(all,bowler,true)
  const rate=s.target&&!s.finished?((s.target-s.runs)*6/left).toFixed(2):null
  return <section className="board" aria-label="Live scoreboard">
    <div className="hero">
      <div className="heroHead">
        <span className={'status '+(status==='Live'?'on':'')}><i/>{status}</span>
        <span>5-over demo</span><span className="dot">·</span><span>{s.innings===1?'1st':'2nd'} innings</span>
        <span className="venue"><MapPin size={14}/>Wankhede Stadium, Mumbai</span>
        {status==='Live'&&<span className="watching" title="Connected viewers"><Eye size={15}/>{match.viewers}</span>}
      </div>
      <div className="teams" aria-live="polite" aria-atomic="true">
        {teams.map((team,i)=>{
          const active=s.innings===i+1
          const score=active?s:i===0?s.first:null
          return <div key={team.code} className={'team '+(active?'active':'')}>
            <img src={flags[i]} alt=""/><strong>{team.name}{active&&!s.finished&&<Bat/>}</strong>
            {score?<span className="score"><b>{score.runs}/{score.wickets}</b>
              <span>({active?s.overs:Math.floor(score.legalBalls/6)+'.'+score.legalBalls%6} ov)</span>
            </span>:<span className="waiting">Yet to bat</span>}
          </div>
        })}
      </div>
      <div className="chase">{statusLine(s,teams,left)}{s.freeHit&&!s.finished&&<span>Free hit</span>}</div>
      <div className="rates">
        <div>CRR <b>{s.runRate.toFixed(2)}</b></div>
        {s.target?<div>Target <b>{s.target}</b></div>:<div>Balls left <b>{left}</b></div>}
        {rate&&<div>RRR <b>{rate}</b></div>}
      </div>
    </div>
    <div className="scoreStrip">
      <div className="players">
        {[s.striker,s.nonStriker].filter(Boolean).map((p,i)=>{
          const {runs,count}=figures(all,p)
          return <div key={p} className="player"><span className="eyebrow">{i===0?'On strike':'Non-striker'}</span><div><span>{p}</span> <span className="figures"><b>{runs}{i===0&&!s.finished?'*':''}</b> <small>({count})</small></span></div></div>
        })}
        <div className="player bowler"><span className="eyebrow">Bowler</span><div><span>{bowler}</span> <span className="figures"><b>{spell.wickets}–{spell.runs}</b> <small>({spell.overs})</small></span></div></div>
      </div>
      <div className="overRow">
        <span className="eyebrow">This over</span>
        <div className="chips" aria-label="Deliveries in this over">{recent.map(b=><Chip key={b.seq} b={b}/>)}{Array.from({length:remain},(_,i)=><Chip key={'next'+i} blank/>)}</div>
        <small>{plural(current.reduce((n,b)=>n+b.runs,0),'run')}</small>
      </div>
    </div>
  </section>
}

export function Sticky({match,status}){
  const [show,setShow]=useState(false)
  useEffect(()=>{
    const listen=()=>setShow(window.scrollY>295)
    listen()
    window.addEventListener('scroll',listen)
    return ()=>window.removeEventListener('scroll',listen)
  },[])
  const s=match.score
  if(!show)return null
  return <button className="mini" onClick={()=>window.scrollTo({top:0,behavior:'smooth'})} aria-label="Return to scoreboard">
    <span className={status==='Live'?'green':''}>● {status}</span>
    {match.teams[s.innings-1].code} {s.runs}/{s.wickets} <small>({s.overs} ov)</small><ChevronUp size={18}/>
  </button>
}

function description(b){
  if(b.wicket)return 'Wicket'
  if(b.extraType)return (b.extraType==='wide'?'Wide':'No-ball')+' · '+plural(b.runs,'run')
  return b.batRuns===0?'Dot ball':b.batRuns===4?'Four':b.batRuns===6?'Six':plural(b.runs,'run')
}
export function Feed({match}){
  const [filter,setFilter]=useState('All balls')
  const [pause,setPause]=useState(null)
  const scroller=useRef()
  const {recentBalls,teams,cycle}=match
  const balls=pause?pause.balls:recentBalls
  const rows=balls.filter(b=>filter==='All balls'||(filter==='Boundaries'&&[4,6].includes(b.batRuns))||(filter==='Wickets'&&b.wicket)).slice().reverse()
  const resume=()=>{scroller.current.scrollTop=0;setPause(null)}
  return <section className="panel feed">
    <div className="panelHead">
      <h2><Radio className="green" size={21}/>Ball by ball</h2>
      <div className="filter" role="group" aria-label="Filter deliveries">
        {['All balls','Boundaries','Wickets'].map(type=><button key={type} aria-pressed={type===filter} onClick={()=>{setFilter(type);resume()}}>{type}</button>)}
      </div>
    </div>
    {pause&&<button className="resume" onClick={resume}><ArrowUp size={15}/>Back to live · {match.lastSeq-pause.seq} new</button>}
    <div className="feedScroll" tabIndex="0" aria-label="Delivery history" ref={scroller}
      onScroll={e=>{
        if(e.currentTarget.scrollTop>45&&!pause)setPause({seq:match.lastSeq,balls:recentBalls,cycle})
        else if(e.currentTarget.scrollTop<2&&pause)setPause(null)
      }}>
      {!rows.length&&<div className="empty"><AudioLines/><b>{filter==='All balls'?'Waiting for the first ball':'No '+filter.toLowerCase()+' yet'}</b><span>New deliveries will appear here.</span></div>}
      {rows.map((b,index)=>{
        const divider=filter==='All balls'&&b.legal&&b.ball===6
        const group=divider?balls.filter(x=>x.innings===b.innings&&x.over===b.over):[]
        return <React.Fragment key={b.seq}>
          {divider&&<div className="end"><b>End of over {b.over}</b><span>{plural(group.reduce((n,b)=>n+b.runs,0),'run')} · {plural(group.filter(b=>b.wicket).length,'wicket')}</span><strong>{teams[b.innings-1].code} {b.score.runs}/{b.score.wickets}</strong></div>}
          <article className={'delivery '+(index===0&&!pause?'fresh':'')}>
            <div className="ballId"><span>{b.over-1}.{b.ball}</span><Chip b={b}/></div>
            <div className="report"><div><strong>{b.bowler}</strong> to <strong>{b.batter}</strong></div>
            <p>{b.commentary||description(b)}</p></div>
            <div className="sideScore"><b>{teams[b.innings-1].code} {b.score.runs}/{b.score.wickets}</b><span>{description(b)}</span></div>
          </article>
        </React.Fragment>
      })}
    </div>
    <div className="footnote"><Sparkles size={14}/>Commentary by {match.ai} · Match {pause?.cycle??cycle}</div>
  </section>
}
export function Scorecard({match}){
  const {teams,recentBalls,score}=match
  const [chosen,setChosen]=useState(null)
  const inn=chosen&&chosen<=score.innings?chosen:score.innings
  const balls=recentBalls.filter(b=>b.innings===inn)
  const stats=inn===score.innings?score:balls.at(-1).score
  const names=teams[inn-1].players.filter((p,i)=>i<2||balls.some(b=>b.batter===p)||p===stats.striker||p===stats.nonStriker)
  const bowlers=[...new Set(balls.map(b=>b.bowler))]
  return <section className="panel detail">
    <div className="panelHead"><h2>Scorecard</h2><div className="filter">
      {teams.map((team,i)=><button key={team.name} disabled={score.innings<i+1} aria-pressed={inn===i+1} onClick={()=>setChosen(i+1)}>{team.code}</button>)}
    </div></div>
    <div className="inningsLabel"><img src={flags[inn-1]} alt=""/><strong>{teams[inn-1].name}</strong> · {inn===1?'1st':'2nd'} innings <b>{stats.runs}/{stats.wickets} ({stats.overs} ov)</b></div>
    <table><thead><tr><th>Batting</th><th>R</th><th>B</th><th>4s</th><th>6s</th><th>SR</th></tr></thead>
      <tbody>{names.map(name=>{
        const f=figures(balls,name)
        const out=balls.find(b=>b.batter===name&&b.wicket)
        return <tr key={name}><th>{name}{!stats.finished&&stats.striker===name?' *':''}<small>{out?'b '+out.bowler:'Not out'}</small></th>
          <td><strong>{f.runs}</strong></td><td>{f.count}</td><td>{f.fours}</td><td>{f.sixes}</td><td>{f.count?(100*f.runs/f.count).toFixed(1):'–'}</td></tr>
      })}<tr><th>Extras</th><td colSpan="5">{balls.reduce((n,b)=>n+b.extras,0)}</td></tr>
      <tr className="total"><th>Total</th><td colSpan="5">{stats.runs}/{stats.wickets} ({stats.overs} ov)</td></tr></tbody>
    </table>
    {!!bowlers.length&&<table><thead><tr><th>Bowling</th><th>O</th><th>R</th><th>W</th><th>Econ</th></tr></thead><tbody>
      {bowlers.map(name=>{const f=figures(balls,name,true);return <tr key={name}><th>{name}</th><td>{f.overs}</td><td>{f.runs}</td><td>{f.wickets}</td><td>{f.count?(6*f.runs/f.count).toFixed(2):'–'}</td></tr>})}
    </tbody></table>}
  </section>
}
