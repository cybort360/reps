import {existsSync,renameSync,readFileSync,writeFileSync} from 'node:fs'
import http from 'node:http'
import {randomBytes} from 'node:crypto'
import {networkInterfaces} from 'node:os'
import {pathToFileURL} from 'node:url'
import {US,checkExtras,checkGames,emptyGame,lineup,noExtras} from './ui/draft-rules.mjs'
import {KINDS,NEAR} from './ui/objectives.mjs'
import {banTargets,denials,matchMoments,meetings,roleUsage,scout,standing,teamList} from './prep.mjs'
// Pages live in ui/ and are read per request, so edits show on refresh.
const pages={'/':'room.html','/home':'home.html','/ui/favicon.svg':'favicon.svg','/ui/favicon.png':'favicon.png','/ui/shots/scout.jpg':'shots/scout.jpg','/ui/shots/draft.jpg':'shots/draft.jpg','/ui/shots/rerun.jpg':'shots/rerun.jpg','/ui/shots/brief.jpg':'shots/brief.jpg','/scout':'scout.html','/draft':'draft.html','/rehearse':'rehearse.html','/ui/draft-rules.mjs':'draft-rules.mjs','/ui/prep.js':'prep.js','/brief':'brief.html','/ui/objectives.mjs':'objectives.mjs','/ui/heat.js':'heat.js','/ui/runs.mjs':'runs.mjs','/ui/qr.js':'qr.js','/library':'library.html','/planner':'planner.html','/playbook':'playbook.html','/weekly':'weekly.html','/progress':'progress.html','/me':'me.html','/solo':'solo.html','/ui/app.css':'app.css','/ui/icons.css':'icons.css','/ui/shell.js':'shell.js','/ui/board.js':'board.js'}
const types={jpg:'image/jpeg',png:'image/png',svg:'image/svg+xml',html:'text/html',css:'text/css',js:'text/javascript',mjs:'text/javascript'}
const read=file=>readFileSync(new URL('../work/'+file,import.meta.url))
for(const [file,script] of [['library.json','build-data.mjs'],['drafts.json','build-data.mjs'],['rivers.json','build-data.mjs'],['spots.json','build-data.mjs'],['art/map11.png','get-art.mjs']])if(!existsSync(new URL('../work/'+file,import.meta.url))){console.error('work/'+file+' is missing. Run: node tools/'+script+' (see README.md)');process.exit(1)}
const library=JSON.parse(read('library.json'))
// Void Grub and Baron scenarios are only for match rehearsals. Weekly practice stays on the third dragon.
const rivers=JSON.parse(read('rivers.json')),spots=JSON.parse(read('spots.json'))
const findGame=id=>library.find(q=>q.id===id)||rivers.find(q=>q.id===id)
const images=new Map(),imageType=b=>b[0]===255?'image/jpeg':'image/png' // The hosted demo uses smaller JPEG icons.
const champions=JSON.parse(readFileSync(new URL('../tools/champions.json',import.meta.url)))
for(const {icon:k} of champions)if(existsSync(new URL('../work/icons/'+k+'.png',import.meta.url)))images.set(k,read('icons/'+k+'.png'))
const map=read('art/map11.png'),M='data:image/png;base64,'+map.toString('base64')
function load(q,flip){
 const {T,F,events,take,won}=JSON.parse(read('clips/'+q.id+'.json'))
 const order=a=>flip?a.slice(5).concat(a.slice(0,5)):a
 const indexes=order(q.order)
 const teams=flip?q.teams.slice().reverse():q.teams
 for(const f of F){
   if(flip)[f[1],f[2]]=[f[2],f[1]]
   f[3]=indexes.map(i=>f[3][i])
 }
 if(flip){
  for(const v of Object.values(T))v[2]=1-v[2]
  for(const e of events)if(e[1]>=0)e[1]=1-e[1]
  if(take&&take[1]>=0)take[1]=1-take[1]
  won?.reverse()
 }
 const scene=q.id+'/'+Number(flip)
 const lesson={scene,goal:KINDS[q.kind||'dragon'],teams,spawn:q.spawn,side:flip?(q.side==='blue'?'red':'blue'):q.side,n:flip?2-q.n:q.n,patch:q.patch,league:q.league,N:order(q.N),C:order(q.C),I:order(q.icons).map(k=>'data:'+imageType(images.get(k))+';base64,'+images.get(k).toString('base64')),M,T,frame:F[0]}
 return {lesson,scene,F,events,take,won,start:q.sec,end:F.at(-1)[0]}
}
let game=load(library.find(q=>q.id==='3000378-2'),false)
const lan=process.argv.includes('--lan')
const ip=Object.values(networkInterfaces()).flat().find(a=>a.family==='IPv4'&&!a.internal&&/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(a.address))?.address
const port=Number(process.env.REPS_PORT||4389)
if(lan&&!ip)throw Error('Connect to a private network first.')
// REPS_STATE keeps seats, plans and results in another folder. The public demo gives each visitor their own.
const stateFolder=process.env.REPS_STATE?pathToFileURL(process.env.REPS_STATE.replace(/\/?$/,'/')):new URL('../work/',import.meta.url)
const token=()=>randomBytes(24).toString('hex')
// Seats survive a restart, so players keep their links and private history. --new-seats starts clean.
const seatFile=new URL('seats-'+port+'.json',stateFolder)
const saved=!process.argv.includes('--new-seats')&&existsSync(seatFile)?JSON.parse(readFileSync(seatFile)):null
const coach=saved?.keys[0]||token(),tickets=saved?.tickets||Array.from({length:5},token),keys=saved?.keys||[coach,...Array.from({length:5},token)]
if(saved){const [id,side]=saved.scene.split('/'),q=findGame(id);if(q)game=load(q,side==='1')}
function saveSeats(){
 const temp=new URL(seatFile.href+'.tmp')
 writeFileSync(temp,JSON.stringify({keys,tickets,playerCodes,scene:game.scene,round,practice:activeDrill===null?null:session.id,step:activeDrill,rehearsal}),{mode:0o600,flush:true})
 renameSync(temp,seatFile)
}
const lockTimes=Array(5).fill(null)
const plans=Array(5).fill(null)
// Seats played by REPS or by the coach, for trying a round without five people. These rounds never count as team evidence.
let standins=Array(5).fill(false),coachSeat=null,rehearsal=saved?.rehearsal||null,ruleResults=[],before=null
let round=(saved?.round||0)+1,routes=Array(5).fill(null),open=false,active=Array(5).fill(0),position=game.start,started=0
// REPS_HOST is the public name of a room that runs on a server of its own.
const hosted=process.env.REPS_HOST
const link=process.env.REPS_PUBLIC||'http://'+(lan?ip:'127.0.0.1')+':'+port
function playhead(){return Math.min(game.end,position+(started?(Date.now()-started)/1000*2:0))}
const roles=['Top','Jungle','Mid','Bot','Support']
const clock=s=>Math.floor(s/60)+':'+String(s%60).padStart(2,'0')
const historyFile=new URL('progress-'+port+'.json',stateFolder)
let records=existsSync(historyFile)?JSON.parse(readFileSync(historyFile)):[]
function monday(time,offset=0){
 const d=new Date(time)
 d.setDate(d.getDate()-(d.getDay()+6)%7+offset*7)
 return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')
}
function saveReveal(){
 const at=Date.now(),{teams,spawn}=game.lesson
 const {out,wait}=compare(routes,plans,spawn,game.lesson.goal)
 ruleResults=roundRules.map(evaluateRule)
 const alone=standins.some(Boolean)||coachSeat!==null
 // The previous go at this same moment, so a team can see whether talking it through helped.
 const earlier=rehearsal?prep.runs.findLast(r=>r.scene===game.scene&&r.index===rehearsal.index):!alone&&records.findLast(r=>r.scene===game.scene)
 before=earlier?{calls:earlier.calls,issues:earlier.issues?.length??earlier.checks.length,standins:earlier.standins||0}:null
 if(rehearsal)saveRehearsal(at,out)
 // Weekly practice only understands the third dragon.
 if(alone||game.lesson.goal.kind!=='dragon')return
 const patterns=[]
 for(const f of out){
  if(f.type==='call'){
   for(const a of f.fight)for(const b of f.give)patterns.push('call:'+Math.min(a,b)+Math.max(a,b))
  }else if(f.type==='gap')patterns.push('gap:'+f.ids.slice().sort().join(''))
  else patterns.push('pit')
 }
 for(const i of wait)patterns.push('wait:'+i)
 const next=records.concat({assessment:runningCheck||undefined,drill:runningTarget||undefined,partners:plans.map(p=>p.need),lockTimes:lockTimes.slice(),profiles:playerCodes.map(profileHash),rules:ruleResults,practice:activeDrill===null?undefined:session.id,step:activeDrill??undefined,at,scene:game.scene,teams,calls:plans.map(p=>p.call),patterns,checks:out.map(f=>f.why)})
 const temp=new URL(historyFile.href+'.tmp')
 writeFileSync(temp,JSON.stringify(next),{mode:0o600,flush:true})
 renameSync(temp,historyFile)
 records=next
}
const pit=[804,823],radius=160
const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1])
const units=d=>Math.round(d/.08).toLocaleString('en-US')
const members=list=>list.map(i=>roles[i]).join(', ')
function compare(paths,plans,spawn,{pit,it}=KINDS.dragon){
 const ends=paths.map(p=>p.at(-1)),out=[]
 const group=value=>plans.flatMap((p,i)=>p.call===value?[i]:[])
 const fight=group('contest'),give=group('give'),wait=group('wait')
 if(fight.length&&give.length)out.push({type:'call',title:'Opposite '+it+' calls',ids:[...fight,...give],fight,give,
 why:'Contest · '+members(fight)+'. Concede · '+members(give)+'. These calls require opposite team decisions.',
 ask:'Who makes the final call before '+clock(spawn)+'?'})
 const pairs=new Set()
 plans.forEach(({need},i)=>{
  if(need===-1)return
  const j=need, d=distance(ends[i],ends[j]),key=[i,j].sort().join('-')
  if(pairs.has(key)||d<=radius)return
  pairs.add(key)
  const text=plans[j].need===i?roles[i]+' and '+roles[j]+' expect to pair up':roles[i]+' expects '+roles[j]+' nearby'
  out.push({type:'gap',ids:[i,j],title:roles[i]+' / '+roles[j]+' gap',
   why:text+' at spawn. Their endpoints are '+units(d)+' units apart, beyond the 2,000-unit review radius.',
   ask:'Where should they meet, or who covers instead?'})
 })
 if(fight.length&&!ends.some(p=>distance(p,pit)<=radius)){
  const d=ends.map(p=>distance(p,pit)),i=d.indexOf(Math.min(...d))
  out.push({type:'pit',ids:[...new Set([...fight,i])],nearest:i,title:'No one near '+it,
  why:'Contest · '+members(fight)+'. The closest endpoint belongs to '+roles[i]+', '+units(d[i])+' units from the pit marker.',
  ask:'Is the late approach deliberate? Who takes river first?'})
 }
 return {out,wait}
}

