import React,{useState,useRef,useEffect} from 'react'
import {createRoot} from 'react-dom/client'
import {Radio, Trophy, TableProperties, UserRound, CircleHelp, X, ChevronDown, ArrowRight, LogOut, RefreshCw, WifiOff, Sparkles, MessageCircle, Check, Info} from 'lucide-react'
import {api,matchPath,useMatch} from './useMatch.js'
import {Scoreboard,Scorecard,Feed,Sticky} from './Match.jsx'
import {FanRoom,Rankings,Prediction} from './Fans.jsx'
import '@fontsource-variable/inter'
import '@fontsource/barlow-condensed/latin-700.css'
import './style.css'

function Logo(){
  return <a className="logo" href="#match" aria-label="Krikbuzz Live match centre">
    <svg viewBox="0 0 50 40" width="45" height="38" fill="none" aria-hidden="true">
      <path d="M8 12h13M3 20h14M8 28h10" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round"/>
      <circle cx="30" cy="20" r="17.5" fill="currentColor"/>
      <path d="M22 4q-1 21 19 30M26 3q-1 18 17.5 28" stroke="#fff" strokeWidth="1.9"/>
    </svg>
    <span>Krikbuzz</span><em>LIVE</em>
  </a>
}
const tabs=[['match','Match centre',Radio],['scorecard','Scorecard',TableProperties],['leaderboard','Leaderboard',Trophy]]
function Header({page,session,open}){
  return <header className="header"><div className="wrap top">
    <Logo/>
    <nav aria-label="Match navigation">
      {tabs.map(([key,text,Icon])=><a key={key} href={'#'+key} aria-current={page===key?'page':undefined}><Icon size={18}/>{text}</a>)}
    </nav>
    <div className="actions">
      <button className="rules" onClick={()=>open('help')} aria-label="How to play"><CircleHelp size={18}/><span>How to play</span></button>
      <button className="sign" onClick={()=>open(session?'account':'login')}><UserRound size={17}/><span>{session?session.user.name:'Sign in'}</span>{session&&<ChevronDown size={15}/>}</button>
    </div>
  </div></header>
}

function Modal({children,title,close}){
  const ref=useRef()
  useEffect(()=>{
    const dialog=ref.current
    dialog.showModal()
    return ()=>{dialog.close()}
  },[])
  return <dialog ref={ref} onCancel={close} aria-labelledby="modalTitle" onClick={e=>{if(e.target===ref.current)close()}}>
    <div className="modalInner">
      <div className="modalTop"><h2 id="modalTitle">{title}</h2>
        <button className="icon" onClick={close} aria-label="Close"><X size={21}/></button></div>
      {children}
    </div>
  </dialog>
}

