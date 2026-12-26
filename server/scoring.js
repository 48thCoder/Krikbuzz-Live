// The roster and innings order are fixed so old rows can always be decoded.
export const teams = [
  { name: 'India', code: 'IND', players: ['Aarav Shah','Ishaan Rao','Kabir Mehta','Dev Patel','Rohan Sen','Yash Kumar','Nikhil Roy','Arjun Das','Sahil Khan','Aditya Singh','Vikram Jain'] },
  { name: 'Australia', code: 'AUS', players: ['Liam Walker','Noah Hayes','Ethan Clark','Finn Morgan','Owen Cole','Max Reed','Jack Fraser','Cooper Bell','Sam West','Alex Hart','Ryan Wells'] }
]
export const oversLimit = 5
export const buckets = ['0-5', '6-10', '11+']
export const bucketFor = n => buckets[n <= 5 ? 0 : n <= 10 ? 1 : 2]
export const pointsFor = (pick, runs) => [10, 3, 0][Math.abs(buckets.indexOf(pick) - buckets.indexOf(bucketFor(runs)))]
export const overs = n => Math.floor(n / 6) + '.' + n % 6
const blank = { runs: 0, wickets: 0, legalBalls: 0, striker: 0, partner: 1, overRuns: 0, freeHit: false }
export const initial = () => ({ ...blank, cycle: 1, innings: 1, lastSeq: 0, first: null })
export function ended(s) {
  return s.legalBalls >= oversLimit * 6 || s.wickets >= 10 || (s.innings === 2 && s.runs > s.first.runs)
}
export function nextInnings(s) {
  if (s.innings === 2) return { ...initial(), cycle: s.cycle + 1, lastSeq: s.lastSeq }
  const {runs, wickets, legalBalls} = s
  return { ...s, ...blank, innings: 2, first: {runs, wickets, legalBalls} }
}
export function predictionTarget(s) {
  // A completed over stays open for predictions until a delivery (even a wide) starts it.
  if (ended(s) || s.over === oversLimit) {
    const {cycle, innings} = nextInnings(s)
    return {cycle, innings, over: 1}
  }
  return {cycle: s.cycle, innings: s.innings, over: (s.over || 0) + 1}
}
export function summary(s) {
  const {runs, wickets, legalBalls, innings, cycle, first, freeHit, striker, partner} = s
  const players = teams[innings - 1].players
  return {cycle, innings, runs, wickets, legalBalls, overs: overs(legalBalls),
    runRate: legalBalls ? Number((6 * runs / legalBalls).toFixed(2)) : 0,
    striker: wickets < 10 ? players[striker] : null, nonStriker: players[partner],
    first, target: first ? first.runs + 1 : null, finished: ended(s), freeHit}
}
export function draw(state, random = Math.random) {
  const r = random()
  if (r < .035) return {extraType: 'wide'}
  if (r < .052) return {extraType: 'no-ball', batRuns: random() < .75 ? 0 : 2}
  if (r < .113 && !state.freeHit) return {wicket: true}
  return {batRuns: r < .35 ? 0 : r < .63 ? 1 : r < .76 ? 2 : r < .78 ? 3 : r < .925 ? 4 : 6}
}

// The simulator supports bowled dismissals, single wides and single no-ball penalties.
export function applyBall(state, delivery) {
  const s = ended(state) ? nextInnings(state) : state
  const {batRuns = 0, extraType = null, wicket = false} = delivery
  const legal = !extraType
  if (![null, 'wide', 'no-ball'].includes(extraType) || ![0,1,2,3,4,6].includes(batRuns)
      || (extraType === 'wide' && batRuns) || (wicket && (!legal || batRuns || s.freeHit))) {
    throw new Error('Invalid delivery')
  }
  const over = Math.floor(s.legalBalls / 6) + 1
  const runs = batRuns + Number(!legal)
  const legalBalls = s.legalBalls + Number(legal)
  const complete = legal && legalBalls % 6 === 0
  const wickets = s.wickets + Number(wicket)
  let {striker, partner} = s
  if (wicket && wickets < 10) striker = wickets + 1
  if (batRuns % 2) [striker, partner] = [partner, striker]
  if (complete) [striker, partner] = [partner, striker]
  const after = { ...s, striker, partner, legalBalls, wickets, over, runs: s.runs + runs,
    lastSeq: s.lastSeq + 1, overRuns: (s.over === over ? s.overRuns : 0) + runs,
    freeHit: extraType === 'no-ball' || (s.freeHit && !legal) }
  return {after, batter: s.striker, batRuns, wicket, extraType, complete, over}
}
export function toEvent({after:s, batter, batRuns, wicket, extraType, createdAtMs, commentary, source}) {
  const extras = Number(Boolean(extraType))
  return { type: 'ball', matchId: 'demo', seq: s.lastSeq, cycle:s.cycle, innings:s.innings,
    over:s.over, ball:s.legalBalls - (s.over - 1) * 6 + extras,
    batter:teams[s.innings - 1].players[batter], bowler:teams[2 - s.innings].players[11 - s.over],
    batRuns, extras, extraType, runs:batRuns + extras, legal:!extras, wicket,
    score:summary(s), nextPrediction:predictionTarget(s), createdAtMs,
    commentary:commentary ?? null, source:source ?? null }
}