function plannerChoices(week=monday(Date.now())){
 const cutoff=weekShift(week,-7)
 const inRange=r=>monday(r.at)>=cutoff&&monday(r.at)<=week
 const recent=records.filter(inRange)
 const solo=attempts.filter(inRange)
 const topics=needs(recent),targets=priorities(recent),carry=[]

 const groups=new Map()
 for(const a of solo){
  const key=a.hash+'/'+a.id
  if(!groups.has(key))groups.set(key,[])
  groups.get(key).push(a)
 }
 const best=new Map()
 for(const rows of groups.values()){
  const {hash,id}=rows[0]
  const roster=recent.findLast(r=>r.profiles?.[id])?.profiles[id]
  if((roster??profileHash(playerCodes[id]))!==hash)continue
  const team=recent.filter(r=>r.profiles?.[id]===hash&&Number.isFinite(r.lockTimes?.[id]))
  const tracked=soloCorrections(id,hash,week,rows)
  const personal=targets.filter(t=>belongs(t.rule,id)==='Personal'&&(t.rule.trigger===-1||t.rule.trigger===id))
  const waitKey='wait:'+id
  personal.push(topics.find(t=>t.key===waitKey)||{key:waitKey,title:focusName(waitKey)})
  for(const target of personal){
   const rule=target.rule
   const correction=tracked.find(c=>c.key===target.key)
   const title=rule?rule.text:'Choose contest or concede'
   if(correction?.route==='solo'){
    carry.push({key:target.key,role:roles[id],title,status:'Solo priority',targeted:true,
     updated:monday(correction.history.find(x=>typeof x.pass==='boolean').at)})
    Object.defineProperty(target,'soloOnly',{value:true})
    continue
   }
   const targeted=correction?.fixedAt&&correction.solo==='Corrected solo'
   let missed=false,fixedAt=null
   for(const a of rows){
    const pass=rule?a.checks?.find(c=>c.id===rule.id)?.pass:a.call!=='wait'
    if(pass===false){missed=true;fixedAt=null}
    else if(pass===true&&missed&&fixedAt===null)fixedAt=a.at
   }
   if(targeted){
    fixedAt=correction.fixedAt
    Object.defineProperty(target,'soloOnly',{value:true})
   }
   if(fixedAt===null)continue
   const games=new Map(),byWeek=new Map()
   for(const r of team){
    if(r.lockTimes[id]<=fixedAt)continue
    if(targeted&&!correction.tests.some(t=>t.game===r.scene.split('/')[0]&&t.at===r.lockTimes[id]))continue
    const pass=rule?r.rules?.find(c=>c.id===rule.id)?.pass:r.calls[id]!=='wait'
    if(typeof pass!=='boolean')continue
    const gameId=r.scene.split('/')[0]
    games.delete(gameId)
    const w=monday(r.at)
    if(!byWeek.has(w))byWeek.set(w,new Map())
    byWeek.get(w).set(gameId,pass)
    games.set(gameId,{pass,scene:r.scene,w,partners:(r.patterns||[]).flatMap(p=>{
     const [kind,ids]=p.split(':')
     if(!['call','gap'].includes(kind)||!ids.includes(String(id)))return []
     return [p]
    })})
   }
   const latest=[...games.values()]
   const misses=latest.filter(x=>!x.pass)
   if(!latest.length&&!targeted)continue
   const held=latest.length>=2&&latest.slice(-2).every(x=>x.pass)
   const status=!latest.length?'Awaiting team check':held?'Carrying over':(targeted?correction.route==='team':misses.length>=2)?'Needs drills':'Check again'
   const tally=w=>{
    const values=[...(byWeek.get(w)?.values()||[])]
    return {met:values.filter(Boolean).length,n:values.length}
   }
   const examples=latest.slice().reverse().map(x=>({game:x.scene.split('/')[0],week:x.w,pass:x.pass}))
   carry.push({key:target.key,role:roles[id],title,status,targeted:!!targeted,updated:monday(fixedAt),
    now:tally(week),prior:tally(weekShift(week,-1)),met:games.size-misses.length,n:games.size,examples})
   if(status!=='Needs drills')continue
   if(!rule&&!topics.includes(target))topics.push(target)
   const previous=best.get(target.key)
   if(previous&&previous.misses>=misses.length)continue
   const contexts=misses.map(x=>{
    const [key,side]=x.scene.split('/')
    const q=library.find(g=>g.id===key)
    return q?{n:side==='1'?2-q.n:q.n,gap:side==='1'?-q.gap:q.gap}:null
   }).filter(Boolean)
   const pairCounts=new Map()
   for(const m of misses)for(const pair of new Set(m.partners))pairCounts.set(pair,(pairCounts.get(pair)||0)+1)
   const top=[...pairCounts].filter(([,n])=>n>=2).sort((a,b)=>b[1]-a[1])[0]
   const pairing=top?{name:focusName(top[0]),games:top[1],partner:roles[Number(top[0].split(':')[1].replace(String(id),''))]}:null
   const evidence={role:roles[id],fresh:!!targeted,misses:misses.length,scored:games.size,pairing}
   Object.defineProperty(evidence,'contexts',{value:contexts})
   best.set(target.key,evidence)
  }
 }
 for(const t of [...targets,...topics]){
  const evidence=best.get(t.key)
  if(!evidence)continue
  if(!t.rule&&targets.some(other=>other.rule.a===Number(t.key.split(':')[1])&&other.rule.type==='firm'&&best.has(other.key)))continue
  t.transfer=evidence
 }
 const unique=carry.filter(c=>c.targeted||!c.key.startsWith('wait:')||!targets.some(t=>t.rule.type==='firm'&&roles[t.rule.a]===c.role&&carry.some(other=>other.key===t.key)))
 return {topics,targets,carry:unique}
}
function transferOrder(topics,targets){
 return [...targets,...topics].filter(t=>t.transfer).sort((a,b)=>b.transfer.misses-a.transfer.misses||a.transfer.scored-b.transfer.scored)
}
function teamPrompt(target,variant){
 const {role,pairing}=target.transfer
 if(pairing&&variant===1)return 'After lock, ask '+role+' and '+pairing.partner+' to explain their first cue. Where did their plans diverge?'
 if(target.rule?.type==='pit')return [
  'Before reveal, have '+role+' mark the entry. Who covers the approach?',
  'Ask the nearest teammate to name the cue for '+role+' to move.',
  'Run a blind check. Compare the planned handoff with the actual endpoints.'
 ][variant]
 return [
  'Ask '+role+' to name the decision cue after lock. Which teammates used the same cue?',
  'Which teammate should confirm the call from '+role+'? Compare their locked calls.',
  'Repeat without prompting. Did '+role+' make the agreed call, and did the team follow?'
 ][variant]
}
function priorities(source=records){
 const cutoff=monday(Date.now(),-7)
 return book.filter(r=>r.status==='active').map(rule=>{
  const latest=new Map()
  for(const record of source){
   if(source===records&&monday(record.at)<cutoff)continue
   const check=record.rules?.find(c=>c.id===rule.id)
   if(typeof check?.pass==='boolean')latest.set(record.scene.split('/')[0],check.pass)
  }
  const count=[...latest.values()].filter(pass=>!pass).length
  return {key:'rule:'+rule.id,title:rule.text,count,scored:latest.size,rule}
 }).sort((a,b)=>b.count-a.count||a.scored-b.scored)
}
function automatic(topics,targets){
 const gaps=transferOrder(topics,targets)
 if(gaps.length)return gaps.slice(0,3)
 const repeat=targets.filter(t=>!t.soloOnly&&t.count>=2)
 return (repeat.length?repeat:topics.filter(t=>!t.soloOnly)).slice(0,3)
}
function ruleFit(r,p,dist,variant,n){
 const {a,b,type,radius}=r
 const fmt=d=>Math.round(d).toLocaleString('en-US')
 const steps=[600,1500,2600]
 let fit=0,why='',ask=''
 if(type==='gap'||type==='pit'||type==='cover'){
  const apart=type==='gap'
  const who=apart?roles[a]+' and '+roles[b]:type==='pit'?roles[a]:'Nearest teammate'
  const d=apart?Math.hypot(p[a][0]-p[b][0],p[a][1]-p[b][1]):type==='pit'?dist[a]:Math.min(...dist)
  fit=-Math.abs(d-radius-steps[variant])/300-(d<=radius?12:0)
  why=who+' · '+fmt(d)+(apart?' units apart':' units from dragon')+' at freeze. Target at spawn · '+fmt(radius)+' units or less.'
  ask=apart?'Where will the pair meet?':'Who covers the pit, and from which entrance?'
  if(r.trigger!==-1)ask+=' Scored only if '+roles[r.trigger]+' calls contest.'
 }else if(type==='agree'){
  fit=-Math.abs(Math.abs(dist[a]-dist[b])-[1000,2500,4000][variant])/500
  why='Distance to dragon · '+roles[a]+' '+fmt(dist[a])+' units, '+roles[b]+' '+fmt(dist[b])+' units.'
  ask='Which cue should both roles use to choose the same call?'
 }else if(type==='team'){
  fit=n===[1,0,2][variant]?0:-8
  why='Dragon score '+n+' : '+(2-n)+'. The nearest role starts '+fmt(Math.min(...dist))+' units from dragon and the farthest '+fmt(Math.max(...dist))+'.'
  ask='What shared cue decides the call for all five?'
 }else{
  fit=-Math.abs(dist[a]-[2500,4000,5500][variant])/400
  why=roles[a]+' starts '+fmt(dist[a])+' units from dragon.'
  ask=type==='firm'?'Which cue settles the decision?':'How should '+roles[a]+' communicate the agreed call?'
 }
 return {fit,why,ask}
}
const sessionFile=new URL('practice-'+port+'.json',stateFolder)
let session=existsSync(sessionFile)?JSON.parse(readFileSync(sessionFile)):null
let activeDrill=null,positions
function focusName(key){
 const [type,ids='']=key.split(':')
 const label=[...ids].map(i=>roles[i]).join(' / ')
 return {call:label+' opposing calls',gap:label+' spacing',pit:'Dragon coverage',wait:label+' undecided',base:'Team alignment'}[type]
}
function needs(source){
 const recent=source||records.filter(r=>monday(r.at)>=monday(Date.now(),-7))
 const groups=new Map()
 for(const r of recent)for(const key of r.patterns){
  if(!groups.has(key))groups.set(key,new Set())
  groups.get(key).add(r.scene.split('/')[0])
 }
 return [...groups].filter(([,games])=>games.size>=2).map(([key,games])=>({key,count:games.size,title:focusName(key)})).sort((a,b)=>b.count-a.count||a.key.localeCompare(b.key))
}
function recommend(focus,count,c9,skip=[],exclude=null,historyRows=records,blocked=null,offset=0){
 if(!positions)positions=new Map(library.map(q=>{
  const p=JSON.parse(read('clips/'+q.id+'.json')).F[0][3]
  return [q.id,q.order.map(i=>p[i])]
 }))
 const seen=new Set(historyRows.map(r=>r.scene.split('/')[0])),used=new Set()
 const queue=[]
 for(let index=0;index<count;index++){
  const target=focus[index%focus.length],key=target.key
  const [kind,ids='']=key.split(':')
  const variant=(offset+Math.floor(index/focus.length))%3
  let best=null,score=-Infinity
  for(const q of library){
   if(q.id===exclude||blocked?.has(q.id)||used.has(q.id))continue
   for(const flip of [false,true]){
    const side=Number(flip),team=q.teams[side]
    if(c9&&!team.includes('Cloud9'))continue
    if(target.pinned&&target.pinned!==q.id+'/'+side)continue
    const p=positions.get(q.id).slice(side*5,side*5+5)
    if(p.some(a=>!a[2]))continue
    const n=flip?2-q.n:q.n,gap=flip?-q.gap:q.gap
    if(target.rule&&!eligible(target.rule,n,gap))continue
    const dist=p.map(a=>Math.hypot(a[0]-10050,a[1]-4412.5))
    const near=Math.round(Math.min(...dist))
    const [a,b]=[...ids].map(Number)
    let fit=-Math.abs(gap)/2000,why,ask
    if(target.rule){
     const match=ruleFit(target.rule,p,dist,variant,n)
     fit+=match.fit;why=match.why;ask=match.ask
    }else if(kind==='gap'){
     const apart=Math.round(Math.hypot(p[a][0]-p[b][0],p[a][1]-p[b][1]))
     fit-=Math.abs(apart-[3000,4800,6400][variant])/350
     why=roles[a]+' and '+roles[b]+' start '+apart.toLocaleString('en-US')+' units apart.'
     ask='Where should these roles meet if one needs cover?'
    }else if(kind==='pit'){
     fit-=Math.abs(near-[2400,3400,4400][variant])/300
     why='The nearest teammate starts '+near.toLocaleString('en-US')+' units from dragon.'
     ask='If you contest, who enters river first?'
    }else if(kind==='wait'){
     fit-=Math.abs(dist[a]-[2600,4400,5800][variant])/400
     why=roles[a]+' starts '+Math.round(dist[a]).toLocaleString('en-US')+' units from dragon.'
     ask='Which signal gives '+roles[a]+' a firm contest or concede call?'
    }else{
     fit-=n===[1,0,2][variant]?0:8
     if(kind==='call')fit-=Math.abs(Math.abs(dist[a]-dist[b])-2500)/800
     why=kind==='call'?'Distance to dragon · '+roles[a]+' '+Math.round(dist[a]).toLocaleString('en-US')+' units, '+roles[b]+' '+Math.round(dist[b]).toLocaleString('en-US')+' units.':'Compare five independent calls with a '+n+' : '+(2-n)+' dragon score.'
     ask=kind==='call'?'What shared cue should settle the call for both roles?':'Which cue should decide whether all five commit?'
    }
    if(target.transfer){
     const contexts=target.transfer.contexts
     if(contexts.length){
      const ref=contexts[contexts.length-1-index%contexts.length]
      fit-=(n===ref.n?0:7)+Math.min(10,Math.abs(ref.gap-gap)/800)
     }
     ask=teamPrompt(target,variant)
    }
    fit-=seen.has(q.id)?100:0;fit-=skip.includes(q.id)?50:0

    if(fit>score){
     score=fit;best={transfer:target.transfer,ruleId:target.rule?.id,scored:target.scored,id:q.id,flip,team,opponent:q.teams[1-side],sec:q.sec,n,gap,key,title:target.title,count:target.count,why,ask,seen:seen.has(q.id),league:q.league,icons:q.icons.slice(side*5,side*5+5)}
    }
   }
  }
  if(!best)throw Error('No eligible games')
  used.add(best.id);queue.push(best)
 }
 return queue
}
function practiceView(){
 const {topics,targets}=plannerChoices()
 const results=session?session.queue.map((d,i)=>{
  const r=records.find(r=>r.practice===session.id&&r.step===i)
  if(!r)return null
  const same=r.calls.every(c=>c===r.calls[0]&&c!=='wait')
  const check=d.follow?.fresh?assessmentCheck(r,d):d.follow?followScore(d,r):d.ruleId?r.rules?.find(c=>c.id===d.ruleId):d.transfer&&d.key.startsWith('wait:')?{pass:!r.patterns.includes(d.key),why:d.transfer.role+' chose '+namesOfCalls[r.calls[Number(d.key.split(':')[1])]]}:undefined
  return {same,check,repeat:d.ruleId?check?.pass===false:d.key==='base'?!same:r.patterns.includes(d.key),calls:r.calls.map(c=>c==='give'?'Concede':c==='wait'?'Undecided':'Contest')}
 }):[]
 return {topics,targets,autoFocus:automatic(topics,targets).map(t=>t.key),session,results,activeDrill,round,open,schedule:scheduleSummary(topics,targets)}
}
function storeSession(next){
 if(next.focus==='auto'||next.week)rememberAdvice(next.queue)
 const tmp=new URL(sessionFile.href+'.tmp')
 writeFileSync(tmp,JSON.stringify(next),{mode:0o600,flush:true})
 renameSync(tmp,sessionFile)
 session=next
}

