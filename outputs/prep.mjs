// Match preparation: opponent scouting, and finding real games close to a planned draft.
// Everything here is counted from real games in work/. Nothing is predicted.
import {ROLES} from './ui/draft-rules.mjs'
import {KINDS,NEAR} from './ui/objectives.mjs'

const tally=()=>new Map()
const add=(map,key,won,player)=>{const v=map.get(key)||{c:key,n:0,w:0};v.n++;v.w+=won?1:0;if(player){v.who??={};v.who[player]=(v.who[player]||0)+1}map.set(key,v)}
const ranked=map=>[...map.values()].sort((a,b)=>b.n-a.n||b.w-a.w||(a.c<b.c?-1:1))

export function teamList(drafts){
 const teams=new Map()
 for(const d of drafts)d.ids.forEach((id,i)=>{const t=teams.get(id)||{id,name:d.teams[i],league:d.league,last:d.date,games:0};t.games++;teams.set(id,t)})
 return [...teams.values()].sort((a,b)=>a.last<b.last?1:a.last>b.last?-1:b.games-a.games)
}
export function roleUsage(drafts){
 const usage={}
 for(const d of drafts)d.C.forEach((c,i)=>(usage[c]??=[0,0,0,0,0])[i%5]++)
 return usage
}

export function scout(drafts,team,limit){
 const games=drafts.filter(d=>d.ids.includes(team)).sort((a,b)=>a.at<b.at?1:-1).slice(0,limit)
 if(!games.length)return null
 const roles=ROLES.map(tally),bans=tally(),against=tally(),opener=tally(),stages=[1,2,3].map(g=>({g,n:0,w:0,picks:tally(),bans:tally()}))
 const sides={blue:{n:0,w:0},red:{n:0,w:0}},objectives={dragon:{n:0,of:0},grub:{n:0,of:0},herald:{n:0,of:0},tower:{n:0,of:0}},start={top:[],bot:[]},hits={}
 const note=(key,d)=>(hits[key]??=[]).push(d.id)
 let wins=0,openers=0
 const third={n:0,of:0},thirds=[],lost=[]
 for(const d of games){
  const t=d.ids.indexOf(team),won=d.win===t,stage=stages[Math.min(d.g,3)-1],side=t?(d.side==='blue'?'red':'blue'):d.side
  wins+=won;stage.n++;stage.w+=won;sides[side].n++;sides[side].w+=won
  d.C.slice(t*5,t*5+5).forEach((c,r)=>{add(roles[r],c,won,d.N[t*5+r]);add(stage.picks,c,won);note('pick:'+c,d)})
  if(d.draft[0]?.[0]===t){const c=d.draft.find(a=>a[1]==='p')?.[2];if(c){openers++;add(opener,c,won);note('open:'+c,d)}}
  for(const [who,type,c] of d.draft)if(type==='b'){
   if(who===t){add(bans,c,won);add(stage.bans,c,won);note('ban:'+c,d)}else{add(against,c,won);note('against:'+c,d)}
  }
  for(const kind of Object.keys(objectives)){const first=d.objectives.find(o=>o[2]===kind&&o[1]>=0);if(first){objectives[kind].of++;if(first[1]===t){objectives[kind].n++;note('first:'+kind,d)}else note('lost:'+kind,d)}}
  if(d.start[t]){start[d.start[t]].push(d.id)}
  const take=d.objectives.filter(o=>o[2]==='dragon')[2];if(take?.[1]>=0){third.of++;if(take[1]===t){third.n++;thirds.push(d.id)}else lost.push(d.id)}
 }
 const latest=games[0],me=latest.ids.indexOf(team),name=latest.teams[me],of=games.length
 const roster=latest.N.slice(me*5,me*5+5),starts=roster.map((p,r)=>games.filter(d=>d.N[d.ids.indexOf(team)*5+r]===p).length)
 // now: games by the current starter. by: who played it most, for picks the starter has not made.
 for(const [r,map] of roles.entries())for(const v of map.values()){v.now=v.who[roster[r]]||0;v.by=v.now?roster[r]:Object.entries(v.who).sort((a,b)=>b[1]-a[1])[0][0];delete v.who}
 const result={id:team,name,games:of,series:new Set(games.map(d=>d.id.split('-')[0])).size,from:games.at(-1).date,to:latest.date,patches:[...new Set(games.map(d=>d.patch))],wins,sides,openers,
  roster,starts,roles:roles.map(ranked),bans:ranked(bans),against:ranked(against),opener:ranked(opener),
  stages:stages.map(s=>({...s,picks:ranked(s.picks),bans:ranked(s.bans)})),objectives,third,start:{top:start.top.length,bot:start.bot.length},
  log:games.map(d=>{const t=d.ids.indexOf(team);return {id:d.id,date:d.date,g:d.g,vs:d.teams[1-t],won:d.win===t}})}
 result.claims=claims(result,hits,start,thirds,lost)
 return result
}

