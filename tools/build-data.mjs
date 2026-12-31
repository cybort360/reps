// Builds everything REPS needs in work/ from the Sky's The Limit 2026 GRID starter repository.
//
//   node tools/build-data.mjs [path to the starter repository] [output folder]
//
// The GRID data is licensed for hackathon use only, so neither the source files nor these outputs are committed.
// Needs Node 22.15 or newer (built-in zstd). Nothing to install.
import {createReadStream,existsSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {createZstdDecompress} from 'node:zlib'
import {StringDecoder} from 'node:string_decoder'
import {availableParallelism} from 'node:os'
import {join,resolve} from 'node:path'
import {Worker,isMainThread,parentPort,workerData} from 'node:worker_threads'

const SUPPORT_ITEM='8ab7ac32-702d-3c63-8dea-be07300d075e' // World Atlas, bought only by supports
const kinds={slayDragon:'dragon',slayVoidGrub:'grub',slayRiftHerald:'herald',slayBaron:'baron'}

export function csv(text){
 const lines=text.trim().split(/\r?\n/),cells=l=>[...l.matchAll(/(?:^|,)(?:"((?:[^"]|"")*)"|([^,]*))/g)].map(m=>m[1]?.replaceAll('""','"')??m[2])
 const head=cells(lines[0])
 return lines.slice(1).map(l=>Object.fromEntries(cells(l).map((v,i)=>[head[i],v])))
}

async function* lines(file){
 const utf8=new StringDecoder('utf8');let rest=''
 for await(const chunk of createReadStream(file).pipe(createZstdDecompress())){
  const parts=(rest+utf8.write(chunk)).split('\n');rest=parts.pop();yield* parts
 }
 if(rest)yield rest
}

// One pass over a series. Feeds hold partial states, so each game keeps its own running picture.
async function readSeries(file,wanted){
 const games={};let session=0
 for await(const line of lines(file)){
  if(!line)continue
  const envelope=JSON.parse(line);if(envelope.sequenceNumber===1)session++
  for(const e of envelope.events){
   const list=e.seriesState?.games;if(!list)continue
   for(const g of list){
    const info=wanted[(session||1)+'/'+g.id];if(!info)continue
    const r=games[info.id]??={gold:{},drakes:[],spawns:[],snap:{},events:[],towers:{},support:{},alive:Array(10).fill(1),lane:Array(10).fill(0),jungle:Array(10).fill(0),opening:Array.from({length:10},()=>[]),objectives:[],first:{},draft:[]}
    if(g.draftActions?.length>=r.draft.length)r.draft=g.draftActions.map(a=>[info.teams.indexOf(a.drafter.id),a.type,a.draftable.name])
    const s=g.clock?.currentSeconds,type=e.type
    if(s==null||s<0||g.finished&&type!=='series-ended-game')continue
    for(const b of g.structures||[])if(b.type==='tower'&&b.position)r.towers[b.id]??={at:s,spot:[b.position.x,b.position.y,info.teams.indexOf(b.teamId)]}
    const teams=Object.fromEntries((g.teams||[]).map(a=>[a.id,a])),people={}
    for(const a of g.teams||[])for(const p of a.players||[])people[p.id]=p
    info.players.forEach((id,i)=>{if(people[id]&&'alive' in people[id])r.alive[i]=people[id].alive})
    if(s>0)for(const a of g.teams||[])if(a.totalMoneyEarned!=null)(r.gold[s]??={})[a.id]=a.totalMoneyEarned
    if(info.players.every(id=>people[id]?.position)&&info.teams.every(id=>teams[id]?.totalMoneyEarned!=null)){
     const spots=info.players.map((id,i)=>[people[id].position.x,people[id].position.y,Number(r.alive[i])])
     r.snap[s]=[s,...info.teams.map(id=>teams[id].totalMoneyEarned),spots]
     if(s>180&&s<510)spots.forEach(([x,y],i)=>{r.lane[i]+=y-x;r.jungle[i]+=Math.min(x,15000-x,y,15000-y,Math.abs(x-y)*.7)>2050})
     if(s>=60&&s<=130)spots.forEach(([x,y],i)=>r.opening[i].push([s,x,y]))
    }
    const target=e.target.id,by=info.teams.indexOf(e.actor.state?.teamId??e.actor.id)
    if(type==='player-purchased-item'&&target===SUPPORT_ITEM)r.support[e.actor.id]??=s
    if(type.endsWith('destroyed-tower')){r.events.push([s,by,'tower','Tower down',target]);r.objectives.push([s,by,'tower'])}
    if(type==='player-killed-player'&&info.players.includes(target))r.events.push([s,by,'kill',info.names[info.players.indexOf(target)]+' killed'])
    if(type==='player-completed-slayDragon')r.events.push([s,by,'dragon','Dragon secured'])
    const objective=kinds[type.replace('player-completed-','')];if(objective)r.objectives.push([s,by,objective])
    if(s>0&&g===list.at(-1)){
     if(type.startsWith('player-completed-slay')&&type.endsWith('Drake'))r.drakes.push([s,by])
     if(type.includes('respawned')&&target.endsWith('Drake'))r.spawns.push(s)
     if(type.includes('respawned')&&target==='voidGrub1')r.first.grubs??=s
     if(type.includes('respawned')&&target==='baron')r.first.baron??=s
    }
   }
  }
 }
 return games
}

// The third dragon, frozen on the last full snapshot at least 30 seconds before it spawns.
function moment(r,info){
 const {spawns:sp,drakes:dr}=r
 if(sp.length<3||dr.length<2)return null
 if(!(sp[0]<=dr[0][0]&&dr[0][0]<sp[1]&&sp[1]<=dr[1][0]&&dr[1][0]<sp[2])||dr[2]&&dr[2][0]<sp[2]||dr.slice(0,2).some(d=>d[1]<0))return null
 const take=dr[2]||null
 return freeze(r,sp[2]-30,sp[2],take,Math.max(sp[2]+73,(take?.[0]||0)+3),dr.slice(0,2).filter(d=>d[1]===0).length)
}
// Everything a scenario needs from one instant to the end of the fight. at: when the plan has to be in place.
function freeze(r,cut,at,take,until,n){
 const sec=Object.keys(r.snap).map(Number).filter(s=>s>0&&s<=cut&&cut-s<=5).at(-1)
 if(sec===undefined)return null
 const frames=Object.values(r.snap).filter(f=>f[0]>=sec&&f[0]<=until),[,a,b]=frames[0]
 if(!a||!b||frames.length<2||frames.at(-1)[0]<at)return null
 const T={},events=r.events.filter(e=>e[0]<=until)
 for(const [id,t] of Object.entries(r.towers))if(t.at<=until)T[id]=t.spot
 for(const e of events)if(e[0]<=sec&&e[2]==='tower')delete T[e[4]]
 return {gap:a-b,n,sec,spawn:at,take,T,F:frames,events:events.filter(e=>e[0]>sec).sort((x,y)=>x[0]-y[0]||x[1]-y[1]||(x[2]<y[2]?-1:x[2]>y[2]?1:x[3]<y[3]?-1:1))}
}
// The same idea for the top river. n says who is ahead in gold: 1 about level, 2 the first team, 0 the second.
function topRiver(r,kind){
 const up=r.first[kind];if(!up)return null
 const falls=r.objectives.filter(o=>o[2]===(kind==='grubs'?'grub':'baron')&&o[0]>=up&&o[1]>=0);let m=null
 if(kind==='grubs'){
  // Freeze 30 seconds before the first wave. Two of the three grubs decide who got it.
  const wave=falls.filter(o=>o[0]<=up+120).slice(0,3),win=[0,1].map(t=>wave.filter(o=>o[1]===t)[1]).find(Boolean)
  m=freeze(r,up-30,up,win?[win[0],win[1]]:null,Math.max(up+60,(wave.at(-1)?.[0]||0)+3),1)
  if(m)m.won=[0,1].map(t=>wave.filter(o=>o[1]===t).length)
 }else{
  // Teams rarely fight as Baron appears, so freeze 45 seconds before the first one falls.
  const [fall]=falls;if(!fall||fall[0]-45<up)return null
  m=freeze(r,fall[0]-45,fall[0]-15,[fall[0],fall[1]],fall[0]+20,1)
 }
 if(!m)return null
 const level=kind==='grubs'?500:1500
 m.n=m.gap>level?2:m.gap<-level?0:1
 return m
}

// Roles are not in the feed. Support is whoever bought the support item, jungle spends most time off-lane,
// and top/mid/bot follow from which side of the map each player farmed on.
function guess(d,from){
 const left=[0,1,2,3,4].map(i=>i+from),drop=i=>left.splice(left.indexOf(i),1)[0]
 const bought=left.find(i=>d.sup.includes(d.ids[i])),spots=d.F[0]?.[3]
 const support=drop(bought??left.reduce((m,i)=>spots&&spots[i][1]-spots[i][0]<spots[m][1]-spots[m][0]?i:m))
 const jungle=drop(left.reduce((m,i)=>d.jg[i]>d.jg[m]?i:m)),[top,mid,bot]=left.sort((a,b)=>d.lane[b]-d.lane[a])
 return [top,jungle,mid,bot,support]
}
function* orders(a){if(a.length<2)yield a;else for(let i=0;i<a.length;i++)for(const r of orders([...a.slice(0,i),...a.slice(i+1)]))yield [a[i],...r]}
// Smooths single-game guesses with where the same player usually plays.
function settle(d,votes){
 return [0,5].flatMap(from=>{
  const first=guess(d,from);let best,score=-1
  for(const p of orders(first)){
   const v=p.reduce((n,j,role)=>{const seen=votes[d.ids[j]],total=seen?.reduce((a,b)=>a+b,0);return n+(total?seen[role]/total:0)+(j===first[role]?.14:0)},0)
   if(v>score+1e-9){score=v;best=p}
  }
  return best
 })
}

if(!isMainThread){
 parentPort.on('message',async job=>{
  if(!job)return parentPort.close()
  try{
   const games=await readSeries(job.file,job.games),out=[]
   for(const info of Object.values(job.games)){
    const r=games[info.id];if(!r)continue
    const m=moment(r,info),end=m?m.F.at(-1)[0]:Infinity
    out.push({id:info.id,ids:info.players,sup:info.players.filter(id=>r.support[id]<=end),lane:r.lane,jg:r.jungle,opening:r.opening,draft:r.draft,objectives:r.objectives,moment:m,grubs:topRiver(r,'grubs'),baron:topRiver(r,'baron'),F:m?.F||Object.values(r.snap).filter(f=>f[0]>=300).slice(0,1)})
   }
   parentPort.postMessage({out})
  }catch(e){parentPort.postMessage({out:[],error:job.file+': '+e.message})}
 })
}else if(process.argv[1]===import.meta.filename){
 const source=resolve(process.argv[2]||process.env.STL_DATA_DIR||'../stl-hackathon-2026-grid-starter'),output=resolve(process.argv[3]||join(import.meta.dirname,'../work'))
 const meta=existsSync(join(source,'meta'))?join(source,'meta'):source
 if(!existsSync(join(source,'lol')))throw Error('No lol/ folder in '+source+'. Clone github.com/cloud9esports/stl-hackathon-2026-grid-starter next to this project, or pass its path.')
 const table=name=>csv(readFileSync(join(meta,name+'.csv'),'utf8')).filter(r=>r.title==='lol')
 const series=Object.fromEntries(csv(readFileSync(join(existsSync(join(source,'lol/series.csv'))?join(source,'lol'):source,'series.csv'),'utf8')).map(r=>[r.series_id,r]))
 const seats={};for(const r of table('rosters'))if(r.participation_status==='active')((seats[r.game_id+r.session]??={})[r.team_id]??=[]).push(r)
 const icons=Object.fromEntries(JSON.parse(readFileSync(join(import.meta.dirname,'champions.json'))).map(c=>[c.name,c.icon]))
 const jobs={},about={}
 for(const g of table('games')){
  if(g.finished!=='True'||g.session_valid!=='True'||!g.winner_team_id||!series[g.series_id])continue
  // Cloud9 always comes first, so "our side" needs no lookup later.
  const teams=[g.team1_id,g.team2_id];if(teams[1]==='47351')teams.reverse()
  const rows=teams.flatMap(t=>seats[g.game_id+g.session]?.[t]||[]);if(rows.length!==10||rows[4].team_id===rows[5].team_id)continue
  const id=g.series_id+'-'+g.game_number,file=join(source,'lol','events_'+g.series_id+'_grid.jsonl.zst')
  about[id]={g,rows,teams};(jobs[file]??={})[g.session+'/'+g.game_id]={id,teams,players:rows.map(r=>r.player_id),names:rows.map(r=>r.player_name.trim())}
 }
 const queue=Object.entries(jobs),total=queue.length,found=[];let done=0
 await Promise.all(Array.from({length:Math.min(total,Math.max(1,availableParallelism()-2))},()=>new Promise((ok,fail)=>{
  const w=new Worker(import.meta.filename),next=()=>{const [file,games]=queue.shift()||[];w.postMessage(file?{file,games}:null)}
  w.on('error',fail);w.on('exit',ok)
  w.on('message',({out,error})=>{if(error)console.error(error);found.push(...out);done++;if(process.stdout.isTTY)process.stdout.write('\r'+done+' of '+total+' series');next()});next()
 })))
 found.sort((a,b)=>a.id<b.id?-1:1)
 const votes={};for(const d of found)if(d.moment)for(const from of [0,5])guess(d,from).forEach((j,role)=>(votes[d.ids[j]]??=[0,0,0,0,0])[role]++)
 mkdirSync(join(output,'clips'),{recursive:true})
 const library=[],drafts=[],rivers=[],spots={}
 for(const d of found){
  const {g,rows,teams}=about[d.id],order=settle(d,votes),side=(g.team1_id===teams[0]?g.team1_side:g.team2_side),names=[rows[0].team_name,rows[5].team_name]
  const base={id:d.id,patch:g.patch,side},when={date:g.started_at.slice(0,10),league:series[g.series_id].event.split(' - ')[0],teams:names}
  const N=rows.map(r=>r.player_name.trim()),C=rows.map(r=>r.character_name),by=a=>order.map(i=>a[i])
  if(d.moment){
   const {gap,n,sec,spawn,take,T,F,events}=d.moment,facts={...base,gap,sec,spawn,n,...when}
   writeFileSync(join(output,'clips',d.id+'.json'),JSON.stringify({meta:{...facts,N,C},ids:d.ids,sup:d.sup,lane:d.lane,jg:d.jg,T,F,events,take}))
   library.push({...facts,N:by(N),C:by(C),order,icons:by(C).map(c=>icons[c])})
  }
  for(const kind of ['grubs','baron'])if(d[kind]){
   const {gap,n,sec,spawn,take,won,T,F,events}=d[kind],id=d.id+'-'+kind,facts={...base,id,kind,gap,sec,spawn,n,...when}
   writeFileSync(join(output,'clips',id+'.json'),JSON.stringify({T,F,events,take,won}))
   rivers.push({...facts,N:by(N),C:by(C),order,icons:by(C).map(c=>icons[c])})
  }
  // Where all ten stood when each fight was due, for the opponent map.
  const place=m=>{const f=m?.F.findLast(f=>f[0]<=m.spawn);return f&&by(f[3]).map(p=>p[2]?[Math.round(p[0]),Math.round(p[1])]:null)}
  spots[d.id]={dragon:place(d.moment),grubs:place(d.grubs),baron:place(d.baron)}
  // First clear: the jungler's median position a little after the first camps spawn.
  const start=from=>{const y=d.opening[order[from+1]].filter(p=>p[0]>=95&&p[0]<=115).map(p=>p[2]-p[1]).sort((a,b)=>a-b),v=y[y.length>>1];return v===undefined||Math.abs(v)<1200?null:v>0?'top':'bot'}
  drafts.push({id:d.id,g:+g.game_number,at:g.started_at,patch:g.patch,event:series[g.series_id].event,...when,ids:teams,side,win:g.winner_team_id===teams[0]?0:1,N:by(N),C:by(C),draft:d.draft.map(([t,type,c])=>[t,type[0],c]),start:[start(0),start(5)],objectives:d.objectives})
 }
 for(const list of [library,drafts,rivers])list.sort((a,b)=>a.date<b.date?1:a.date>b.date?-1:0)
 writeFileSync(join(output,'library.json'),JSON.stringify(library));writeFileSync(join(output,'drafts.json'),JSON.stringify(drafts))
 writeFileSync(join(output,'rivers.json'),JSON.stringify(rivers));writeFileSync(join(output,'spots.json'),JSON.stringify(spots))
 console.log('\n'+library.length+' third-dragon, '+rivers.filter(r=>r.kind==='grubs').length+' Void Grub and '+rivers.filter(r=>r.kind==='baron').length+' Baron scenarios, and '+drafts.length+' drafts written to '+output)
}