function ruleText(r){
 const a=roles[r.a],b=roles[r.b]
 const contexts={any:'Every drill',ahead:'Ahead in gold',behind:'Behind in gold',close:'Within 1,000 gold',tied:'Dragons 1 : 1',lead:'Dragons 2 : 0',trail:'Dragons 0 : 2'}
 const check={
  agree:a+' and '+b+' choose the same firm call',
  firm:a+' chooses contest or concede',
  team:'All five choose the same firm call',
  contest:a+' calls contest',give:a+' calls concede',
  gap:a+' and '+b+' finish within '+r.radius+' units of each other',
  pit:a+' finishes within '+r.radius+' units of dragon',
  cover:'At least one role finishes within '+r.radius+' units of dragon'
 }
 return contexts[r.context]+(r.trigger===-1?'':' · If '+roles[r.trigger]+' calls contest')+' · '+check[r.type]
}
const bookFile=new URL('playbook-'+port+'.json',stateFolder)
let book=existsSync(bookFile)?JSON.parse(readFileSync(bookFile)):[]
function eligible(r,n=game.lesson.n,gold=game.lesson.frame[1]-game.lesson.frame[2]){
 return {any:true,ahead:gold>0,behind:gold<0,close:Math.abs(gold)<=1000,tied:n===1,lead:n===2,trail:n===0}[r.context]
}
function freezeBook(){return game.lesson.goal.kind!=='dragon'?[]:book.filter(r=>r.status==='active'&&eligible(r))}
let roundRules=freezeBook()
function bookView(){return {round,topics:needs(),targets:priorities(),rules:book,checks:records.filter(r=>r.rules?.length).map(({at,scene,teams,rules})=>({at,scene,teams,rules}))}}
function saveBook(next){
 const temp=new URL(bookFile.href+'.tmp')
 writeFileSync(temp,JSON.stringify(next),{mode:0o600,flush:true})
 renameSync(temp,bookFile)
 book=next
}
function changeRule(body,send){
 let next=book.slice()
 if(body.action==='draft'){
  const {type,a,b,context,trigger,radius,note,source}=body
  const validRole=i=>Number.isInteger(i)&&i>=0&&i<5
  if(!['agree','firm','team','contest','give','gap','pit','cover'].includes(type)||
     !['any','ahead','behind','close','tied','lead','trail'].includes(context)||
     !validRole(a)||!validRole(b)||!(trigger===-1||validRole(trigger))||
     (['agree','gap'].includes(type)&&a===b)||![1000,1500,2000,2500,3000].includes(radius)||
     (trigger!==-1&&!['pit','cover','gap'].includes(type))||
     typeof note!=='string'||note.length>160||typeof source!=='string'||
     (source!==''&&!records.some(r=>r.patterns.includes(source))))return send(400,'Check the roles and conditions.')
  const r={id:token(),type,a,b,context,trigger,radius,note:note.trim(),source,status:'draft',created:Date.now()}
  r.text=ruleText(r)
  if(book.some(x=>x.status!=='archived'&&x.text===r.text))return send(409,'This rule already exists.')
  next.push(r)
 }else{
  const i=book.findIndex(r=>r.id===body.rule)
  if(i<0||book[i].status!==body.from||book[i].status==='archived')return send(409,'Rule changed. Refresh the playbook.')
  if(body.action==='agreeRule'&&(body.confirmed!==true||book[i].status!=='draft'))return send(400,'Confirm agreement first.')
  next[i]={...book[i],status:body.action==='agreeRule'?'active':'archived',changed:Date.now()}
 }
 try{saveBook(next)}catch{return send(500,'Unable to save the playbook. Check disk access.')}
 return send(200,bookView())
}
function evaluateRule(r){
 const {type,a,b,radius,trigger}=r
 const label=i=>roles[i]+' '+({contest:'contest',give:'concede',wait:'undecided'}[plans[i].call])
 const result=(pass,why)=>({id:r.id,pass,why})
 if(trigger!==-1&&plans[trigger].call!=='contest')return result(null,label(trigger)+'. Contest condition absent.')
 if(['pit','gap','cover'].includes(type)){
  const ends=routes.map(p=>p.at(-1))
  const d=type==='gap'?distance(ends[a],ends[b]):type==='pit'?distance(ends[a],pit):Math.min(...ends.map(p=>distance(p,pit)))
  const who=type==='gap'?roles[a]+' / '+roles[b]:type==='pit'?roles[a]:roles[ends.findIndex(p=>distance(p,pit)===d)]
  return result(d<=radius*.08,who+' · '+Math.round(d/.08).toLocaleString('en-US')+' units '+(type==='gap'?'apart':'from dragon')+' · limit '+radius)
 }
 const ids=type==='team'?[0,1,2,3,4]:type==='agree'?[a,b]:[a]
 const expected=['contest','give'].includes(type)?type:plans[a].call
 return result(expected!=='wait'&&ids.every(i=>plans[i].call===expected),ids.map(label).join(' · '))
}

function weekShift(week,n){return new Date(Date.parse(week)+604800000*n).toISOString().slice(0,10)}
function weeklyReport(selected,requested=null){
 const today=monday(Date.now()),week=selected||today
 const first=records.length?monday(records[0].at):today
 const oldest=first<weekShift(today,-7)?first:weekShift(today,-7)
 if(!/^\d{4}-\d{2}-\d{2}$/.test(week)||week<oldest||week>today||!Number.isFinite(Date.parse(week))||weekShift(week,0)!==week||new Date(week).getUTCDay()!==1)return null
 const since=weekShift(week,-7),prior=weekShift(week,-1)
 const recent=records.filter(r=>monday(r.at)>=since&&monday(r.at)<=week)
 const current=recent.filter(r=>monday(r.at)===week),previous=recent.filter(r=>monday(r.at)===prior)
 const gameId=r=>r.scene.split('/')[0]
 const sample=r=>({game:gameId(r),teams:r.teams,at:r.at})
 function summary(rows){
  const last=[...new Map(rows.map(r=>[gameId(r),r])).values()]
  return {rounds:rows.length,games:last.length,same:last.filter(r=>r.calls.every(c=>c!=='wait'&&c===r.calls[0])).length}
 }
 function checks(rule,rows){
  const latest=new Map()
  let skips=0
  for(const r of rows){
   const check=r.rules?.find(c=>c.id===rule.id)
   if(!check)continue
   if(check.pass===null){skips++;continue}
   latest.set(gameId(r),{...sample(r),pass:check.pass,why:check.why})
  }
  const examples=[...latest.values()].sort((a,b)=>Number(a.pass)-Number(b.pass)||b.at-a.at)
  const met=examples.filter(x=>x.pass).length
  return {met,n:latest.size,miss:latest.size-met,skips,examples}
 }
 const rules=[]
 for(const rule of book){
  const now=checks(rule,current),prev=checks(rule,previous),span=checks(rule,recent)
  if(!now.n&&!now.skips&&!prev.n&&!span.n&&(rule.status!=='active'||monday(rule.changed||rule.created)>week))continue
  const status=now.n>=3&&now.met/now.n>=.8?'Sticking':now.miss>=2?'Needs practice':now.n<3?'Limited evidence':'Watch'
  rules.push({id:rule.id,title:rule.text,active:rule.status==='active',now,prev,span,status})
 }
 rules.sort((a,b)=>b.now.miss-a.now.miss||b.now.n-a.now.n)
 const patterns=[]
 for(const key of new Set(current.flatMap(r=>r.patterns))){
  const hits=recent.filter(r=>r.patterns.includes(key))
  const games=new Set(hits.map(gameId))
  if(games.size<2)continue
  const now=hits.filter(r=>monday(r.at)===week)
  const latest=new Map(current.map(r=>[gameId(r),r]))
  const examples=[...new Map(now.map(r=>[gameId(r),r])).values()].map(r=>({...sample(r),calls:r.calls,still:latest.get(gameId(r)).patterns.includes(key)}))
  const weeks=new Set(hits.map(r=>monday(r.at))).size
  patterns.push({key,title:focusName(key),examples,count:examples.length,remaining:examples.filter(e=>e.still).length,weeks,total:games.size,previous:new Set(hits.filter(r=>monday(r.at)===prior).map(gameId)).size})
 }
 patterns.sort((a,b)=>b.remaining-a.remaining||b.count-a.count||b.weeks-a.weeks)
 const choices=plannerChoices(week)
 const priorities=transferOrder(choices.topics,choices.targets)
 if(requested&&!priorities.some(t=>t.key===requested))return null
 const preferred=priorities.find(t=>t.key===requested)||priorities[0]
 const carry=choices.carry.map(row=>{
  const target=priorities.find(t=>t.key===row.key)
  return {...row,pairing:target?.transfer.pairing,selected:row.key===preferred?.key}
 }).sort((a,b)=>Number(b.selected)-Number(a.selected)||Number(b.status==='Needs drills')-Number(a.status==='Needs drills')||b.now.n-a.now.n)
 const held=new Set(carry.filter(x=>x.status==='Carrying over').map(x=>x.key))
 for(const t of [...choices.topics,...choices.targets])if(t.soloOnly&&!t.transfer)held.add(t.key)
 const targetRules=rules.filter(r=>!held.has('rule:'+r.id)&&r.active&&r.status!=='Sticking'&&(r.now.miss>=2||r.span.miss>=2&&r.now.miss>0))
 const targetPatterns=patterns.filter(p=>p.remaining&&!held.has(p.key))
 const backlog=rules.filter(r=>!held.has('rule:'+r.id)&&r.active&&r.span.miss>=2&&r.now.n===0).sort((a,b)=>b.span.miss-a.span.miss)
 let focus,reason
 if(preferred){
  focus=preferred
  const t=focus.transfer
  reason=t.role+' corrected this decision solo, then missed '+t.misses+' of '+t.scored+' team games.'+(t.pairing?' '+t.pairing.name+' appeared in '+t.pairing.games+' of those misses.':'')+' Aim for two consecutive passes in different games.'
 }else if(targetRules.length||(!targetPatterns.length&&backlog.length)){
  const r=targetRules[0]||backlog[0],stats=r.now.miss>=2?r.now:r.span
  focus={key:'rule:'+r.id,title:r.title,rule:book.find(x=>x.id===r.id),count:stats.miss,scored:stats.n}
  reason='Missed in '+stats.miss+' of '+stats.n+' scored games '+(stats===r.now?'this week.':'over eight weeks.')+' Aim for three scored passes. Skips need another attempt.'
 }else if(targetPatterns.length){
  const p=targetPatterns[0]
  focus={key:p.key,title:p.title,count:p.count}
  reason='Still present on the last attempt in '+p.remaining+' of '+p.count+' affected games. Check for a repeat after each reveal.'
 }else{
  focus={key:'base',title:'Team alignment',count:0}
  reason=current.length?'No unresolved repeat takes priority. Test five matching calls across three dragon scores.':'No reveals this week. Establish a baseline across three dragon scores.'
 }
 const plan=followSchedule(choices.topics,choices.targets,week)
 const routed=carry.some(c=>c.targeted)
 const scheduled=!requested&&(plan.managed.size>0||routed)
 let queue=[],blocked=''
 if(scheduled){
  try{queue=automaticQueue(choices.topics,choices.targets,3,false,week,plan)}
  catch(e){
   if(!['No fresh games','No eligible games'].includes(e.message))throw e
   blocked='Too few eligible games. Open Practice to choose a different focus.'
  }
  const fresh=queue.filter(q=>q.follow?.fresh).length
  reason=[queue.some(q=>q.transfer?.fresh&&!q.follow?.fresh)?'A solo correction broke down in fresh team practice. Rehearse the decision together.':'',
   queue.some(q=>q.follow?.status==='Returned')?'Returning mistakes come first, ranked by misses in fresh games.':'',
   queue.some(q=>q.follow?.resume)?'Unfinished drills retain the original game and side.':'',
   fresh?'The last slot tests a fix in an unseen game. Keep the target private until reveal.':'',
   plan.managed.size>new Set([...plan.drills,...plan.checks,...plan.pending].map(t=>t.key)).size?'Fixes already verified this week rest until the next review.':'',
   plan.checks.length>fresh?'Other checks stay in the planner for later sessions.':''].filter(Boolean).join(' ')
  if(!blocked&&week!==today)blocked='Historical preview. Open the current week to build a plan with fresh games.'

 }else queue=recommend([focus],3,false,week===today?session?.queue.map(d=>d.id):[],null,records.filter(r=>monday(r.at)<=week))
 for(const row of carry){
  row.slots=queue.flatMap((q,i)=>q.key===row.key&&!q.follow?.fresh?[i+1]:[])
  row.selected=row.slots.length>0
  row.previewable=priorities.some(t=>t.key===row.key)
 }
 const follow=followUps(week)
 follow.outcomes=recommendationOutcomes(week)
 for(const r of follow.outcomes){
  if(!r.active)continue
  const slots=queue.flatMap((q,i)=>q.key===r.source.key&&q.follow?[i+1]:[])
  if(r.mode==='Solo'&&r.pending)r.next='Unfinished · My report'
  else if(slots.length&&r.source.same(plan.last||{profiles:playerCodes.map(profileHash)}))r.next='Team plan · '+slots.join(', ')
 }
 if(scheduled)follow.rows.forEach((r,i)=>{
  if(r.closed||!r.active)return
  const source=plan.rows[i]
  if(!targetRoles(source.origin).every(k=>source.owner.profiles?.[k]&&source.owner.profiles[k]===plan.last?.profiles?.[k])){
   r.next='On hold for the original lineup.'
   return
  }
  const slots=queue.flatMap((q,j)=>q.follow&&q.key===r.key?[j+1]:[])
  r.next=slots.length?'Next plan · '+(slots.length===1?'slot ':'slots ')+slots.join(', '):
   r.status==='Holding'&&source.retentionDone?'Weekly check complete.':'Waiting for an open slot.'
 })
 return {scheduled,manual:!!requested,blocked,follow,carry,focus:scheduled?null:preferred?.key||null,week,today,oldest,zone:Intl.DateTimeFormat().resolvedOptions().timeZone,current:summary(current),previous:summary(previous),rules,patterns,reason,queue,round,previousSession:session?.id??null}
}

