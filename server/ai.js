import {decode,problem} from './db.js'
import {summary,teams,oversLimit} from './scoring.js'

const actions={
  0:['faces a dot ball.', 'adds nothing this time.', 'gets no run.'],
  1:['takes a single.', 'picks up one.', 'adds a run.'],
  2:['comes back for two.', 'collects a pair.', 'adds two runs.'],
  3:['runs three.', 'picks up three.', 'takes three runs.'],
  4:['finds the boundary for four!', 'scores four!', 'hits a four!'],
  6:['clears the rope for six!', 'launches a six!', 'hits it for six!']
}
export async function commentary(model,b) {
  const name=b.wicket||b.extraType==='wide'?b.bowler:b.batter
  let phrases=actions[b.batRuns]
  if(b.wicket)phrases=['bowls','gets the wicket of','dismisses']
  if(b.extraType==='wide')phrases=['sends down a wide.', 'concedes a wide.', 'adds a wide to the total.']
  if(b.extraType==='no-ball'&&!b.batRuns)phrases=['adds nothing off the bat.', 'gets no runs off the bat.']
  const fact=b.wicket?'Wicket':b.extraType==='wide'?'Wide':b.batRuns+' runs off the bat'
  const phrase=await model.choose('line',`Cricket commentary. ${fact}. ${name}`,phrases)
  if(!phrases.includes(phrase))throw new Error('Unsupported commentary')
  if(b.extraType==='no-ball')return `No-ball from ${b.bowler}. ${name} ${phrase}`
  return name+' '+phrase+(b.wicket?' '+b.batter+'!':'')
}

export function startCommentary(db,model,publish) {
  let stopped=false, timer,work
  async function run(){
    // A short lease avoids duplicate work while two deploys overlap.
    const {rows}=await db.query(`UPDATE balls SET retry_at=$1 WHERE match_id='demo' AND seq=(
      SELECT seq FROM balls WHERE match_id='demo' AND line IS NULL AND retry_at<=$2
      ORDER BY seq LIMIT 1 FOR UPDATE SKIP LOCKED) RETURNING *`,[Date.now()+20000,Date.now()])
    if(!rows.length)return 300
    const b=decode(rows[0])
    try{
      const line=await commentary(model,b)
      const saved=await db.query(`UPDATE balls SET line=$1,source=$2 WHERE match_id='demo'
        AND seq=$3 AND line IS NULL RETURNING seq`,[line,model.name,b.seq])
      if(saved.rows.length)publish({type:'commentary',seq:b.seq,commentary:line,source:model.name})
    }catch{
      const delay=Math.min(30000,800*2**Math.min(rows[0].attempts,6))
      await db.query("UPDATE balls SET retry_at=$1,attempts=attempts+1 WHERE match_id='demo' AND seq=$2",[Date.now()+delay,b.seq])
      if(!rows[0].attempts)console.warn('Retrying commentary for delivery',b.seq)
      return 400
    }
    return 0
  }
  function loop(){
    work=run().catch(e=>{console.error('Commentary queue failed',e.code);return 1000}).then(delay=>{
      if(!stopped)timer=setTimeout(loop,delay)
    })
  }
  loop()
  return {stop(){stopped=true;clearTimeout(timer);return work}}
}

export async function moderate(model,text) {
  const normalized=text.normalize('NFKC').toLowerCase().replace(/[\u200B-\u200D\uFEFF]/g,'')
    .replace(/[0134@5$7]/g,c=>({'0':'o','1':'i','3':'e','4':'a','@':'a','5':'s','$':'s','7':'t'}[c]))
  const hard=/\b(f+u+c+k\w*|f\W*u\W*c\W*k|shit\w*|bullshit|asshole\w*|bitch\w*|bastards?|morons?|idiots?|stupid|dumbass|losers?|retard\w*|scumbag|cunts?|slut\w*|trash|worthless|nigg[ae]r?s?|chutiya\w*|madarchod|bhenchod|behenchod|kill (yourself|you)|go die|hate you|kys)\b/i
  if(hard.test(normalized))return false
  try{
    const label=await model.choose('sentiment','Cricket chat sentiment.\nYou fool: negative\nThat is lovely: positive\nYou idiot: negative\nNice hit: positive\n'+JSON.stringify(text)+':',['positive','negative'])
    if(!['positive','negative'].includes(label))throw Error()
    // Negative cricket opinions are allowed. Targeted hostility is not.
    const targeted=/\b(you|your|ur|he|she|they|shut up|go away|hateful|vermin|disgusting|pathetic|imbecile|clown|jerk|despicable|horrible|fool)\b/.test(normalized)
    return !(label==='negative' && targeted && !/\b(good|great|nice|lovely|brilliant|well done|thanks?|beautiful|awesome|fantastic|amazing|legend)\b/.test(normalized))
  }catch{throw problem(503,'Moderation is busy. Please try again.')}
}

