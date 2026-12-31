// Prepares the demo on Vercel:
//
//   node --env-file=.env.local tools/build-vercel.mjs && vercel deploy --prebuilt --prod
//
// Match data goes into a private sandbox snapshot that rooms start from. The public side is one function
// with the pages and images, and no static files, so nothing in work/ can be downloaded.
// Needs `vercel link`, `vercel env pull .env.local`, and a REPS_SECRET in the project's settings.
import {execFileSync} from 'node:child_process'
import {cpSync,mkdirSync,readFileSync,readdirSync,rmSync,writeFileSync} from 'node:fs'
import {createRequire} from 'node:module'
import {fileURLToPath,pathToFileURL} from 'node:url'
const root=new URL('../',import.meta.url),out=new URL('.vercel/output/',root),fn=new URL('functions/demo.func/',out),run=(cmd,args)=>execFileSync(cmd,args,{cwd:fileURLToPath(root),stdio:'pipe'})
for(const old of [out,new URL('.vercel/icons/',root)])rmSync(old,{recursive:true,force:true})
mkdirSync(fn,{recursive:true});mkdirSync(new URL('.vercel/icons/',root))
for(const path of ['outputs/Vercel.mjs','outputs/front.mjs','outputs/ui','work/art/map11.png','work/icons'])cpSync(new URL(path,root),new URL(path,fn),{recursive:true})
// 96-pixel JPEGs are about a fifth of the size, which matters with 170 of them on the draft board. Needs macOS.
const icons=new URL('work/icons/',fn),names=readdirSync(icons).filter(f=>f.endsWith('.png'))
run('sips',['-s','format','jpeg','-s','formatOptions','75','-Z','96',...names.map(f=>fileURLToPath(new URL(f,icons))),'--out',fileURLToPath(new URL('.vercel/icons/',root))])
for(const f of names)cpSync(new URL('.vercel/icons/'+f.replace('.png','.jpg'),root),new URL(f,icons))
rmSync(new URL('.vercel/icons/',root),{recursive:true})
writeFileSync(new URL('package.json',fn),'{"private":true}')
run('npm',['install','--ignore-scripts','--no-audit','--no-fund','--prefix',fileURLToPath(fn),'@vercel/sandbox@5.4.1'])

const {Sandbox,Snapshot}=await import(pathToFileURL(createRequire(new URL('package.json',fn)).resolve('@vercel/sandbox')))
const pack=fileURLToPath(new URL('.vercel/room.tgz',root))
run('tar',['--no-xattrs','-czf',pack,'outputs/TrainingRoom.mjs','outputs/prep.mjs','outputs/ui','tools/champions.json','tools/sample-plan.json','work/library.json','work/drafts.json','work/rivers.json','work/spots.json','work/art/map11.png','work/clips','-C',fileURLToPath(fn),'work/icons'])
console.log('Preparing the room image. This takes about a minute.')
const old=await (await Snapshot.list()).toArray(),box=await Sandbox.create({persistent:false,resources:{vcpus:1},timeout:300000})
await box.writeFiles([{path:'/vercel/room.tgz',content:readFileSync(pack)}])
const made=await box.runCommand('sh',['-c','cd /vercel && tar -xzf room.tgz && rm room.tgz && mkdir -p state && cp tools/sample-plan.json state/prep-8080.json'])
if(made.exitCode)throw Error(await made.stderr())
// Outlives judging, then goes away by itself.
const {snapshotId}=await box.snapshot({expiration:45*86400000});rmSync(pack)
writeFileSync(new URL('.vc-config.json',fn),JSON.stringify({runtime:'nodejs24.x',handler:'outputs/Vercel.mjs',launcherType:'Nodejs',shouldAddHelpers:false,maxDuration:60,environment:{REPS_SNAPSHOT:snapshotId}}))
writeFileSync(new URL('config.json',out),JSON.stringify({version:3,routes:[{src:'/.*',dest:'/demo'}]}))
console.log('Packed to .vercel/output. Once it is deployed, older room images can go:',old.filter(s=>s.status==='created').map(s=>s.snapshotId||s.id).join(' ')||'none')