import {createHash} from 'node:crypto'
const playerCodes=saved?.playerCodes||Array.from({length:5},()=>randomBytes(16).toString('hex'))
const profileHash=code=>createHash('sha256').update(code).digest('hex')
function belongs(rule,i){
 if(['cover','team'].includes(rule.type))return 'Team'
 if(['gap','agree'].includes(rule.type))return [rule.a,rule.b].includes(i)?'Pair':null
 return rule.a===i?'Personal':null
}
function restoreProfile(id,code,send){
 if(typeof code!=='string'||!(/^[0-9a-f]{32}$/.test(code)))return send(400,'Enter the 32-character recovery code.')
 if(playerCodes[id]===code)return send(200,true)
 if(routes[id]||records.some(r=>r.profiles?.includes(profileHash(playerCodes[id]))))return send(409,'Use a fresh seat before your first submission.')
 if(!attempts.some(a=>a.hash===profileHash(code))&&!records.some(r=>r.profiles?.includes(profileHash(code))))return send(404,'No completed rounds found for this code.')
 if(playerCodes.includes(code))return send(409,'Profile already assigned. Ask the coach to replace the earlier seat.')
 playerCodes[id]=code;saveSeats()
 return send(200,true)
}
function myReport(id,selected){
 const today=monday(Date.now()),week=selected||today
 const hash=profileHash(playerCodes[id])
 const linked=records.filter(r=>r.profiles?.includes(hash))
 const soloRows=attempts.filter(a=>a.hash===hash)
 const first=monday(Math.min(linked[0]?.at??Date.now(),soloRows[0]?.at??Date.now()))
 const oldest=first<weekShift(today,-7)?first:weekShift(today,-7)
 if(!/^\d{4}-\d{2}-\d{2}$/.test(week)||week<oldest||week>today||!Number.isFinite(Date.parse(week))||weekShift(week,0)!==week||new Date(week).getUTCDay()!==1)return null
 const recent=linked.flatMap(r=>{
  const w=monday(r.at)
  if(w<weekShift(week,-7)||w>week)return []
  const i=r.profiles.indexOf(hash)
  return [{w,i,at:r.lockTimes?.[i]??r.at,game:r.scene.split('/')[0],call:r.calls[i],match:r.teams.join(' vs '),patterns:r.patterns.filter(k=>k==='pit'?r.calls[i]==='contest':k.split(':')[1]?.includes(String(i))),rules:r.rules||[]}]
 })
 const current=recent.filter(x=>x.w===week)
 const latest=rows=>[...new Map(rows.map(x=>[x.game,x])).values()]
 const evidence=x=>({game:x.game,match:x.match,w:x.w,role:roles[x.i],call:x.call})
 const patterns=[]
 for(const key of new Set(recent.flatMap(x=>x.patterns))){
  const hits=recent.filter(x=>x.patterns.includes(key)),examples=latest(hits)
  if(examples.length<2)continue
  const relevant=latest(recent.filter(x=>key==='pit'||key.split(':')[1].includes(String(x.i))))
  const remaining=relevant.filter(x=>x.patterns.includes(key)).length
  patterns.push({key,title:focusName(key),count:examples.length,remaining,now:latest(hits.filter(x=>x.w===week)).length,examples:examples.reverse().map(evidence)})
 }
 patterns.sort((a,b)=>b.remaining-a.remaining||b.now-a.now||b.count-a.count)
 const results=[]
 for(const rule of book){
  const checks=recent.flatMap(x=>{
   const c=x.rules.find(v=>v.id===rule.id)
   return c&&belongs(rule,x.i)?[{...evidence(x),pass:c.pass,why:c.why}]:[]
  })
  if(!checks.length)continue
  const scored=latest(checks.filter(c=>c.pass!==null)),missed=scored.filter(c=>!c.pass)
  const now=scored.filter(c=>c.w===week)
  results.push({id:rule.id,title:rule.text,scope:belongs(rule,roles.indexOf(checks[0].role)),active:rule.status==='active',
   eligible:!!belongs(rule,id),count:missed.length,scored:scored.length,skips:checks.filter(c=>c.pass===null).length,
   now:now.length,nowMiss:now.filter(c=>!c.pass).length,examples:missed.reverse()})
 }
 results.sort((a,b)=>b.count-a.count||b.nowMiss-a.nowMiss)
 const roleRows=recent.filter(x=>x.i===id)
 const follow=playerFollow(id,hash,week)
 const corrections=soloCorrections(id,hash,week,soloRows)
 routeSolo(follow,corrections)
 resumePersonal(follow,id,hash,week)
 const eligible=results.filter(x=>x.active&&x.eligible&&!follow.managed.has('rule:'+x.id)).map(x=>{
  const scored=latest(roleRows.flatMap(row=>{
   const c=row.rules.find(c=>c.id===x.id)
   return typeof c?.pass==='boolean'?[{game:row.game,pass:c.pass}]:[]
  }))
  return {...x,count:scored.filter(c=>!c.pass).length,scored:scored.length}
 }).filter(x=>x.count).sort((a,b)=>b.count-a.count)
 const own=eligible.find(x=>x.scope==='Personal'&&x.count>=2)
 const pattern=patterns.filter(x=>!follow.managed.has(x.key)).map(x=>({...x,
  count:latest(roleRows.filter(row=>row.patterns.includes(x.key))).length,
  remaining:latest(roleRows).filter(row=>row.patterns.includes(x.key)).length
 })).filter(x=>x.count>=2&&x.remaining).sort((a,b)=>b.remaining-a.remaining)[0]
 const choice=own||eligible.find(x=>x.count>=2)||(!pattern&&eligible[0])
 let target,reason,goal
 if(choice){
  const rule=book.find(r=>r.id===choice.id)
  target={key:'rule:'+rule.id,rule,title:rule.text,count:choice.count,scored:choice.scored}
  reason=choice.scope+' check missed in '+choice.count+' of '+choice.scored+' scored games.'
  goal=choice.scope==='Personal'?'Check your decision after each solo attempt.':'Rehearse your part. Only a team reveal verifies this shared rule.'
 }else if(pattern){
  target=pattern;reason='This pattern appeared in '+pattern.count+' games and persisted in '+pattern.remaining+'.'
  goal={gap:'Name a meeting point with your partner before drawing.',call:'Agree on one cue for contesting or conceding.',wait:'Make a firm call before spawn.',pit:'If contesting, agree who enters river first.'}[pattern.key.split(':')[0]]
 }else{
  target={key:follow.managed.has('wait:'+id)?'base':'wait:'+id,title:roles[id]+' decision practice',count:0}
  reason='Practice a firm '+roles[id]+' call across different dragon setups.'
  goal='Make three firm calls and explain the cue behind each one.'
 }
 const queue=playerQueue(id,week,follow,{...target,reason,goal},soloRows)
 const mixed=new Set(queue.map(q=>q.target)).size>1
 if(queue.length){
  target={title:mixed?'Your practice priorities':queue[0].target}
  reason=mixed?'Each drill below explains which decision to rehearse and why.':queue[0].reason
  goal=mixed?'Use solo practice to prepare. Verify fixes in fresh team games.':queue[0].goal
 }else{
  target={title:'No available scenarios'}
  reason='No eligible games outside the current room and saved team session.'
  goal=''
 }
 return {soloTotal:attempts.filter(a=>a.hash===hash).length,today,week,oldest,round,zone:Intl.DateTimeFormat().resolvedOptions().timeZone,role:roles[id],canRestore:!linked.length&&!routes[id],
  total:linked.length,rounds:current.length,games:latest(current).length,firm:latest(current).filter(x=>x.call!=='wait').length,
  corrections,follow:follow.rows,progress:trainingProgress(id,week,soloRows,recent),patterns,results,queue,reason,goal,target:target.title}
}

function playerFollow(id,hash,week){
 const plan=followSchedule([],[],week)
 const rows=[],targets=new Map(),managed=new Set()
 for(const r of plan.rows){
  if(r.owner.profiles?.[id]!==hash)continue
  const rule=r.origin.ruleId?book.find(b=>b.id===r.origin.ruleId):null
  const scope=rule?belongs(rule,id):!targetRoles(r.origin).includes(id)?null:
   r.key==='pit'?'Team':r.key.startsWith('wait:')?'Personal':'Pair'
  if(!scope)continue
  const same=targetRoles(r.origin).every(k=>r.owner.profiles[k]&&r.owner.profiles[k]===plan.last?.profiles?.[k])
  const paused=r.closed?'Earlier block':!r.active?'Archived':!same?'Lineup changed':''
  const {week:start,title,status,practiceMet,practiceN,misses}=r
  const tests=r.tests.map(({game,pass,why})=>({game,pass,why}))
  const row={start,title,scope,status,practiceMet,practiceN,misses,tests,paused,slots:[]}
  rows.push(row)
  if(paused)continue
  managed.add(r.key)
  const total=tests.length
  const reason=status==='Returned'?'The latest fresh game exposed the same mistake. '+misses+' of '+total+' checks missed.':
   status==='Holding'?'The last two fresh games passed. Rehearse the same cue in a different setup.':
   status==='Mixed'?'One pass since the last miss. Practice the cue for a second clean decision.':
   status==='One pass'?'One fresh game passed. Repeat the decision before the next team check.':
   practiceN?practiceMet+' of '+practiceN+' coached attempts passed. No fresh result yet.':'No scored team check yet. Rehearse your decision.'
  targets.set(r.key,{key:r.key,title,rule,row,reason,goal:scope==='Personal'?'Make your call independently and check your decision after locking.':'Practice your part. Only a team reveal verifies this shared decision.'})
 }
 const mine=list=>list.map(t=>targets.get(t.key)).filter(Boolean)
 return {rows,managed,drills:mine(plan.drills),checks:mine(plan.checks)}
}
function playerQueue(id,week,follow,base,soloRows){
 const {drills,checks}=follow
 const history=records.filter(r=>monday(r.at)<=week)
 const blocked=new Set([game.scene.split('/')[0],...(session?.queue||[]).map(q=>q.id)])
 // Reserve the default blind check even before the coach saves a session.
 const live=monday(Date.now())
 const choices=plannerChoices(live)
 const plan=followSchedule(choices.topics,choices.targets,live)
 if(plan.managed.size){
  for(const row of followUps(live).rows)if(row.suggestion)blocked.add(row.suggestion.id)
 }
 if(plan.checks.length){
  try{
   for(const q of automaticQueue(choices.topics,choices.targets,3,false,live,plan)){
    if(q.follow?.fresh)blocked.add(q.id)
   }
  }catch(e){if(!['No eligible games','No fresh games'].includes(e.message))throw e}
 }
 const available=drills.filter(t=>!t.pinned||!blocked.has(t.pinned.split('/')[0]))
 const focus=available.length?available.slice(0,checks.length?2:3):[base]
 const mix=checks.length?[focus[0],focus[1]||(focus[0].resume?base:focus[0]),checks[0]]:focus
 if(mix.some(t=>t.resume)){
  const fillers=mix.filter(t=>!t.resume)
  const extra={key:'base',title:roles[id]+' decision practice',reason:'Practice a firm call in a different setup.',goal:'Choose contest or concede before spawn.'}
  while(mix.length<3)mix.push(fillers[0]||extra)
 }
 const queue=[]
 // Repeated targets use different starting distances or dragon scores.
 const seen=new Map()
 for(let i=0;i<3;i++){
  const t=mix[i%mix.length]
  const unavailable=new Set(blocked)
  for(const future of mix.slice(i+1))if(future.pinned)unavailable.add(future.pinned.split('/')[0])
  const variant=seen.get(t.key)||0
  seen.set(t.key,variant+1)
  let d
  try{
   d=recommend([t],1,false,[],null,history,unavailable,variant)[0]
  }catch(e){
   if(e.message!=='No eligible games')throw e
   continue
  }
  blocked.add(d.id)
  const row=t.row
  if(row)row.slots.push(queue.length+1)
  if(t.correction)t.correction.slots.push(queue.length+1)
  queue.push({game:d.id,team:d.team,opponent:d.opponent,clock:clock(d.sec),
   champion:library.find(q=>q.id===d.id).C[id+(d.flip?5:0)],why:d.why,ask:d.ask,
   soloCount:soloRows.filter(a=>monday(a.at)<=week&&a.id===id&&a.scene===d.id+'/'+Number(d.flip)).length,
   target:t.title,goal:t.goal,reason:t.reason,label:t.resume?'Rescheduled solo':t.correction?'Solo priority':row?row.scope+' · '+row.status:'Role practice'})
  Object.defineProperties(queue.at(-1),{focus:{value:t.key},priority:{value:!!(t.correction||t.resume)},scene:{value:d.id+'/'+Number(d.flip)}})
 }
 return queue
}

function routeSolo(follow,corrections){
 const repeat=corrections.filter(c=>c.route==='solo').sort((a,b)=>
  b.returns-a.returns||b.misses-a.misses||b.history[0].at-a.history[0].at)
 const solo=repeat.map(c=>{
  const {key,title,misses,returns}=c
  const rule=book.find(b=>'rule:'+b.id===key)
  const row=follow.drills.concat(follow.checks).find(t=>t.key===key)?.row
  const scored=c.history.filter(x=>typeof x.pass==='boolean').length
  return {key,title,rule,row,correction:c,
   reason:misses+' of '+scored+' targeted solo attempts missed.'+(returns?' The mistake returned after a pass.':' The latest attempt still missed.'),
   goal:rule?'Apply the rule independently and review the result after locking.':'Choose contest or concede before spawn.'}
 })
 const replaced=new Set(corrections.filter(c=>c.route||c.active&&c.fixedAt).map(c=>c.key))
 for(const key of replaced)follow.managed.add(key)
 follow.drills=[...solo,...follow.drills.filter(t=>!replaced.has(t.key))]
 follow.checks=follow.checks.filter(t=>!repeat.some(c=>c.key===t.key))
}

