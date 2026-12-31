// Packs the demo for Vercel:  node tools/build-vercel.mjs && vercel deploy --prebuilt --prod
//
// Everything goes inside one function and nothing is published as a static file, because work/ holds
// licensed GRID data. Only the files the demo reads are copied, never seats or team history.
import {cpSync,mkdirSync,rmSync,writeFileSync} from 'node:fs'
const root=new URL('../',import.meta.url),out=new URL('.vercel/output/',root),fn=new URL('functions/demo.func/',out)
rmSync(out,{recursive:true,force:true});mkdirSync(fn,{recursive:true})
for(const path of ['outputs/Demo.mjs','outputs/TrainingRoom.mjs','outputs/prep.mjs','outputs/ui','tools/champions.json','tools/sample-plan.json','work/library.json','work/drafts.json','work/rivers.json','work/spots.json','work/art/map11.png','work/icons','work/clips'])cpSync(new URL(path,root),new URL(path,fn),{recursive:true})
writeFileSync(new URL('.vc-config.json',fn),JSON.stringify({runtime:'nodejs24.x',handler:'outputs/Demo.mjs',launcherType:'Nodejs',shouldAddHelpers:false,maxDuration:60}))
writeFileSync(new URL('config.json',out),JSON.stringify({version:3,routes:[{src:'/.*',dest:'/demo'}]}))
console.log('Packed to .vercel/output')