function Auth({mode,open,onSuccess}){
  const signup=mode==='signup'
  const [err,setErr]=useState(''),[busy,setBusy]=useState(false)
  async function submit(body){
    if(busy)return
    setErr('');setBusy(true)
    try{onSuccess(await api('auth/'+mode,{body}))}catch(e){setErr(e.message)}
    finally{setBusy(false)}
  }
  return <Modal title={signup?'Create your fan account':'Sign in to Krikbuzz'} close={()=>open('')}>
    <p>{signup?'Pick overs, climb the leaderboard and join the conversation.':'Make predictions, chat and ask about the match.'}</p>
    <form className="auth" onSubmit={e=>{e.preventDefault();submit(Object.fromEntries(new FormData(e.currentTarget)))}}>
      {signup&&<label>Display name<input name="name" maxLength="40" autoComplete="nickname" placeholder="Your public name" required/></label>}
      <label>Email<input name="email" type="email" autoComplete="email" placeholder="you@example.com" required/></label>
      <label>Password<input name="password" type="password" autoComplete={signup?'new-password':'current-password'} minLength="8" maxLength="128" placeholder="At least 8 characters" required/></label>
      {err&&<p className="error" role="alert">{err}</p>}
      <button className="primary" disabled={busy}>{busy?'Please wait…':signup?'Create account':'Sign in'} <ArrowRight size={16}/></button>
      {!signup&&<button type="button" className="secondary" disabled={busy} onClick={()=>submit({email:'fan@krikbuzz.example',password:'TryMatch24!'})}>Try the shared demo account</button>}
    </form>
    <button className="linkButton" onClick={()=>open(signup?'login':'signup')}>{signup?'Already a fan? Sign in':'New here? Create an account'}</button>
  </Modal>
}
function Help({close}){
  return <Modal title="How to play" close={close}>
    <p>India and Australia play a simulated five-over match. A new game starts automatically after each chase.</p>
    <h3>Predict an over</h3><p>Sign in and lock one run range before the first delivery of the next over. Wides and no-balls lock the over and add runs, but only six legal deliveries complete it.</p>
    <div className="scoring"><b>+10 pts</b>Exact range<b>+3 pts</b>One range away<b>0 pts</b>Two ranges away</div>
    <p>Incomplete overs are void. Points carry across demo matches. Exact picks break ties.</p>
    <h3>Follow the action</h3><p>Filter the ball feed, check the full scorecard or ask a question about the current match. Chat messages are moderated and limited to five every ten seconds.</p>
    <button className="primary" onClick={close}>Got it <Check size={16}/></button>
  </Modal>
}
const getPage=()=>tabs.find(t=>t[0]===location.hash.slice(1))?.[0]||'match'
function App(){
  const {match,status,messages,leaders,error,reconnect}=useMatch()
  const [page,setPage]=useState(getPage)
  const [modal,open]=useState('')
  const [room,setRoom]=useState('chat')
  const [session,setSession]=useState(()=>{try{return JSON.parse(sessionStorage.getItem('fan'))}catch{return null}})
  const [notice,setNotice]=useState('')
  const [simulating,advance]=useState(false)
  const live=status==='Live'
  useEffect(()=>{
    function change(){setPage(getPage());window.scrollTo(0,0)}
    window.addEventListener('hashchange',change)
    return ()=>window.removeEventListener('hashchange',change)
  },[])
  function save(value){
    try{if(value)sessionStorage.setItem('fan',JSON.stringify(value));else sessionStorage.removeItem('fan')}catch{}
    setSession(value);open('')
  }
  const login=()=>open('login')
  async function request(path,body){
    try{return await api(matchPath+path,{token:session?.token,body})}
    catch(e){if(e.status===401){save(null);login()}throw e}
  }
  const props={session,live,request,login,match}
  function toFeed(){
    document.querySelector('.mainColumn')?.scrollIntoView({block:'start',behavior:'smooth'})
  }
  return <>
    <Header {...{page,session,open}}/>
    <main className="wrap">
      {!match?<div className="loading panel" role="status">
        {!error&&status!=='Offline'?<><Radio size={32}/>Connecting to the match…</>:<><WifiOff size={30}/>{error||'Connect once to save the live scorecard.'}<button className="secondary" onClick={reconnect}>Retry</button></>}
      </div>:<>
        {(!live||error)&&<div className="banner"><WifiOff size={17}/><span>{error||status+' · Last update '+new Date(match.recentBalls.at(-1)?.createdAtMs||Date.now()).toLocaleTimeString()}</span><button onClick={reconnect}><RefreshCw size={14}/>Retry</button></div>}
        {match.temporary&&<div className="banner" role="status"><Info size={17}/><span>Temporary demo. The main database is unavailable. Use the shared fan login. Scores and accounts here may reset when the service restarts.</span></div>}
        <Scoreboard {...{match,status}}/><Sticky {...{match,status}}/>
        <div className="columns">
          <div className="mainColumn">
            {page==='match'?<Feed match={match}/>:page==='scorecard'?<Scorecard key={match.cycle} match={match}/>:<Rankings {...{leaders,session,login}}/>}
          </div>
          <Prediction {...props} help={()=>open('help')}/>
          <div className="quick"><button onClick={toFeed}><Radio size={16}/>{page==='match'?'Ball feed':tabs.find(t=>t[0]===page)[1]}</button>
            {[['chat','Fan chat',MessageCircle],['ask','Ask AI',Sparkles]].map(([value,label,Icon])=><button key={value} onClick={()=>{setRoom(value);document.getElementById('fan-room').scrollIntoView({behavior:'smooth',block:'center'})}}><Icon size={16}/>{label}</button>)}
          </div>
          <FanRoom {...props} {...{messages,room,setRoom}}/>
        </div>
        <footer><span>Simulated match · Fictional players</span><button onClick={()=>open('help')}><Info size={14}/>Scoring rules</button></footer>
      </>}
    </main>
    {['login','signup'].includes(modal)&&<Auth key={modal} mode={modal} open={open} onSuccess={save}/>}
    {modal==='help'&&<Help close={()=>open('')}/>}
    {modal==='account'&&session&&<Modal title={session.user.name} close={()=>open('')}>
      <p>{session.user.email} · {session.user.role}</p>
      {session.user.role==='admin'&&<button className="secondary" disabled={!live||simulating} onClick={async()=>{
        advance(true);try{await request('simulate',{});setNotice('Delivery recorded.')}catch(e){setNotice(e.message)}finally{advance(false)}
      }}>Simulate one ball</button>}
      {notice&&<p role="status">{notice}</p>}
      <button className="primary" onClick={()=>{setNotice('');save(null)}}>Sign out <LogOut size={16}/></button>
    </Modal>}
  </>
}
createRoot(document.getElementById('root')).render(<App/>)
if('serviceWorker' in navigator&&import.meta.env.PROD)navigator.serviceWorker.register('/sw.js').catch(()=>{})