function resumePersonal(follow,id,hash,week){
 const pending=[]
 for(const r of recommendationOutcomes(week)){
  if(!r.active||r.mode!=='Solo'||!r.pending)continue
  const {ids,people,key,ruleId,remaining}=r.source
  if(ids[0]!==id||people[0]!==hash)continue
  const existing=[...follow.drills,...follow.checks].find(t=>t.key===key)
  const rule=book.find(b=>b.id===ruleId)
  const target={...existing,key,rule,title:r.title,resume:true,
   reason:'Unfinished solo practice from last week. '+(existing?.reason||'Revisit the same decision.'),
   goal:existing?.goal||'Lock your own decision and review the target after reveal.'}
  follow.managed.add(key)
  follow.drills=follow.drills.filter(t=>t.key!==key)
  follow.checks=follow.checks.filter(t=>t.key!==key)
  for(const a of remaining.length?remaining:[{}])pending.push({...target,pinned:a.scene})
 }
 const order=t=>t.correction?.returns?0:t.resume?1:2
 follow.drills=[...pending,...follow.drills].sort((a,b)=>order(a)-order(b))
}

const attemptsFile=new URL('solo-'+port+'.json',stateFolder)
let attempts=existsSync(attemptsFile)?JSON.parse(readFileSync(attemptsFile)):[]
const soloSessions=Array(5).fill(null)
const namesOfCalls={give:'Concede',contest:'Contest',wait:'Undecided'}
const posToMap=p=>[p[0]*.08,(14700-p[1])*.08]
function soloResult(r,id,call,end,frame){
 const {type,a,b,trigger,radius}=r
 const row=(status,why)=>({text:r.text,status,why})
 if(trigger===id&&call!=='contest')return row('Skipped','Your call did not trigger this rule.')
 const conditional=trigger!==-1&&trigger!==id
 const prefix=conditional?'If '+roles[trigger]+' contests, ':''
 if(['team','agree'].includes(type)){
  if(call==='wait')return row('No firm call','An undecided call cannot match a firm call.')
  return row('Needs teammates','Your call was '+namesOfCalls[call]+'. '+(type==='team'?'Four other calls are needed.':roles[id===a?b:a]+' must make the same call.'))
 }
 if(type==='gap'){
  const j=id===a?b:a,player=frame[3][j]
  if(!player[2])return row('Needs teammate',roles[j]+' was down at the recorded sample.')
  const dist=distance(end,posToMap(player))
  return row('Reference only',prefix+'your endpoint is '+units(dist)+' units from recorded '+roles[j]+' at '+clock(frame[0])+'. Limit '+radius+'. No live partner plan.')
 }
 if(type==='cover'||type==='pit'){
  const d=distance(end,pit),inside=d<=radius*.08
  const detail=prefix+'your endpoint is '+units(d)+' units from dragon. Limit '+radius+'.'
  if(conditional)return row('Conditional',detail+' The triggering call is unknown.')
  if(type==='cover')return row(inside?'Covered by you':'Needs teammates',detail+(inside?'':' Another player might cover.'))
  return row(inside?'Met':'Missed',detail)
 }
 const pass=type==='firm'?call!=='wait':type===call
 return row(pass?'Met':'Missed','You chose '+namesOfCalls[call]+'.')
}
function focusResult(pending,checks,call,end){
 const {focus,rules}=pending
 const [kind,key]=focus.split(':')
 const decision='You chose '+namesOfCalls[call]+'.'
 const shared=why=>({pass:null,status:'Needs team check',why})
 if(kind==='rule'){
  const i=rules.findIndex(r=>r.id===key),check=checks[i]
  if(!check||check.status==='Skipped')return {pass:null,status:'Skipped',why:check?.why||'The rule does not apply to this setup.'}
  if(!['Met','Missed'].includes(check.status))return shared(check.why)
  return {pass:check.status==='Met',why:check.why}
 }
 if(kind==='wait'||kind==='base')return {pass:call!=='wait',why:decision+' The goal is a firm contest or concede call.'}
 if(kind==='pit'){
  if(call!=='contest')return {pass:null,status:'Skipped',why:decision+' Coverage applies on a contest.'}
  return shared('Your route ends '+units(distance(end,pit))+' units from dragon. The team needs one player within 2,000 units.')
 }
 if(kind==='gap')return shared('Compare your endpoint with your partner’s locked route in team practice. Aim for a gap of 2,000 units or less.')
 return shared(decision+' Compare both locked calls in team practice.')
}
function attemptFeedback(pending,checks,call,end,history){
 const result=focusResult(pending,checks,call,end)
 const previous=history.findLast(h=>typeof h.pass==='boolean')
 const status=result.status||(result.pass?
  previous?.pass===false?'Corrected on retry':previous?'Held on retry':'Met solo':
  previous?.pass===true?'Missed again':previous?'Still missed':'Missed')
 return {...result,status,number:history.length+1,previous:previous?.status||null}
}
async function soloRequest(req,id,send){
 if(req.method!=='POST')return send(405,'POST required.')
 let raw=''
 for await(const chunk of req){raw+=chunk;if(raw.length>45000)return send(413,'Route too long')}
 if(keys[id+1]!==req.headers.authorization?.slice(7))return send(403,'Seat changed.')
 let body
 try{body=JSON.parse(raw)}catch{return send(400,'Bad request')}
 const hash=profileHash(playerCodes[id])
 if(req.url==='/solo-start'){
  if(![0,1,2].includes(body?.index)||typeof body.week!=='string')return send(400,'Select a recommended drill.')
  const report=myReport(id,body.week),q=report?.queue[body.index]
  if(!q||q.game!==body.game||q.team!==body.team)return send(409,'Recommendations changed. Return to My report for the latest drills.')
  const meta=library.find(v=>v.id===q.game)
  const flip=meta.teams[1]===q.team
  const {lesson}=load(meta,flip)
  const rules=book.filter(r=>r.status==='active'&&belongs(r,id)&&eligible(r,lesson.n,lesson.frame[1]-lesson.frame[2]))
  const nonce=token()
  const history=attempts.filter(a=>a.hash===hash&&a.id===id&&a.scene===lesson.scene&&a.focus===q.focus&&a.feedback).map(a=>a.feedback)
  soloSessions[id]={hash,meta,flip,rules,nonce,focus:q.focus,history}
  return send(200,{lesson,nonce,id,attempt:history.length+1,label:q.label,reason:q.reason,why:q.why,goal:q.goal,target:q.target,ask:q.ask,rules:rules.map(({text,note})=>({text,note})),queue:report.queue})
 }
 const pending=soloSessions[id]
 if(!pending||pending.hash!==hash||pending.nonce!==body?.nonce)return send(409,'This drill expired. Start a fresh attempt.')
 if(pending.meta.id===game.scene.split('/')[0])return send(409,'Your coach selected this game. Return to My report for another drill.')
 const {path,call}=body
 if(!Object.hasOwn(namesOfCalls,call)||typeof call!=='string'||!Array.isArray(path)||!path.length||path.length>1200||!path.every(p=>Array.isArray(p)&&p.length===2&&p.every(n=>Number.isFinite(n)&&n>=0&&n<=1200)))return send(400,'Draw a route and choose a call.')
 const {F,events,take,lesson}=load(pending.meta,pending.flip),spawn=lesson.spawn
 const sample=F.reduce((a,b)=>Math.abs(b[0]-spawn)<Math.abs(a[0]-spawn)?b:a)
 const end=path.at(-1),point=sample[3][id],real=posToMap(point)
 const checks=pending.rules.map(r=>soloResult(r,id,call,end,sample))
 const personal=checks.filter((x,i)=>belongs(pending.rules[i],id)==='Personal'&&(x.status==='Met'||x.status==='Missed'))
 const scoredChecks=checks.flatMap((c,i)=>personal.includes(c)?[{id:pending.rules[i].id,pass:c.status==='Met',why:c.why}]:[])
 const feedback=attemptFeedback(pending,checks,call,end,pending.history)
 const stats={at:Date.now(),focus:pending.focus,feedback,checks:scoredChecks,hash,id,scene:lesson.scene,call,met:personal.filter(x=>x.status==='Met').length,scored:personal.length}
 const next=attempts.concat(stats)
 const tmp=new URL(attemptsFile.href+'.tmp')
 writeFileSync(tmp,JSON.stringify(next),{mode:0o600,flush:true})
 renameSync(tmp,attemptsFile)
 attempts=next;soloSessions[id]=null
 return send(200,{frames:F,events,take,feedback,checks,call,met:stats.met,scored:stats.scored,sample:sample[0],real:point[2]?real:null,
  offset:point[2]?units(distance(end,real)):null,realPit:point[2]?units(distance(pit,real)):null,planPit:units(distance(end,pit))})
}

function trainingProgress(id,week,soloRows,teamRows){
 const from=weekShift(week,-7)
 const solo=soloRows.filter(a=>a.id===id&&monday(a.at)>=from&&monday(a.at)<=week).map(a=>({
  at:a.at,w:monday(a.at),game:a.scene.split('/')[0],call:a.call,checks:a.checks||[],met:a.met,scored:a.scored,legacy:!a.checks
 }))
 const rules=book.filter(r=>belongs(r,id)==='Personal'&&(r.trigger===-1||r.trigger===id))
 const ids=new Set(rules.map(r=>r.id))
 const team=teamRows.filter(a=>a.i===id).map(a=>{
  const checks=a.rules.filter(c=>ids.has(c.id)&&typeof c.pass==='boolean')
  return {game:a.game,w:a.w,at:a.at,call:a.call,checks,scored:checks.length,met:checks.filter(c=>c.pass).length}
 })
 function firstGames(rows){
  const games=new Map()
  for(const a of rows)if(!games.has(a.game))games.set(a.game,a)
  return [...games.values()]
 }
 function stats(rows){
  const first=firstGames(rows)
  const sum=k=>first.reduce((n,a)=>n+a[k],0)
  return {games:first.length,retries:rows.length-first.length,firm:first.filter(a=>a.call!=='wait').length,met:sum('met'),n:sum('scored')}
 }
 const weeks=Array.from({length:8},(_,i)=>{
  const w=weekShift(week,i-7)
  return {w,solo:stats(solo.filter(a=>a.w===w)),team:stats(team.filter(a=>a.w===w))}
 })
 const comparisons=[]
 const metrics=[...rules,{id:'decision',text:'Choose contest or concede',status:'active'}]
 for(const rule of metrics){
  const firm=rule.id==='decision'
  const outcomes=rows=>rows.flatMap(a=>{
   const c=firm?{pass:a.call!=='wait',why:'Call · '+namesOfCalls[a.call]}:a.checks.find(x=>x.id===rule.id)
   if(typeof c?.pass!=='boolean')return []
   return [{at:a.at,game:a.game,w:a.w,pass:c.pass,why:c.why}]
  })
  const practice=outcomes(solo),group=outcomes(team)
  if(!practice.length)continue
  const byGame=new Map(practice.map(x=>[x.game,x]))
  const first=firstGames(practice)
  const corrected=first.filter(a=>!a.pass&&byGame.get(a.game).pass).length
  const later=group.filter(a=>a.at>practice[0].at)
  const tests=firstGames(later).map(a=>{
   const previous=practice.findLast(p=>p.at<a.at)
   return {...a,solo:previous,newGame:!practice.some(p=>p.game===a.game&&p.at<a.at)}
  })
  const misses=tests.filter(a=>!a.pass).length
  const afterPass=tests.filter(a=>a.solo.pass&&!a.pass).length
  comparisons.push({title:rule.text,active:rule.status==='active',firm,corrected,firstMet:first.filter(a=>a.pass).length,
   soloMet:[...byGame.values()].filter(a=>a.pass).length,soloGames:first.length,tests:tests.reverse(),misses,afterPass,
   latest:practice.at(-1),prior:group.length-later.length})
 }
 comparisons.sort((a,b)=>Number(b.active)-Number(a.active)||b.misses-a.misses||b.afterPass-a.afterPass||Number(a.firm)-Number(b.firm))
 return {weeks,comparisons,legacy:solo.filter(a=>a.legacy).length}
}

// Only targeted attempts carry a focus and an explicit solo verdict.
function soloCorrections(id,hash,week,soloRows){
 const from=weekShift(week,-7)
 const groups=new Map(),seen=new Set(),fresh=[]
 const gameOf=x=>x.scene?.split('/')[0]
 for(const a of soloRows){
  if(a.id!==id||!a.focus||!a.feedback||monday(a.at)>week)continue
  if(monday(a.at)<from)continue
  const focus=a.focus==='base'?'wait:'+id:a.focus
  if(!groups.has(focus))groups.set(focus,[])
  groups.get(focus).push(a)
 }
 for(const r of records){
  const game=gameOf(r)
  if(seen.has(game)||monday(r.at)>week)continue
  seen.add(game)
  if(r.profiles?.[id]!==hash||r.drill||(r.practice&&!r.assessment))continue
  const at=r.lockTimes?.[id]
  if(!Number.isFinite(at)||soloRows.some(a=>a.at<=at&&gameOf(a)===game))continue
  fresh.push({r,at,game})
 }
 const rows=[]
 for(const [key,all] of groups){
  const [kind,ruleId]=key.split(':')
  const rule=kind==='rule'?book.find(b=>b.id===ruleId):null
  if(kind==='rule'&&(!rule||!belongs(rule,id)))continue
  const title=rule?.text||(['wait','base'].includes(kind)?roles[id]+' · Make a firm call':focusName(key))
  const history=[],tests=[]
  let last=null,fixedAt=null,returns=0,misses=0,corrections=0
  for(const a of all){
   const {pass,status,why}=a.feedback
   history.push({game:gameOf(a),at:a.at,pass,status,why})
   if(typeof pass!=='boolean')continue
   if(pass&&(last===false||status==='Corrected on retry')){
    fixedAt=a.at
    corrections++
   }
   if(!pass){
    misses++
    if(last===true)returns++
   }
   last=pass
  }
  if(!history.length)continue
  if(fixedAt)for(const {r,at,game} of fresh){
   if(at<=fixedAt)continue
   const check=rule?r.rules?.find(c=>c.id===ruleId):{pass:r.calls[id]!=='wait',why:'You chose '+namesOfCalls[r.calls[id]]+'.'}
   if(typeof check?.pass==='boolean')tests.push({at,game,pass:check.pass,why:check.why})
  }
  const solo=last===false?(returns?'Returned solo':misses>=2?'Repeated miss':'Missed solo'):
   last===true?(fixedAt?'Corrected solo':'Met solo'):'Unscored'
  const team=!fixedAt?'No solo correction yet':!tests.length?'Awaiting team check':
   !tests.at(-1).pass?'Returned in team practice':tests.at(-2)?.pass?'Holding in team practice':'One team pass'
  const personal=rule?belongs(rule,id)==='Personal'&&(rule.trigger===-1||rule.trigger===id):kind==='wait'&&Number(ruleId)===id
  const eligible=personal&&(!rule||rule.status==='active')
  const route=!eligible?null:last===false&&(misses>=2||returns)?'solo':
   last===true&&fixedAt&&tests.at(-1)?.pass===false?'team':null
  rows.push({route,slots:[],title,active:!rule||rule.status==='active',solo,team,misses,returns,corrections,fixedAt,
   history:history.reverse(),tests:tests.reverse()})
  Object.defineProperty(rows.at(-1),'key',{value:key})
 }
 const priority=x=>Number(x.active)*(x.tests[0]?.pass===false?3:x.history[0].pass===false?2:1)
 return rows.sort((a,b)=>priority(b)-priority(a)||b.history[0].at-a.history[0].at)
}

