// Draft rules shared by the server and the draft board, so both always agree on what is legal.
// F is the team that picks first, S the other one. In 2026 that is a separate choice from map side.
export const ORDER='Fb Sb Fb Sb Fb Sb Fp Sp Sp Fp Fp Sp Sb Fb Sb Fb Sp Fp Fp Sp'.split(' ').map(t=>({first:t[0]==='F',ban:t[1]==='b'}))
export const ROLES=['Top','Jungle','Mid','Bot','Support']
export const US='47351' // Cloud9's GRID team ID
export const emptyGame=(ours=true)=>({ours,side:ours?'blue':'red',slots:Array(20).fill(null),roles:[{},{}]})
// 0 is Cloud9, 1 the opponent.
export const teamAt=(game,i)=>ORDER[i].first===game.ours?0:1
export const picks=(game,team)=>game.slots.filter((c,i)=>c&&!ORDER[i].ban&&teamAt(game,i)===team)
export const nextSlot=game=>game.slots.indexOf(null)

// Why a champion cannot go in this slot, or null. Fearless: picks lock for both teams all series, bans do not.
export function blocked(games,index,champion,slot=-1){
 const here=games[index].slots.findIndex((c,i)=>c===champion&&i!==slot)
 if(here>=0)return ORDER[here].ban?'Banned':'Picked'
 for(let g=0;g<games.length;g++)if(g!==index&&games[g].slots.some((c,i)=>c===champion&&!ORDER[i].ban))return 'Used in game '+(g+1)
 return null
}

function* seats(list,free){
 if(!list.length){yield [];return}
 for(const r of free)for(const rest of seats(list.slice(1),free.filter(x=>x!==r)))yield [r,...rest]
}
// Champions by role. Coach choices win; the rest go where pros play them most.
export function lineup(game,team,usage){
 const out=Array(5).fill(null),set=game.roles[team]||{},loose=[]
 for(const c of picks(game,team))if(set[c]!==undefined&&!out[set[c]])out[set[c]]=c;else loose.push(c)
 let best=null,score=-1
 for(const option of seats(loose,[0,1,2,3,4].filter(r=>!out[r]))){
  const value=option.reduce((n,r,i)=>{const u=usage[loose[i]]||[],total=u.reduce((a,b)=>a+b,0);return n+(total?u[r]/total:.2)},0)
  if(value>score){score=value;best=option}
 }
 best?.forEach((r,i)=>out[r]=loose[i])
 return out
}

// What one player still has for a game. Regulars were picked twice or more, or added by the coach.
export function championsLeft(list,extra,games,index){
 const used=c=>blocked(games,index,c)
 return [...extra.map(c=>({c,n:list.find(x=>x.c===c)?.now||0,extra:true,regular:true,gone:used(c)})),
  ...list.filter(x=>x.now>0&&!extra.includes(x.c)).map(x=>({c:x.c,n:x.now,extra:false,regular:x.now>1,gone:used(x.c)}))]
}
export const noExtras=()=>[0,1].map(()=>Array.from({length:5},()=>[]))
export function checkExtras(extra,known){
 return Array.isArray(extra)&&extra.length===2&&extra.every(team=>Array.isArray(team)&&team.length===5&&team.every(list=>Array.isArray(list)&&list.length<=30&&new Set(list).size===list.length&&list.every(c=>known.has(c))))?null:'Unknown champion in a player pool'
}

export function checkGames(games,format,known){
 if(!Array.isArray(games)||games.length!==format)return 'Wrong number of games'
 for(const [g,game] of games.entries()){
  if(typeof game?.ours!=='boolean'||!['blue','red'].includes(game.side)||!Array.isArray(game.slots)||game.slots.length!==20||!Array.isArray(game.roles)||game.roles.length!==2)return 'Draft data is incomplete'
  for(const [i,c] of game.slots.entries())if(c!==null){
   if(!known.has(c))return 'Unknown champion'
   const why=blocked(games,g,c,i);if(why)return c+' cannot be used in game '+(g+1)+': '+why.toLowerCase()
  }
  for(const set of game.roles)if(!set||typeof set!=='object'||Object.entries(set).some(([c,r])=>!known.has(c)||![0,1,2,3,4].includes(r)))return 'Draft data is incomplete'
 }
 return null
}
