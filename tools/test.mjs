// node --test tools/test.mjs   (needs work/ from tools/build-data.mjs)
import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {ORDER,blocked,championsLeft,checkExtras,checkGames,emptyGame,lineup,picks,teamAt} from '../outputs/ui/draft-rules.mjs'
import {KINDS} from '../outputs/ui/objectives.mjs'
import {agreement,settle,threads} from '../outputs/ui/runs.mjs'
import {banTargets,denials,matchMoments,meetings,roleUsage,scout,standing,teamList} from '../outputs/prep.mjs'
import {csv} from './build-data.mjs'
const read=f=>JSON.parse(readFileSync(new URL('../work/'+f,import.meta.url))),drafts=read('drafts.json'),library=read('library.json'),usage=roleUsage(drafts),rivers=read('rivers.json'),spots=read('spots.json')
const known=new Set(JSON.parse(readFileSync(new URL('champions.json',import.meta.url))).map(c=>c.name))

test('draft order matches real 2025-2026 drafts',()=>{
 const full=drafts.filter(d=>d.draft.length===20),same=full.filter(d=>d.draft.every(([t,k],i)=>(t===d.draft[0][0])===ORDER[i].first&&(k==='b')===ORDER[i].ban))
 assert.ok(same.length/full.length>.99,same.length+' of '+full.length)
})
test('Fearless rules hold in every real series',()=>{
 const series=Map.groupBy(drafts,d=>d.id.split('-')[0])
 for(const games of series.values()){const used=new Set();for(const d of games.sort((a,b)=>a.g-b.g)){for(const c of d.C)assert.ok(!used.has(c),d.id+' '+c);d.C.forEach(c=>used.add(c))}}
})
test('picks lock across the series, bans only in their own game',()=>{
 const games=[emptyGame(),emptyGame(false),emptyGame()];games[0].slots[0]='Vi';games[0].slots[6]='Ahri'
 assert.equal(blocked(games,0,'Vi'),'Banned');assert.equal(blocked(games,0,'Ahri'),'Picked');assert.equal(blocked(games,1,'Ahri'),'Used in game 1');assert.equal(blocked(games,1,'Vi'),null);assert.equal(blocked(games,0,'Ahri',6),null)
 games[2].slots[7]='Ahri';assert.match(checkGames(games,3,known),/Ahri cannot be used/)
})
test('bad plans are refused',()=>{
 assert.ok(checkGames([],3,known));assert.ok(checkGames([{...emptyGame(),side:'green'}],1,known));const g=emptyGame();g.slots[0]='Nobody';assert.equal(checkGames([g],1,known),'Unknown champion');assert.equal(checkGames([emptyGame()],1,known),null)
})
test('ten picks split five and five whoever drafts first',()=>{
 for(const ours of [true,false]){const g=emptyGame(ours);g.slots=g.slots.map((_,i)=>'c'+i);assert.equal(picks(g,0).length,5);assert.equal(picks(g,1).length,5);assert.equal(teamAt(g,0),ours?0:1)}
})
test('roles come from pro play and coach choices win',()=>{
 const g=emptyGame(),line=['Nautilus','Jhin','Orianna','Vi','Rumble'];[...ORDER.keys()].filter(i=>!ORDER[i].ban&&teamAt(g,i)===0).forEach((i,k)=>g.slots[i]=line[k])
 assert.deepEqual(lineup(g,0,usage),['Rumble','Vi','Orianna','Jhin','Nautilus']);g.roles[0]={Rumble:2};assert.equal(lineup(g,0,usage)[2],'Rumble')
})
test('scouting counts agree with a direct recount',()=>{
 for(const {id} of teamList(drafts).slice(0,12)){
  const s=scout(drafts,id,20),games=drafts.filter(d=>d.ids.includes(id)).sort((a,b)=>a.at<b.at?1:-1).slice(0,20)
  assert.equal(s.games,games.length);assert.equal(s.wins,games.filter(d=>d.ids[d.win]===id).length)
  s.roster.forEach((p,r)=>{for(const x of s.roles[r]){const mine=games.filter(d=>{const i=d.ids.indexOf(id)*5+r;return d.C[i]===x.c&&d.N[i]===p}).length;assert.equal(x.now,mine);if(!mine)assert.notEqual(x.by,p)}})
  for(const x of s.roles[1])assert.equal(x.n,games.filter(d=>d.C[d.ids.indexOf(id)*5+1]===x.c).length)
  for(const b of s.bans)assert.equal(b.n,games.filter(d=>d.draft.some(([t,k,c])=>d.ids[t]===id&&k==='b'&&c===b.c)).length)
  for(const c of s.claims){assert.equal(c.ids.length,c.n,c.text);assert.ok(c.n<=c.of&&c.of<=s.games)}
 }
})
test('moments cover level, ahead and behind, and only claim shared champions',()=>{
 const ours=['Rumble','Vi','Orianna','Jhin','Nautilus'],theirs=['Renekton','Wukong','Ryze','Lucian','Milio'],found=matchMoments(library,ours,theirs,{side:'blue'})
 assert.deepEqual(found.map(m=>m.n),[1,2,0]);assert.equal(new Set(found.map(m=>m.id)).size,3)
 for(const m of found){for(const c of m.shared[0])assert.ok(ours.includes(c)&&m.C.slice(0,5).includes(c));for(const c of m.shared[1])assert.ok(theirs.includes(c)&&m.C.slice(5).includes(c))}
})
test('role changes swap champions',()=>{
 const g=emptyGame();[...ORDER.keys()].filter(i=>!ORDER[i].ban&&teamAt(g,i)===1).forEach((i,k)=>g.slots[i]=['Vi','Ahri','Jhin','Rell','Gnar'][k])
 const line=lineup(g,1,usage);[line[0],line[1]]=[line[1],line[0]];g.roles[1]=Object.fromEntries(line.map((c,r)=>[c,r]));assert.deepEqual(lineup(g,1,usage),line);assert.equal(checkGames([g],1,known),null)
})
test('Void Grub and Baron clips start and end where they should',()=>{
 for(const q of rivers.filter((_,i)=>i%23===0)){
  const c=read('clips/'+q.id+'.json'),ahead=q.spawn-q.sec
  assert.ok(ahead>=30&&ahead<=35,q.id+' '+ahead);assert.equal(c.F[0][0],q.sec);assert.ok(c.F.at(-1)[0]>=q.spawn)
  assert.equal(c.F[0][1]-c.F[0][2],q.gap);const level=q.kind==='grubs'?500:1500;assert.equal(q.n,q.gap>level?2:q.gap<-level?0:1)
  if(q.kind==='baron')assert.equal(c.take[0]-q.spawn,15)
  if(q.kind==='grubs'){assert.ok(c.won[0]+c.won[1]<=3);if(c.take)assert.ok(c.won[c.take[1]]>=2)}
 }
})
test('recorded results agree with the objective log',()=>{
 const byId=Object.fromEntries(drafts.map(d=>[d.id,d]))
 for(const q of rivers.filter(q=>q.kind==='baron')){const first=byId[q.id.replace(/-baron$/,'')].objectives.find(o=>o[2]==='baron');assert.deepEqual(read('clips/'+q.id+'.json').take,[first[0],first[1]])}
})
test('opponent map only places current starters, on the right side',()=>{
 for(const {id} of teamList(drafts).slice(0,8))for(const kind of Object.keys(KINDS)){
  const v=standing(drafts,spots,id,kind,20)
  for(const g of v.games){
   const d=drafts.find(d=>d.id===g.id),from=d.ids.indexOf(id)*5
   assert.equal(g.side,from?(d.side==='blue'?'red':'blue'):d.side)
   g.at.forEach((p,r)=>{if(p){assert.equal(d.N[from+r],v.roster[r]);assert.equal(p[0],Math.round(spots[d.id][kind][from+r][0]*.08))}})
  }
  const skip=v.games[0]?.id;if(skip)assert.ok(!standing(drafts,spots,id,kind,20,skip).games.some(g=>g.id===skip))
 }
})
test('route warnings need five games and never mix sides',()=>{
 const game=(side,at)=>({side,at:[at,null,null,null,null]}),view=n=>({roster:['A','B','C','D','E'],games:[...Array.from({length:n},()=>game('blue',[100,100])),...Array.from({length:9},()=>game('red',[900,900]))]}),ends=[[110,100],[900,900],[0,900],[0,900],[0,900]]
 assert.deepEqual(meetings(view(4),ends,'blue'),[]);assert.deepEqual(meetings(view(5),ends,'blue'),[{i:0,j:0,player:'A',n:5,of:5}])
})
test('champions left drops picks from other games and keeps coach additions',()=>{
 const games=[emptyGame(),emptyGame(false)],list=[{c:'Azir',now:4},{c:'Ryze',now:1},{c:'Corki',now:0}];games[0].slots[6]='Azir';games[0].slots[0]='Zed'
 const left=championsLeft(list,['Zed'],games,1);assert.deepEqual(left.map(x=>[x.c,x.regular,x.gone]),[['Zed',true,null],['Azir',true,'Used in game 1'],['Ryze',false,null]])
 const pool=k=>[[[k],[],[],[],[]],[[],[],[],[],[]]];assert.equal(checkExtras(pool('Zed'),known),null);assert.ok(checkExtras(pool('Nobody'),known));assert.ok(checkExtras([],known))
})
test('reruns of one moment are read as before and after',()=>{
 const run=(calls,issues=[])=>({index:0,scene:'x/0',calls,issues}),[t]=threads([run(['contest','give','give','give','wait'],[{type:'call',ids:[]}]),run(Array(5).fill('contest'))])
 assert.equal(t.tries,2);assert.equal(agreement(t.first),3);assert.equal(settle(t.first).length,2);assert.equal(agreement(t.last),5);assert.equal(settle(t.last).length,0)
})
test('ban planner reads availability from draft order and earlier games',()=>{
 const N=['a','b','c','d','e','v','w','x','y','z'],rest=['b1','c1','d1','e1','v1','w1','x1','y1','z1']
 // Player "a" is always first in the list. Each draft lists only the actions that matter.
 const g=(id,n,pick,draft,win=0,names=N)=>({id:id+'-'+n,g:n,at:'2026-01-'+String(id).padStart(2,'0')+'T0'+n,date:'2026-01-'+id,ids:['T','O'],teams:['Us','Them'],win,N:names,C:[pick,...rest.map(c=>c+id+n)],draft:[...draft,...rest.map((c,i)=>[i<4?0:1,'p',c+id+n])]})
 const games=[
  g(10,1,'Ahri',[[0,'p','Ahri']]),g(10,2,'Zed',[[0,'p','Zed']]),                       // open and picked, then used
  g(11,1,'Ahri',[[0,'p','Ahri']],1),g(11,2,'Syndra',[[1,'b','Zed'],[0,'p','Syndra']],1), // picked, then used
  g(12,1,'Zed',[[1,'b','Ahri'],[0,'p','Zed']]),                                          // banned
  g(13,1,'Zed',[[1,'p','Ahri'],[0,'p','Zed']]),                                          // taken first
  g(14,1,'Zed',[[0,'p','Zed'],[1,'b','Ahri']]),                                          // banned too late to matter: open
  g(15,2,'Zed',[[0,'p','Zed']]),                                                         // game 1 missing: left out
  g(16,1,'Ahri',[[0,'p','Ahri']],0,['sub',...N.slice(1)]),g(17,1,'Syndra',[[0,'p','Syndra']])]
 const view=denials(games,'T',60),a=view.players[0],ahri=a.champs.find(x=>x.c==='Ahri')
 assert.equal(a.player,'a');assert.equal(a.games,8)
 const {played,won,open,without,wonWithout,banned,used,taken}=ahri
 assert.deepEqual({played,won,open,without,wonWithout,banned,used,taken},{played:2,won:1,open:4,without:4,wonWithout:3,banned:1,used:2,taken:1})
 assert.deepEqual(ahri.instead.map(x=>[x.c,x.n]),[['Zed',3],['Syndra',1]])
})
test('ban planner totals add up for every team',()=>{
 for(const {id} of teamList(drafts)){
  const view=denials(drafts,id,60)
  for(const p of view.players)for(const v of p.champs){
   assert.equal(v.open+v.without,p.games);assert.equal(v.banned+v.used+v.taken,v.without);assert.equal(v.games.length,v.without)
   assert.equal(v.instead.reduce((n,x)=>n+x.n,0),v.without);assert.ok(v.played<=v.open&&v.won<=v.played&&v.wonWithout<=v.without)
   assert.equal(v.games.filter(([k])=>view.log[k].won).length,v.wonWithout);assert.ok(!v.instead.some(x=>x.c===v.c))
  }
  assert.ok(banTargets(view).every(x=>x.played>=3))
 }
})
test('CSV reader handles quotes and empty cells',()=>assert.deepEqual(csv('a,b,c\n"x, y",,"q""r"'),[{a:'x, y',b:'',c:'q"r'}]))