// Snapshot the focus at launch so replacing a planner queue cannot relabel a reveal.
let runningTarget=null,runningCheck=null
function snapshotTarget(d){
 if(!d)return null
 return {key:d.key,title:d.title,ruleId:d.ruleId,baseline:d.key==='base'}
}
function targetRoles(target){
 if(target.ruleId){
  const rule=book.find(r=>r.id===target.ruleId)
  if(!rule)return []
  return roles.flatMap((_,i)=>belongs(rule,i)||rule.trigger===i?[i]:[])
 }
 const ids=target.key.split(':')[1]
 return ids?[...ids].map(Number):[0,1,2,3,4]
}
function followScore(t,r){
 const [kind,ids='']=t.key.split(':')
 const [i,j]=[...ids].map(Number)
 if(t.ruleId){
  const check=r.rules?.find(c=>c.id===t.ruleId)
  return check?{pass:check.pass,why:check.why}:{pass:null,why:'Rule outside this scenario or inactive.'}
 }
 if(kind==='wait')return {pass:r.calls[i]!=='wait',why:roles[i]+' chose '+namesOfCalls[r.calls[i]]+'.'}
 if(kind==='call'){
  const why=[i,j].map(k=>roles[k]+' · '+namesOfCalls[r.calls[k]]).join(' / ')
  return {pass:r.calls[i]==='wait'||r.calls[j]==='wait'?null:r.calls[i]===r.calls[j],why}
 }
 if(kind==='gap'){
  if(!r.patterns.includes(t.key)&&r.partners?.[i]!==j&&r.partners?.[j]!==i)return {pass:null,why:'Neither role requested this pairing.'}
  const pass=!r.patterns.includes(t.key)
  return {pass,why:pass?'Requested partners finished within 2,000 units.':'Requested partners finished more than 2,000 units apart.'}
 }
 if(kind==='pit'){
  if(!r.calls.includes('contest'))return {pass:null,why:'No contest call.'}
  const pass=!r.patterns.includes('pit')
  return {pass,why:pass?'A rotation covered dragon.':'Nobody finished within 2,000 units of dragon.'}
 }
 return {pass:null,why:'No measurable target.'}
}
function practicedSolo(profiles,week){
 const roster=new Set((profiles||[]).filter(Boolean))
 return attempts.filter(a=>roster.has(a.hash)&&monday(a.at)<=week).map(a=>a.scene.split('/')[0])
}
function followUps(week,suggest=true){
 const prior=weekShift(week,-1),today=monday(Date.now())
 const seen=new Set(),fresh=[],groups=new Map()
 const gameId=r=>r.scene.split('/')[0]
 const attemptsThisWeek=records.filter(r=>monday(r.at)<=week)
 let unknown=0
 for(const [order,r] of attemptsThisWeek.entries()){
  const w=monday(r.at),id=gameId(r)
  if(!seen.has(id)&&w===week&&(!r.practice||r.assessment)&&!r.drill)fresh.push({order,r})
  seen.add(id)
  if(r.assessment||(w!==prior&&w!==week)||((!r.practice||r.assessment)&&!r.drill))continue
  const d=r.drill||(r.practice===session?.id?snapshotTarget(session?.queue[r.step]):null)
  if(!d){unknown++;continue}
  if(d.key==='base')continue
  const ids=targetRoles(d)
  const identity=ids.map(i=>r.profiles?.[i]).join('/')
  const tag=w+'|'+d.key+'|'+identity
  const earlier=groups.get(tag)
  if(earlier&&fresh.some(x=>x.order>earlier.last&&ids.every(i=>x.r.profiles?.[i]===r.profiles?.[i])&&followScore(d,x.r).pass!==null)){
   groups.delete(tag)
   groups.set('closed'+order,earlier)
  }
  if(!groups.has(tag))groups.set(tag,{w,d,ids,drills:[]})
  const g=groups.get(tag)
  g.last=order;g.origin=r;g.drills.push(r)
 }
 const rows=[]
 for(const g of groups.values()){
  const {w,d,ids,origin}=g
  const same=r=>ids.length&&ids.every(i=>origin.profiles?.[i]&&r.profiles?.[i]===origin.profiles[i])
  const nextBlock=[...groups.values()].find(x=>x.last>g.last&&x.d.key===d.key&&same(x.origin))
  const info=r=>({scheduled:r.assessment?.key===d.key,game:gameId(r),teams:r.teams,at:r.at,...followScore(d,r)})
  const drills=g.drills.map(info),tests=[]
  let changed=0,skipped=0
  for(const {r,order} of fresh){
   if(order<=g.last||nextBlock&&order>=attemptsThisWeek.indexOf(nextBlock.drills[0]))continue
   if(!same(r)){changed++;continue}
   const e=info(r)
   if(e.pass===null){skipped++;continue}
   tests.push(e)
  }
  const last=tests.at(-1),misses=tests.filter(t=>!t.pass).length
  const status=!last?'Awaiting check':!last.pass?'Returned':tests.length>=2&&tests.at(-2).pass?'Holding':misses?'Mixed':'One pass'
  const rule=d.ruleId?book.find(b=>b.id===d.ruleId):null
  const active=!d.ruleId||rule?.status==='active'
  const row={week:w,key:d.key,title:d.title,drills,tests,misses,status,changed,skipped,active,closed:!!nextBlock,
   practiceMet:drills.filter(x=>x.pass).length,practiceN:drills.filter(x=>x.pass!==null).length}
  if(!suggest){
   Object.defineProperties(row,{origin:{value:d},owner:{value:origin}})
   row.retentionDone=tests.some((e,i)=>e.scheduled&&i>=2&&tests[i-1].pass&&tests[i-2].pass)
  }
  if(suggest&&active&&!nextBlock&&week===today&&status!=='Holding'){
   const blocked=new Set([...seen,...practicedSolo(origin.profiles,week),game.scene.split('/')[0],...(session?.queue||[]).map(v=>v.id)])
   const target={...d,rule,count:misses,scored:tests.length}
   try{
    const [q]=recommend([target],1,false,[],null,records,blocked)
    row.suggestion={id:q.id,flip:q.flip,team:q.team,opponent:q.opponent}
   }catch(e){if(e.message!=='No eligible games')throw e}
  }
  rows.push(row)
 }
 rows.sort((a,b)=>a.week.localeCompare(b.week)||b.misses-a.misses)
 return {prior,rows,unknown}
}

// Store only issued priorities. The profile references never leave the server.
const adviceFile=new URL('recommendations-'+port+'.json',stateFolder)
let advice=existsSync(adviceFile)?JSON.parse(readFileSync(adviceFile)):[]
function rememberAdvice(queue,solo=[],at=Date.now()){
 const week=monday(at),last=records.at(-1)
 const roster=roles.map((_,i)=>last?.profiles?.[i]||profileHash(playerCodes[i]))
 const next=advice.slice()
 function add(mode,key,title,ids,scene,owner){
  const people=ids.map(i=>owner||roster[i])
  if(!ids.length||people.some(p=>!p))return
  if(next.some(a=>a.week===week&&a.mode===mode&&a.key===key&&a.scene===scene&&a.people.join('/')===people.join('/')))return
  next.push({week,at,mode,key,title,ids,people,scene})
 }
 for(const q of queue){
  if(q.key==='base'||q.follow?.fresh)continue
  add('Team',q.key,q.title,targetRoles(q),q.id+'/'+Number(q.flip))
 }
 for(const c of solo){
  const i=roles.indexOf(c.role)
  if(i>=0&&c.status==='Solo priority')add('Solo',c.key,c.title,[i],c.scene,c.owner)
 }
 if(next.length===advice.length)return
 const tmp=new URL(adviceFile.href+'.tmp')
 writeFileSync(tmp,JSON.stringify(next),{mode:0o600,flush:true})
 renameSync(tmp,adviceFile)
 advice=next
}
function rememberPersonal(view,id){
 const solo=view.queue.filter(q=>q.priority).map(q=>({
  key:q.focus,title:q.target,role:roles[id],status:'Solo priority',owner:profileHash(playerCodes[id]),scene:q.scene
 }))
 rememberAdvice([],solo)
}
function recommendationOutcomes(week){
 const prior=weekShift(week,-1),groups=new Map()
 for(const a of advice){
  if(a.week!==prior)continue
  const tag=[a.mode,a.key,...a.people].join('/')
  if(!groups.has(tag))groups.set(tag,[])
  groups.get(tag).push(a)
 }
 const seen=new Set(),fresh=[],through=records.filter(r=>monday(r.at)<=week)
 for(const r of through){
  const game=r.scene.split('/')[0]
  if(!seen.has(game)&&monday(r.at)===week&&!r.drill&&(!r.practice||r.assessment))fresh.push(r)
  seen.add(game)
 }
 const rows=[]
 for(const list of groups.values()){
  const {mode,key,title,ids,people,at}=list[0]
  const solo=mode==='Solo',ruleId=key.startsWith('rule:')?key.slice(5):undefined
  const active=!ruleId||book.some(b=>b.id===ruleId&&b.status==='active')
  const same=r=>ids.every((id,j)=>r.profiles?.[id]===people[j])
  const relevant=attempts.filter(a=>people.includes(a.hash)&&monday(a.at)<=week)
  const trained=solo?relevant.filter(a=>a.at>at&&a.id===ids[0]&&a.feedback&&
   (a.focus===key||a.focus==='base'&&key==='wait:'+ids[0])):
   through.filter(r=>r.drill?.key===key&&same(r)&&list.some(a=>a.scene===r.scene&&a.at<r.at))
  const scored=trained.map(r=>({at:r.at,pass:solo?r.feedback.pass:followScore({key,ruleId},r).pass})).filter(x=>typeof x.pass==='boolean')
  const last=scored.at(-1)
  const tests=[]
  let changed=0,skipped=0
  if(last)for(const r of fresh){
   if(r.at<=last.at)continue
   if(!same(r)){changed++;continue}
   const locks=ids.map(id=>r.lockTimes?.[id])
   const game=r.scene.split('/')[0]
   if(!locks.every(t=>Number.isFinite(t)&&t>last.at)||relevant.some(a=>a.scene?.split('/')[0]===game&&a.at<=r.at)){skipped++;continue}
   const check=followScore({key,ruleId},r)
   if(typeof check.pass!=='boolean'){skipped++;continue}
   tests.push({game,teams:r.teams,at:r.at,...check})
  }
  const status=!trained.length?'Not started':!last?'Unscored':!tests.length?
   (!last.pass?(solo?'Still missing solo':'Needs rehearsal'):changed?'Lineup changed':'Awaiting check'):
   !tests.at(-1).pass?'Returned':tests.at(-2)?.pass?'Holding':tests.some(t=>!t.pass)?'Mixed':'One pass'
  const progress=solo?(!trained.length?'Pending':!last?'Unscored':last.pass?'Corrected solo':'Needs solo work'):
   new Set(trained.map(r=>r.scene)).size+' of '+list.length+' games revealed'
  const assigned=list.filter(a=>a.scene)
  const remaining=assigned.filter(a=>!trained.some(r=>r.scene===a.scene&&r.at>a.at))
  const pending=assigned.length?remaining.length:!trained.length?1:0
  rows.push({mode,title,pending,role:ids.map(i=>roles[i]).join(' / '),active,status,progress,tests,changed,skipped})
  Object.defineProperty(rows.at(-1),'source',{value:{key,ruleId,ids,people,last,remaining,same,prior}})
 }
 return rows
}

