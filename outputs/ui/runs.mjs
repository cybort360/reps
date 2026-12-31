// Reading rehearsal results, shared by the rehearsal page and the printed brief.
import {ROLES} from './draft-rules.mjs'
const list=ids=>{const n=ids.map(i=>ROLES[i]);return n.length<2?n.join(''):n.slice(0,-1).join(', ')+' and '+n.at(-1)}
const who=(calls,v)=>calls.flatMap((c,i)=>c===v?[i]:[])
const issue=(x,calls)=>x.type==='call'?'Split call: '+list(who(calls,'contest'))+' contest, '+list(who(calls,'give'))+' concede':x.type==='gap'?list(x.ids)+' expect each other but finish apart':'The team contests with nobody at the pit'
export const agreement=r=>Math.max(who(r.calls,'contest').length,who(r.calls,'give').length)
export const settle=r=>[...r.issues.map(x=>issue(x,r.calls)),...r.calls.flatMap((c,i)=>c==='wait'?[ROLES[i]+' had no call']:[])]
// Every go at the same moment for the same game, newest moment first.
export function threads(runs){
 const out=new Map()
 for(const r of runs){const k=r.index+'/'+r.scene,t=out.get(k)||{first:r,tries:0};out.delete(k);out.set(k,{...t,last:r,tries:t.tries+1})}
 return [...out.values()].reverse()
}