// Statements a coach can act on. Each needs enough games behind it, and carries the games it came from.
function claims(s,hits,start,thirds,lost){
 const out=[],push=(kind,text,n,of,ids,plan)=>out.push({kind,text,n,of,ids,plan})
 const target=s.against[0]
 if(target?.n>=3)push('target','Teams ban '+target.c+' against '+s.name,target.n,s.games,hits['against:'+target.c],'Decide early whether to spend a ban here or draft around it.')
 const ban=s.bans[0]
 if(ban?.n>=3)push('ban',s.name+' bans '+ban.c,ban.n,s.games,hits['ban:'+ban.c],'Do not build the first plan around '+ban.c+'.')
 const comfort=s.roles.flatMap((list,r)=>list.filter(x=>x.now===x.n).slice(0,1).map(x=>({...x,r}))).sort((a,b)=>b.n/s.starts[b.r]-a.n/s.starts[a.r]||b.n-a.n).find(x=>x.n>=3)
 if(comfort)push('comfort',comfort.by+' plays '+comfort.c+' '+ROLES[comfort.r].toLowerCase(),comfort.n,s.starts[comfort.r],hits['pick:'+comfort.c],'Won '+comfort.w+' of those '+comfort.n+'. Expect it once per series under Fearless.')
 const open=s.opener[0]
 if(open?.n>=2&&s.openers>=4)push('open','With first pick, '+s.name+' opens on '+open.c,open.n,s.openers,hits['open:'+open.c],'Matters only in games where they pick first.')
 const early=s.start.top+s.start.bot
 if(early>=5){const side=s.start.top>=s.start.bot?'top':'bot';if(s.start[side]/early>=.65)push('jungle',s.roster[1]+' is on the '+side+' side of the map at 1:45',s.start[side],early,start[side],'Ward and play lanes for that first clear.')}
 const [kind,edge]=Object.entries(s.objectives).filter(([,o])=>o.of>=8).map(([k,o])=>[k,o.n/o.of-.5]).sort((a,b)=>Math.abs(b[1])-Math.abs(a[1]))[0]||[]
 if(Math.abs(edge)>=.2){
  const o=s.objectives[kind],label={dragon:'dragon',grub:'Void Grub',herald:'Rift Herald',tower:'tower'}[kind]
  if(edge>0)push('objective',s.name+' gets the first '+label,o.n,o.of,hits['first:'+kind],'Plan to contest it, or decide what you take in return.')
  else push('objective',s.name+' gives up the first '+label,o.of-o.n,o.of,hits['lost:'+kind],'A repeatable early win if your lanes can move first.')
 }
 if(s.third.of>=5){
  const more=s.third.n*2>=s.third.of
  push('dragon',s.name+(more?' takes':' loses')+' the third dragon',more?s.third.n:s.third.of-s.third.n,s.third.of,more?thirds:lost,'Rehearse this fight with your own draft.')
 }
 return out.sort((a,b)=>b.n/b.of-a.n/a.of)
}

// What each current starter does when a champion is open, and what they play when it is not.
// Draft order matters: a champion banned after the player had already picked was still open to them.
export function denials(drafts,team,limit){
 const recent=drafts.filter(d=>d.ids.includes(team)).sort((a,b)=>a.at<b.at?1:-1).slice(0,limit);if(!recent.length)return null
 const series=Map.groupBy(drafts,d=>d.id.split('-')[0]),seat=d=>d.ids.indexOf(team)*5,latest=recent[0],roster=latest.N.slice(seat(latest),seat(latest)+5)
 const log=recent.map(d=>{const t=d.ids.indexOf(team);return {date:d.date,vs:d.teams[1-t],g:d.g,won:d.win===t}})
 // A game counts only if every earlier game of its series is on file. Otherwise we cannot know what was locked.
 const earlier=recent.map(d=>{const before=series.get(d.id.split('-')[0]).filter(e=>e.g<d.g);return before.length===d.g-1?new Set(before.flatMap(e=>e.C)):null})
 const players=roster.map((player,r)=>{
  const seen=recent.flatMap((d,k)=>{
   const mine=d.C[seat(d)+r],turn=d.draft.findIndex(a=>a[1]==='p'&&a[2]===mine)
   return d.N[seat(d)+r]===player&&earlier[k]&&turn>=0?[{k,d,mine,turn}]:[]
  })
  const champs=[...new Set(seen.map(x=>x.mine))].map(c=>{
   const v={c,played:0,won:0,open:0,without:0,wonWithout:0,banned:0,used:0,taken:0,games:[]},instead=tally()
   for(const {k,d,mine,turn} of seen){
    const won=log[k].won
    if(mine===c){v.played++;v.won+=won;v.open++;continue}
    const act=d.draft.slice(0,turn).find(a=>a[2]===c),why=earlier[k].has(c)?'used':act?(act[1]==='b'?'banned':'taken'):null
    if(!why){v.open++;continue}
    v[why]++;v.without++;v.wonWithout+=won;add(instead,mine,won);v.games.push([k,why,mine])
   }
   return {...v,instead:ranked(instead)}
  }).filter(v=>v.played>=2)
  return {player,games:seen.length,champs}
 })
 return {team,games:recent.length,log,players}
}
// Bans worth thinking about first: how often the player takes the champion when it is open.
// The +3 keeps "2 of 2" from outranking "9 of 14"; coaches always see the raw counts.
export const banTargets=view=>view.players.flatMap((p,r)=>p.champs.filter(v=>v.played>=3).map(v=>({...v,player:p.player,r}))).sort((a,b)=>b.played/(b.open+3)-a.played/(a.open+3)||b.played-a.played||(a.c<b.c?-1:1))