function followSchedule(topics,targets,week=monday(Date.now())){
 const {rows}=followUps(week,false)
 const drills=[],checks=[],managed=new Set()
 const last=records.findLast(r=>monday(r.at)<=week)
 for(const row of rows){
  if(!row.active||row.closed||!row.origin)continue
  const ids=targetRoles(row.origin)
  if(!ids.length||!ids.every(i=>row.owner.profiles?.[i]&&row.owner.profiles[i]===last?.profiles?.[i]))continue
  const {key,title,status,misses}=row
  const rule=row.origin.ruleId?book.find(r=>r.id===row.origin.ruleId):null
  const base=[...targets,...topics].find(t=>t.key===key)
  const target={...base,key,title,rule,count:misses,scored:row.tests.length}
  const follow={status,week:row.week,misses,games:row.tests.length,met:row.practiceMet,drills:row.practiceN}
  managed.add(key)
  if(status==='Returned'||(status==='Awaiting check'&&row.practiceN&&row.practiceMet<row.practiceN)){
   drills.push({...target,follow})
  }else if(status!=='Holding'||!row.retentionDone){
   checks.push({...target,follow:{...follow,fresh:true}})
  }
 }
 const pending=priorWork(week,topics,targets,last,drills,checks,managed)
 drills.sort((a,b)=>b.follow.misses-a.follow.misses||b.follow.games-a.follow.games)
 const urgency={'Mixed':0,'One pass':1,'Awaiting check':2,'Holding':3}
 checks.sort((a,b)=>urgency[a.follow.status]-urgency[b.follow.status]||a.follow.week.localeCompare(b.follow.week))
 const other=automatic(topics.filter(t=>!managed.has(t.key)),targets.filter(t=>!managed.has(t.key)))
 return {drills,checks,pending,managed,other,rows,last}
}
function automaticQueue(topics,targets,count,c9,week=monday(Date.now()),plan=followSchedule(topics,targets,week)){
 const {drills,checks,other,pending}=plan
 const live=week===monday(Date.now())
 const history=live?records:records.filter(r=>monday(r.at)<=week)
 const skip=live?session?.queue.map(d=>d.id)||[]:[]
 const chosen=[],blocked=new Set(history.map(r=>r.scene.split('/')[0]))
 for(const id of practicedSolo(plan.last?.profiles||playerCodes.map(profileHash),week))blocked.add(id)
 if(live)blocked.add(game.scene.split('/')[0])
 const games=new Set()
 const resume=pending.filter(t=>{
  const [id,side]=t.pinned.split('/')
  const q=library.find(g=>g.id===id)
  if(!q||games.has(id)||c9&&!q.teams[Number(side)].includes('Cloud9')||live&&id===game.scene.split('/')[0])return false
  games.add(id)
  return true
 })
 for(const t of resume)blocked.add(t.pinned.split('/')[0])
 const slots=Math.min(checks.length,Math.ceil(count/3))
 for(const t of checks){
  if(chosen.length>=slots)break
  try{
   const [item]=recommend([t],1,c9,skip,null,history,blocked)
   blocked.add(item.id)
   chosen.push({...item,follow:t.follow,ask:'Keep the target private until reveal. Compare the five independent plans afterward.'})
  }catch(e){if(e.message!=='No eligible games')throw e}
 }
 if(chosen.length<slots)throw Error('No fresh games')
 const gaps=other.filter(t=>t.transfer?.fresh)
 const capacity=count-chosen.length
 const first=[...drills.filter(t=>t.follow.status==='Returned'),...gaps]
 const rest=drills.filter(t=>t.follow.status!=='Returned')
 let focus
 if(resume.length){
  const baseline={key:'base',title:'Team alignment',count:0}
  const fill=[...first,...rest,...other.filter(t=>!gaps.includes(t))]
  focus=[...first,...resume,...rest].slice(0,capacity)
  for(let i=0;focus.length<capacity;i++)focus.push(fill.length?fill[i%fill.length]:baseline)
 }else focus=drills.length?[...drills,...gaps].slice(0,capacity):other.slice()
 if(!focus.length)focus.push({key:'base',title:'Team alignment',count:0})
 const reserved=new Set(chosen.map(q=>q.id))
 const queue=resume.length?focus.map((t,i)=>{
  const unavailable=new Set(reserved)
  for(const next of focus.slice(i+1))if(next.pinned)unavailable.add(next.pinned.split('/')[0])
  const [item]=recommend([t],1,c9,skip,null,history,unavailable,focus.slice(0,i).filter(x=>x.key===t.key).length)
  reserved.add(item.id)
  return item
 }):recommend(focus,count-chosen.length,c9,skip,null,history,reserved)
 queue.forEach((d,i)=>{
  const follow=focus[i%focus.length].follow
  if(follow)d.follow=follow
 })
 return queue.concat(chosen)
}
function scheduleSummary(topics,targets){
 const {drills,checks,managed,pending}=followSchedule(topics,targets)
 if(!managed.size)return null
 const summary=t=>({title:t.title,...t.follow})
 return {drills:drills.map(summary),checks:checks.map(summary),pending:pending.map(summary),
  resting:managed.size-new Set([...drills,...checks,...pending].map(t=>t.key)).size}
}
function assessmentCheck(r,d){
 if(d.follow.mode){
  const match=advice.some(a=>a.week===d.follow.week&&a.mode===d.follow.mode&&a.key===d.key&&a.ids.every((id,i)=>r.profiles?.[id]===a.people[i]))
  return match?followScore(d,r):{pass:null,why:'Lineup changed. Restore the same players for this check.'}
 }
 const origin=records.findLast(x=>x.at<r.at&&x.drill?.key===d.key&&monday(x.at)===d.follow.week)
 if(!origin||!targetRoles(d).every(i=>origin.profiles?.[i]&&origin.profiles[i]===r.profiles?.[i]))
  return {pass:null,why:'Lineup changed. Restore the same players for this check.'}
 return followScore(d,r)
}

// Resolve last week's issued work against completed sessions before ranking.
function priorWork(week,topics,targets,last,drills,checks,managed){
 const roster=last||{profiles:playerCodes.map(profileHash)}
 const results=recommendationOutcomes(week).sort((a,b)=>Number(b.mode==='Team')-Number(a.mode==='Team'))
 const pending=[]
 for(const r of results){
  if(!r.active||!r.source.same(roster))continue
  const {key,ruleId,prior,remaining}=r.source
  const base=[...targets,...topics].find(t=>t.key===key)
  const target={...base,key,title:r.title,rule:book.find(b=>b.id===ruleId)}
  const misses=r.tests.filter(x=>!x.pass).length
  const follow={week:prior,status:r.status,mode:r.mode,games:r.tests.length,misses}
  if(r.mode==='Team'&&remaining.length){
   managed.add(key)
   const check=checks.findIndex(t=>t.key===key)
   if(check>=0)checks.splice(check,1)
   for(const a of remaining)pending.push({...target,pinned:a.scene,follow:{...follow,resume:true}})
   continue
  }
  if(managed.has(key)||pending.some(t=>t.key===key)||!r.source.last)continue
  if(r.status==='Returned'){
   managed.add(key)
   drills.push({...target,follow})
  }else if(['Holding','One pass','Mixed','Awaiting check'].includes(r.status)){
   managed.add(key)
   const verified=r.tests.some((e,i)=>i>=2&&r.tests[i-1].pass&&r.tests[i-2].pass&&
    records.some(x=>x.at===e.at&&x.assessment?.key===key))
   if(!verified)checks.push({...target,follow:{...follow,fresh:true}})
  }
 }
 return pending
}

if(saved?.practice&&saved.practice===session?.id&&!records.some(r=>r.practice===session.id&&r.step===saved.step)){
 activeDrill=saved.step
 const drill=session.queue[activeDrill]
 runningCheck=drill.follow?.fresh?snapshotTarget(drill):null
 runningTarget=runningCheck?null:snapshotTarget(drill)
}
saveSeats()

// Match prep: one plan at a time, holding the opponent, the drafted series and every rehearsal of it.
const drafts=JSON.parse(read('drafts.json')),usage=roleUsage(drafts),opponents=teamList(drafts),known=new Set(champions.map(c=>c.name)),tags=Object.fromEntries(champions.map(c=>[c.name,c.tags]))
const prepFile=new URL('prep-'+port+'.json',stateFolder)
let prep=existsSync(prepFile)?JSON.parse(readFileSync(prepFile)):null
if(rehearsal?.plan!==prep?.id)rehearsal=null
function savePrep(next){
 const temp=new URL(prepFile.href+'.tmp')
 writeFileSync(temp,JSON.stringify(next),{mode:0o600,flush:true})
 renameSync(temp,prepFile)
 prep=next
}
const scouted=new Map()
// What each team loses to a ban. The log is shared, so every count can be traced to its games.
function banView(team){
 const view=denials(drafts,team,60)
 return view&&{games:view.games,log:view.log,targets:banTargets(view).slice(0,24)}
}
function scoutTeam(team,limit){
 const key=team+'/'+limit
 if(!scouted.has(key))scouted.set(key,scout(drafts,team,limit))
 return scouted.get(key)
}
function rosterAlive(q,flip){
 const p=JSON.parse(read('clips/'+q.id+'.json')).F[0][3]
 return q.order.slice(flip?5:0,flip?10:5).every(i=>p[i][2])
}
const aliveCache=new Map()
function momentsFor(index,kind='dragon'){
 const plan=prep?.games[index];if(!plan)return null
 const ours=lineup(plan,0,usage),theirs=lineup(plan,1,usage)
 if(ours.some(c=>!c))return []
 const alive=(q,flip)=>{const k=q.id+flip;if(!aliveCache.has(k))aliveCache.set(k,rosterAlive(q,flip));return aliveCache.get(k)}
 const seen=new Set([...records.map(r=>r.scene),...prep.runs.map(r=>r.scene)].map(s=>s.split('/')[0]))
 return matchMoments(kind==='dragon'?library:rivers.filter(q=>q.kind===kind),ours,theirs,{side:plan.side,opponent:opponents.find(t=>t.id===prep.opponent)?.name,seen,alive,tags})
}
function saveRehearsal(at,issues){
 const {plan,index,shared}=rehearsal
 if(prep?.id!==plan)return
 const run={at,index,kind:game.lesson.goal.kind,scene:game.scene,teams:game.lesson.teams,n:game.lesson.n,shared,calls:plans.map(p=>p.call),issues:issues.map(({type,ids})=>({type,ids})),standins:standins.filter(Boolean).length}
 savePrep({...prep,runs:[...prep.runs,run]})
}
// Where the opponent usually stands in this fight, from the side they are on here. Leaves out the game on screen.
function usualSpots(){
 if(!rehearsal||!prep)return null
 const {goal,side}=game.lesson,theirs=side==='blue'?'red':'blue',id=game.scene.split('/')[0].replace(/-(grubs|baron)$/,'')
 const view=standing(drafts,spots,prep.opponent,goal.kind,40,id),games=view.games.filter(g=>g.side===theirs)
 return {name:view.name,side:theirs,roster:view.roster,spots:games.map(g=>g.at),near:meetings(view,routes.map(p=>p.at(-1)),theirs)}
}
// Stand-ins walk where the real player walked. Their call is read from where they were when dragon spawned.
function fillSeats(keep,only=[0,1,2,3,4]){
 const at=game.F.findLast(f=>f[0]<=game.lesson.spawn)||game.F[0],spot=p=>[p[0]*.08,(14700-p[1])*.08].map(v=>Math.max(0,Math.min(1200,Math.round(v))))
 const near=i=>distance(spot(at[3][i]),game.lesson.goal.pit)<=NEAR
 for(let i=0;i<5;i++){
  if(i===keep||!only.includes(i)||routes[i]||Date.now()-active[i]<5000)continue
  const walk=game.F.filter(f=>f[0]<=at[0]).map(f=>spot(f[3][i]))
  const path=walk.filter((p,k)=>!k||k===walk.length-1||distance(p,walk[k-1])>7)
  routes[i]=path;plans[i]={call:near(i)?'contest':'give',need:{1:2,4:3}[i]??-1};lockTimes[i]=Date.now();standins[i]=true
 }
}

