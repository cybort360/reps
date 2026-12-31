// Downloads champion portraits and the map from Riot's Data Dragon into work/. About 5 MB.
//
//   node tools/get-art.mjs
//
// These images belong to Riot Games and are not committed.
import {existsSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs'
const source=process.env.REPS_ART_SOURCE||'https://ddragon.leagueoflegends.com/cdn/16.24.1/img/'
const work=process.env.REPS_ART_FOLDER?new URL('file://'+process.env.REPS_ART_FOLDER+'/'):new URL('../work/',import.meta.url)
const champions=JSON.parse(readFileSync(new URL('champions.json',import.meta.url)))
const files=[['map/map11.png','art/map11.png'],...champions.map(({icon})=>['champion/'+icon+'.png','icons/'+icon+'.png'])].filter(([,to])=>!existsSync(new URL(to,work)))
for(const folder of ['art/','icons/'])mkdirSync(new URL(folder,work),{recursive:true})
console.log(files.length?'Downloading '+files.length+' images':'All images are already here')
await Promise.all(Array.from({length:8},async()=>{
 for(let next;next=files.pop();){
  const [from,to]=next,r=await fetch(source+from)
  if(!r.ok)throw Error(from+': '+r.status)
  writeFileSync(new URL(to,work),Buffer.from(await r.arrayBuffer()))
 }
}))