// Where a team stood when a fight was due, newest game first. Only the current starters are placed.
export function standing(drafts,spots,team,kind,limit,skip=''){
 const recent=drafts.filter(d=>d.ids.includes(team)).sort((a,b)=>a.at<b.at?1:-1).slice(0,limit);if(!recent.length)return null
 const seat=d=>d.ids.indexOf(team)*5,name=recent[0].teams[seat(recent[0])/5],roster=recent[0].N.slice(seat(recent[0]),seat(recent[0])+5)
 const games=recent.filter(d=>d.id!==skip&&spots[d.id]?.[kind]).map(d=>{
  const from=seat(d)
  return {id:d.id,date:d.date,vs:d.teams[1-from/5],side:from?(d.side==='blue'?'red':'blue'):d.side,at:roster.map((p,r)=>d.N[from+r]===p&&spots[d.id][kind][from+r]?spots[d.id][kind][from+r].map((v,k)=>Math.round((k?14700-v:v)*.08)):null)}
 })
 return {team,name,kind,roster,games}
}
export const atPit=(point,kind)=>Math.hypot(point[0]-KINDS[kind].pit[0],point[1]-KINDS[kind].pit[1])<=NEAR
// Which of our routes end where one of their players usually stands. Needs 5 games and 40% of them.
export function meetings(view,ends,side,radius=120){
 const games=view.games.filter(g=>g.side===side),out=[]
 ends.forEach((end,i)=>view.roster.forEach((player,j)=>{
  const seen=games.filter(g=>g.at[j]),n=seen.filter(g=>Math.hypot(g.at[j][0]-end[0],g.at[j][1]-end[1])<=radius).length
  if(seen.length>=5&&n/seen.length>=.4)out.push({i,j,player,n,of:seen.length})
 }))
 out.sort((a,b)=>b.n/b.of-a.n/a.of||b.of-a.of)
 return out.filter((x,k)=>out.findIndex(y=>y.i===x.i)===k).slice(0,3)
}

// Real moments closest to a planned draft: one each with us level, ahead and behind.
export function matchMoments(library,ours,theirs,{side,opponent,seen=new Set(),alive=()=>true,tags={}}){
 const found=[]
 for(const q of library)for(const flip of [false,true]){
  const j=Number(flip),team=q.C.slice(j*5,j*5+5),enemy=q.C.slice(5-j*5,10-j*5)
  if(!alive(q,flip))continue
  const near=(plan,real,weight)=>plan.reduce((n,c,r)=>!c?n:n+weight*(real[r]===c?4:real.includes(c)?2:(tags[c]||[])[0]===(tags[real[r]]||[])[0]?.5:0),0)
  const gap=flip?-q.gap:q.gap,mine=flip?(q.side==='blue'?'red':'blue'):q.side,versus=q.teams[1-j]
  const fit=near(ours,team,1)+near(theirs,enemy,.75)+(mine===side?1.5:0)+(versus===opponent?1:0)-Math.abs(gap)/2500-(seen.has(q.id)?20:0)
  found.push({fit,id:q.id,kind:q.kind||'dragon',flip,team:q.teams[j],opponent:versus,n:flip?2-q.n:q.n,gap,sec:q.sec,side:mine,date:q.date,league:q.league,patch:q.patch,C:[...team,...enemy],icons:flip?[...q.icons.slice(5),...q.icons.slice(0,5)]:q.icons,seen:seen.has(q.id),
   shared:[ours.filter(c=>c&&team.includes(c)),theirs.filter(c=>c&&enemy.includes(c))]})
 }
 found.sort((a,b)=>b.fit-a.fit)
 const used=new Set()
 return [1,2,0].flatMap(n=>{const m=found.find(x=>x.n===n&&!used.has(x.id));if(!m)return [];used.add(m.id);const {fit,...rest}=m;return [rest]})
}