const server=http.createServer((req,res)=>respond(req,res).catch(e=>{
 // A player closing the tab mid-send lands here. It must not take the room down with it.
 if(!req.aborted)console.error(e)
 if(res.headersSent||req.aborted)return res.destroy()
 res.writeHead(500,{'Content-Type':'application/json'});res.end('"Something went wrong. Try again."')
}))
async function respond(req,res){
 res.setHeader('Cache-Control','no-store')
 res.setHeader('Referrer-Policy','no-referrer')
 res.setHeader('X-Frame-Options','DENY')
 if(hosted)res.setHeader('X-Reps','1')
 const send=(status,value)=>{res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(value))}
 if(!['127.0.0.1:'+port,'localhost:'+port,...(lan?[ip+':'+port]:[]),...(hosted?[hosted]:[])].includes(req.headers.host))return send(403,'Invalid host')
 const pathname=req.url.split('?')[0],file=pages[pathname]
 if(file&&req.method==='GET'){
  res.writeHead(200,{'Content-Type':types[file.split('.').at(-1)]+'; charset=utf-8'})
  return res.end(readFileSync(new URL('ui/'+file,import.meta.url)))
 }
 if(req.url.startsWith('/icons/')&&images.has(req.url.slice(7))){const icon=images.get(req.url.slice(7));res.writeHead(200,{'Content-Type':imageType(icon),'Cache-Control':'private,max-age=86400'});return res.end(icon)}
 if(req.url==='/map.png'){res.writeHead(200,{'Content-Type':'image/png','Cache-Control':'private,max-age=86400'});return res.end(map)}
 if(req.url==='/join'&&req.method==='POST'){
  const seat=tickets.indexOf(req.headers.authorization?.slice(7))
  if(seat<0)return send(403,'Seat already claimed. Return to the original tab or ask for a fresh invitation.')
  tickets[seat]=null;saveSeats()
  return send(200,{seat:keys[seat+1]})
 }
 const id=keys.indexOf(req.headers.authorization?.slice(7))-1
 if(id< -1)return send(403,'Open your private invitation.')
 if(id>=0&&['/solo-start','/solo-score'].includes(req.url)){
  try{return await soloRequest(req,id,send)}catch{return send(500,'Cannot load or save this drill. Retry from My report.')}
 }
 if(id>=0&&req.url==='/my-code')return send(200,playerCodes[id])
 if(id>=0&&(req.url==='/my-report'||req.url.startsWith('/my-report?'))){
  const query=new URL(req.url,link).searchParams
  if([...query.keys()].some(k=>k!=='week'))return send(400,'Only week selection is available.')
  try{
   const view=myReport(id,query.get('week'))
   if(view&&view.week===view.today)rememberPersonal(view,id)
   return view?send(200,view):send(400,'Choose an available week.')
  }catch{return send(500,'Unable to load your report.')}
 }
 if(id===-1&&(req.url==='/weekly-data'||req.url.startsWith('/weekly-data?'))){
  try{
   const params=new URL(req.url,link).searchParams
   const report=weeklyReport(params.get('week'),params.get('focus'))
   if(report&&report.week===report.today&&!report.manual)rememberAdvice(report.queue,report.carry)
   return report?send(200,report):send(400,'Choose an available week.')
  }catch{return send(500,'Unable to load the weekly report.')}
 }
 if(req.url==='/rules'&&id===-1)return send(200,bookView())
 if(req.url==='/practice'&&id===-1){
  const view=practiceView()
  const auto=automatic(view.topics,view.targets)
  if(view.schedule||auto[0]?.rule||auto[0]?.transfer){
   try{view.preview=automaticQueue(view.topics,view.targets,3,false)}
   catch{view.preview=[]}
  }
  return send(200,view)
 }
 if(req.url==='/history'&&id===-1)return send(200,{today:monday(Date.now()),zone:Intl.DateTimeFormat().resolvedOptions().timeZone,records:records.map(({profiles,lockTimes,partners,...r})=>({...r,week:monday(r.at)}))})
 if(id===-1&&(req.url==='/prep'||req.url.startsWith('/prep?'))){
  const query=new URL(req.url,link).searchParams,limit=Number(query.get('games')||20),team=query.get('team')||prep?.opponent
  if(![10,20,40].includes(limit)||team&&!opponents.some(t=>t.id===team))return send(400,'Choose a listed team and sample.')
  return send(200,{round,plan:prep,teams:opponents,scout:team?scoutTeam(team,limit):null})
 }
 if(req.url==='/champions'&&id===-1)return send(200,champions)
 if(req.url==='/draft-data'&&id===-1)return send(200,{round,plan:prep,name:opponents.find(t=>t.id===prep?.opponent)?.name,champions:champions.map(c=>({...c,use:usage[c.name]})),them:prep&&scoutTeam(prep.opponent,20),pool:prep&&scoutTeam(prep.opponent,40),extra:prep?.extra||noExtras(),us:scoutTeam(US,40),bans:prep&&[banView(US),banView(prep.opponent)]})
 if(id===-1&&req.url.startsWith('/spots?')){
  const query=new URL(req.url,link).searchParams,limit=Number(query.get('games')),kind=query.get('kind'),team=query.get('team')
  if(![10,20,40].includes(limit)||!Object.hasOwn(KINDS,kind)||!opponents.some(t=>t.id===team))return send(400,'Choose a listed team, sample and fight.')
  return send(200,standing(drafts,spots,team,kind,limit))
 }
 if(id===-1&&/^\/moments\?game=[0-4]&kind=(dragon|grubs|baron)$/.test(req.url)){
  const query=new URL(req.url,link).searchParams,index=Number(query.get('game')),plan=prep?.games[index]
  if(!plan)return send(404,'Plan this game first.')
  return send(200,{ours:lineup(plan,0,usage),theirs:lineup(plan,1,usage),moments:momentsFor(index,query.get('kind'))})
 }
 if(req.url==='/catalog'&&id===-1)return send(200,library)
 if(req.url==='/lesson')return send(200,game.lesson)
 if(req.url==='/replay'&&open)return send(200,{scene:game.scene,take:game.take,won:game.won,usual:usualSpots(),frames:game.F,events:game.events})
 if(req.url!=='/state')return send(404,'Unavailable')
 if(id>=0)active[id]=Date.now()
 if(req.method==='POST'){
  let raw=''
  for await(const chunk of req){raw+=chunk;if(raw.length>45000)return send(413,'Route too long')}
  let body
  try{body=JSON.parse(raw)}catch{return send(400,'Bad request')}
  if(keys[id+1]!==req.headers.authorization?.slice(7))return send(403,'Seat changed.')
  if(body?.round!==round)return send(409,'Round changed')
  const {action,path}=body
  if(action==='restoreProfile'&&id>=0)return restoreProfile(id,body.code,send)
  const seat=id>=0?id:coachSeat
  if(action==='submit'&&seat!==null){
   if(open||routes[seat])return send(409,'Already locked')
   if(!Array.isArray(path)||!path.length||path.length>1200||!path.every(p=>Array.isArray(p)&&p.length===2&&p.every(n=>Number.isFinite(n)&&n>=0&&n<=1200)))return send(400,'Invalid route')
   const {call,need}=body
   if(!['contest','give','wait'].includes(call)||!Number.isInteger(need)||need< -1||need>4||need===seat)return send(400,'Choose a team call and a valid pairing')
   lockTimes[seat]=Date.now();plans[seat]={call,need}
   routes[seat]=path
  }else if(id!==-1)return send(403,'Coach only')
  else if(action==='prepNew'){
   if((prep?.id??null)!==body.previous)return send(409,'The match plan changed. Refresh the page.')
   if(body.opponent===US||!opponents.some(t=>t.id===body.opponent)||![3,5].includes(body.format))return send(400,'Choose an opponent and series length.')
   try{savePrep({id:token(),version:1,opponent:body.opponent,format:body.format,games:Array.from({length:body.format},(_,i)=>emptyGame(i%2===0)),extra:noExtras(),runs:[]});rehearsal=null}catch{return send(500,'Unable to save the match plan. Check disk access.')}
   return send(200,{plan:prep})
  }
  else if(action==='prepSave'){
   if(!prep||prep.id!==body.plan||prep.version!==body.version)return send(409,'The match plan changed in another window. Refresh the page.')
   const extra=body.extra??prep.extra??noExtras(),wrong=checkGames(body.games,prep.format,known)||checkExtras(extra,known);if(wrong)return send(400,wrong)
   try{savePrep({...prep,version:prep.version+1,extra,games:body.games.map(({ours,side,slots,roles})=>({ours,side,slots,roles}))})}catch{return send(500,'Unable to save the match plan. Check disk access.')}
   return send(200,{version:prep.version})
  }
  else if(action==='fill'&&!open&&activeDrill===null){
   const keep=body.seat
   if(keep!==null&&![0,1,2,3,4].includes(keep))return send(400,'Choose a role.')
   if(keep!==null&&(routes[keep]||Date.now()-active[keep]<5000))return send(409,'That player is already in the room.')
   coachSeat=keep;fillSeats(keep)
  }
  else if(['draft','agreeRule','archiveRule'].includes(action))return changeRule(body,send)
  else if(action==='weeklyPlan'){
   if((session?.id??null)!==body.previous||typeof body.week!=='string')return send(409,'Session changed. Refresh the report.')
   try{
    const report=weeklyReport(body.week,body.focus)
    if(!report||report.blocked||JSON.stringify(report.queue)!==JSON.stringify(body.queue))return send(409,'Recommendations changed. Refresh the report.')
    storeSession({id:token(),focus:report.scheduled?'auto':report.queue[0].key,c9:false,queue:report.queue,week:report.week})
    activeDrill=null
    return send(200,{saved:true})
   }catch{return send(500,'Unable to save the weekly session.')}
  }
  else if(action==='build'||action==='preview'){
   if((session?.id??null)!==body.previous)return send(409,'Plan changed. Refresh the planner.')
   const {topics,targets}=plannerChoices()
   const focus=body.focus==='auto'?automatic(topics,targets):[...targets,...topics].filter(t=>t.key===body.focus)
   if(![3,5,8].includes(body.count)||typeof body.c9!=='boolean'||(!focus.length&&body.focus!=='auto'))return send(400,'Invalid focus or session length')
   if(!focus.length)focus.push({key:'base',title:focusName('base'),count:0})
   try{
    const queue=body.focus==='auto'?automaticQueue(topics,targets,body.count,body.c9):recommend(focus,body.count,body.c9,session?.queue.map(d=>d.id))
    if(action==='preview')return send(200,{preview:queue})
    storeSession({id:token(),focus:body.focus,c9:body.c9,queue})
    activeDrill=null
   }catch(e){
    if(e.message==='No fresh games')return send(409,'No unseen games match the scheduled checks. Turn off Cloud9 only or select a manual focus.')
    if(e.message==='No eligible games')return send(409,'Too few matching games. Choose a shorter session or turn off Cloud9 only.')
    return send(500,'Unable to prepare the local session. Check library files and disk access.')}
   return send(200,practiceView())
  }
  else if(action==='reveal'&&!open&&routes.every(Boolean)){
   try{saveReveal()}catch{return send(500,'Progress save failed. Check disk access and retry reveal.')}
   open=true
  }
  else if(action==='renew'&&Number.isInteger(body.index)&&body.index>=0&&body.index<5&&!routes[body.index]){
    const i=body.index;keys[i+1]=token();soloSessions[i]=null;playerCodes[i]=randomBytes(16).toString('hex');tickets[i]=token();active[i]=0;saveSeats()
  }
  else if(action==='reset'||action==='launch'){
   if(action==='launch'){
    if(body.follow){
     if(body.practice!==undefined)return send(400,'Choose a single mode.')
     const list=followUps(monday(Date.now())).rows
     if(!list.some(x=>x.key===body.follow.key&&x.week===body.follow.week&&x.suggestion?.id===body.scenario&&x.suggestion?.flip===body.flip))return send(409,'Follow-up changed. Refresh the report.')
    }
    if(body.prep&&(body.practice!==undefined||body.follow||body.prep.plan!==prep?.id||!Object.hasOwn(KINDS,body.prep.kind||'dragon')||!momentsFor(body.prep.index,body.prep.kind)?.some(m=>m.id===body.scenario&&m.flip===body.flip)))return send(409,'The draft changed. Refresh the rehearsal page.')
    if(body.practice!==undefined){
     const drill=session?.queue[body.step]
     if(drill?.follow?.resume&&!followSchedule(needs(),priorities()).pending.some(t=>t.key===drill.key&&t.pinned===drill.id+'/'+Number(drill.flip)))return send(409,'This drill is no longer pending. Rebuild the session.')
     if(drill?.follow?.fresh){
      if(records.some(r=>r.scene.split('/')[0]===drill.id)||practicedSolo(playerCodes.map(profileHash),monday(Date.now())).includes(drill.id))return send(409,'This check is no longer fresh. Rebuild the automatic session.')
      const due=followSchedule(needs(),priorities()).checks.some(t=>t.key===drill.key&&t.follow.week===drill.follow.week)
      if(!due)return send(409,'Follow-up changed. Rebuild the automatic session.')
     }
     if(drill?.ruleId&&!book.some(r=>r.id===drill.ruleId&&r.status==='active'))return send(409,'Target rule archived. Build a new session.')
     if(!drill||body.practice!==session.id||body.step!==practiceView().results.indexOf(null)||drill.id!==body.scenario||drill.flip!==body.flip)return send(409,'Session changed. Refresh the planner.')
    }
    const q=body.prep?findGame(body.scenario):library.find(q=>q.id===body.scenario)
    if(!q||typeof body.flip!=='boolean')return send(400,'Invalid scenario')
    if(!body.confirmed&&(routes.some(Boolean)||active.some(a=>Date.now()-a<5000)))return send(409,'Confirm switch')
    const shared=body.prep?momentsFor(body.prep.index,body.prep.kind).find(m=>m.id===q.id&&m.flip===body.flip).shared:null
    try{game=load(q,body.flip)}catch{return send(500,'Scenario unavailable')}
    rehearsal=body.prep?{plan:prep.id,index:body.prep.index,shared}:null
   }
   const seated=action==='reset'&&open&&standins.some(Boolean)?{coachSeat,list:[0,1,2,3,4].filter(i=>standins[i])}:null;before=null
   activeDrill=action==='launch'&&body.practice!==undefined?body.step:null;const scheduled=activeDrill===null?null:session.queue[activeDrill]
   runningCheck=scheduled?.follow?.fresh?snapshotTarget(scheduled):null
   runningTarget=runningCheck?null:snapshotTarget(scheduled);roundRules=freezeBook();round++;routes.fill(null);plans.fill(null);standins.fill(false);coachSeat=null;ruleResults=[];open=false;position=game.start;started=0;saveSeats()
   if(seated){coachSeat=seated.coachSeat;fillSeats(coachSeat,seated.list)}}
  else if(action==='play'&&open){position=playhead();if(position>=game.end)position=game.start;started=Date.now()}
  else if(action==='pause'&&open){position=playhead();started=0}
  else if(action==='seek'&&open&&Number.isFinite(body.time)){started=0;position=Math.max(game.start,Math.min(game.end,body.time))}
  else return send(409,'This action is unavailable')
 }
 const time=playhead()
 send(200,{id,playbook:roundRules.map(({text,note},i)=>({text,note,result:open?ruleResults[i]:undefined})),drill:id===-1&&activeDrill!==null?[activeDrill+1,session.queue.length]:undefined,scene:game.scene,round,open,time,playing:started>0&&time<game.end,locked:routes.map(Boolean),online:active.map(a=>Date.now()-a<5000),plans:open?plans:undefined,paths:open?routes:undefined,mine:id>=0?routes[id]:coachSeat!==null?routes[coachSeat]:undefined,as:id===-1?coachSeat:undefined,standins:open||id===-1?standins:undefined,before:open?before:undefined,rehearsal:id===-1&&rehearsal?{index:rehearsal.index,opponent:opponents.find(t=>t.id===prep.opponent)?.name}:undefined,practising:activeDrill!==null,links:id===-1?tickets.map(k=>k?link+'/#join-'+k:null):undefined,lan})
}
server.listen(port,lan||hosted?'0.0.0.0':'127.0.0.1',()=>{
 const url='http://127.0.0.1:'+port+'/home#'+coach
 writeFileSync(new URL('Coach.html',process.env.REPS_STATE?stateFolder:import.meta.url),'<meta charset=utf-8><title>REPS</title><a style="font:20px system-ui" href="'+url+'">Open the private coach room</a><script>location.replace('+JSON.stringify(url)+')</script>',{mode:0o600})
 console.log('REPS listening on '+port+'. Open Coach.html on this Mac.')
})