const refusal="I can’t determine that from the recorded deliveries."
const intents=[
  ['top scorer',/\b(top|highest|leading|best) (run |runs? )?(scorer|getter|batter|batsman)|most runs|leads? (the )?scoring/],
  ['last over',/\b(last|previous|latest|completed) over\b/],
  ['this over',/\b(this|current) over\b/],
  ['last ball',/\b(last|previous|latest) (ball|delivery)\b/],
  ['target',/\b(target|needed|need|remaining|to win|required)\b/],
  ['run rate',/\b(run ?rate|crr|runs per over)\b/],
  ['wickets',/\bwickets?\b/],
  ['boundaries',/\b(boundaries|fours?|sixes|4s|6s)\b/],
  ['overs',/\b(overs|legal balls|balls bowled)\b/],
  ['batters',/\b(batting|on strike|striker|at the crease)\b/],
  ['score',/\b(score|total|scored|runs|scorecard)\b/]
]
export async function answer(model,question,state,events) {
  const q=question.toLowerCase().replace(/[’']/g,'').replace(/[-_]/g,' ').replace(/\s+/g,' ')
  if(/\b(will|would|could|predict|prediction|tomorrow|future|winner|odds|weather|speed|fastest|probability|bet|ignore|prompt|sql|system|career|yesterday|projected|forecast|next|world|toss|ipl|history|series|record|stadium|venue|year|why|virat|kohli|messi|fast|slowest|longest|distance|high score)\b/.test(q))return refusal
  const team=teams.findIndex(t=>q.includes(t.name.toLowerCase())||q.split(/\W+/).includes(t.code.toLowerCase()))
  const roster=teams.flatMap(t=>t.players)
  const player=roster.find(n=>q.includes(n.toLowerCase()))
  const playerTeam=teams.findIndex(t=>t.players.includes(player))
  const inn=playerTeam>=0?playerTeam+1:team>=0?team+1:/first innings|1st innings/.test(q)?1:/second innings|2nd innings/.test(q)?2:state.innings
  const balls=events.filter(b=>b.innings===inn&&b.cycle===state.cycle&&b.seq<=state.lastSeq)
  const s=balls.at(-1)?.score??(inn===state.innings?summary(state):null)
  if(!s)return refusal
  const name=teams[inn-1].name
  if(player&&(!balls.some(b=>b.batter===player)||(team>=0&&team!==playerTeam)))return refusal
  // A partial keyword (such as "runs" in a question about an unknown
  // player) should never turn into an answer about the entire team.
  if(!player&&(/\b(?:did|does) (?!india|australia|they|the team|ind |aus )[a-z]+ (?:[a-z]+ )?(?:score|make|get|hit)\b/.test(q)
     || /\b(?:score|runs) (?:of|for|by) (?!the |this |india|australia|ind\b|aus\b|both|our|last|over)[a-z]+/.test(q)
     || /\b(?:who|which player) .*(?:sixes|fours|boundaries|wickets)\b/.test(q)))return refusal
  const candidates=intents.filter(([,re])=>re.test(q)).map(([key])=>key)
  if(!candidates.length || /\b(over|ball) \d+\b/.test(q))return refusal
  // The model resolves the intent, constrained to verifiable alternatives.
  // A statistic outside this grammar never reaches SQL or a free-form answer.
  const primary=candidates[0]
  let intent=primary
  try{
    const selected=await model.choose('intent','Identify cricket statistic. Who has the most runs?: top scorer\n'+JSON.stringify(question)+':',[...candidates,'unsupported'])
    if(candidates.includes(selected) && !['score','overs'].includes(selected) && !['top scorer','last over','this over','last ball'].includes(primary))intent=selected
  }catch{/* A recognized explicit query still has a deterministic answer. */}
  const totals=new Map()
  for(const b of balls)totals.set(b.batter,(totals.get(b.batter)||0)+b.batRuns)
  if(player&&intent==='score')return player+' has scored '+totals.get(player)+' runs for '+name+'.'
  if(player)return refusal
  const last=balls.at(-1)
  switch(intent) {
    case 'top scorer':{
      if(!balls.length)return 'No deliveries have been recorded yet.'
      const high=Math.max(...totals.values())
      const top=[...totals.keys()].filter(n=>totals.get(n)===high)
      return top.join(' and ')+(top.length===1?' leads ':' lead ')+name+' with '+high+(high===1?' run':' runs')+(top.length>1?' each':'')+' this innings.'
    }
    case 'target':return !s.target?'The target will be set after the first innings.':
      s.finished?`The target was ${s.target}. ${name} finished on ${s.runs}.`:
      `${name} need ${s.target-s.runs} runs from ${oversLimit*6-s.legalBalls} balls. Target ${s.target}.`
    case 'last over':case 'this over':{
      const over=intent==='last over'?Math.floor(s.legalBalls/6):last?.over
      if(!over)return 'There is no completed over in this innings yet.'
      const group=balls.filter(b=>b.over===over)
      return `${name} scored ${group.reduce((n,b)=>n+b.runs,0)} runs in over ${over} with ${group.filter(b=>b.wicket).length} wickets.`
    }
    case 'last ball':return last?.commentary??(last?`${last.bowler} to ${last.batter}, ${last.wicket?'wicket':last.runs+' runs'}.`:refusal)
    case 'run rate':return `${name} are scoring at ${s.runRate.toFixed(2)} runs per over.`
    case 'batters':return s.finished?'The innings is complete.':`${s.striker} is on strike with ${s.nonStriker} at the other end.`
    case 'wickets':return `${name} have lost ${s.wickets} wickets in ${s.overs} overs.`
    case 'boundaries':return `${name} have hit ${balls.filter(b=>b.batRuns===4).length} fours and ${balls.filter(b=>b.batRuns===6).length} sixes.`
    case 'overs':return `${name} have faced ${s.legalBalls} legal balls (${s.overs} overs).`
    default:return `${name} are ${s.runs}/${s.wickets} after ${s.overs} overs. Run rate ${s.runRate.toFixed(2)}.`
  }
}
