// The demo on Vercel. Every visitor gets a room on a small server of its own (a Vercel Sandbox), and this
// function passes their requests to it. The room's address travels in a signed cookie, so it makes no
// difference which copy of the function answers. tools/build-vercel.mjs packs and prepares all of it.
import {Sandbox} from '@vercel/sandbox'
import {createHmac,randomBytes,timingSafeEqual} from 'node:crypto'
import {allowed,closed,file,forward,guard,home,page,refused,start,tail,wantsPage} from './front.mjs'

const {REPS_SECRET:secret,REPS_SNAPSHOT:snapshotId}=process.env,minutes=n=>n*60000
if(!secret||!snapshotId)throw Error('REPS_SECRET and REPS_SNAPSHOT are required')
// A room is "<sandbox address>-<sandbox name>-<signature>". Without the signature, a visitor could point us at any address.
const sign=text=>createHmac('sha256',secret).update(text).digest('hex').slice(0,32)
function check(code){
 const m=/^(sb-[a-z0-9]+)-([a-f0-9]{12})-([a-f0-9]{32})$/.exec(code||'');if(!m)return null
 return timingSafeEqual(Buffer.from(m[3]),Buffer.from(sign(m[1]+'-'+m[2])))?{code,host:m[1]+'.vercel.run',name:'reps-'+m[2]}:null
}
// Our own rooms mark every answer. Anything else is Vercel saying the sandbox has gone.
async function ask(room,path,options={}){
 const r=await fetch('https://'+room.host+path,{redirect:'manual',signal:AbortSignal.timeout(20000),...options}).catch(()=>null)
 return r?.headers.get('x-reps')?r:null
}
async function open(origin){
 const id=randomBytes(6).toString('hex'),box=await Sandbox.create({name:'reps-'+id,source:{type:'snapshot',snapshotId},persistent:false,resources:{vcpus:1},ports:[8080],networkPolicy:'deny-all',timeout:minutes(15)})
 try{
  const host=new URL(box.domain(8080)).host,text=host.replace(/\.vercel\.run$/,'')+'-'+id,room=check(text+'-'+sign(text))
  if(!room)throw Error('Unexpected sandbox address')
  await box.runCommand({cmd:'node',args:['outputs/TrainingRoom.mjs'],cwd:'/vercel',detached:true,env:{REPS_PORT:'8080',REPS_STATE:'/vercel/state',REPS_HOST:host,REPS_PUBLIC:origin+'/r/'+room.code}})
  for(let i=0;!await ask(room,'/home',{signal:AbortSignal.timeout(3000)});i++){if(i>60)throw Error('Room did not start');await new Promise(r=>setTimeout(r,200))}
  room.coach=JSON.parse(await box.readFileToBuffer({path:'/vercel/state/seats-8080.json'})).keys[0]
  return room
 }catch(e){await box.stop().catch(()=>{});throw e}
}

export default guard(async(req,res)=>{
 const reply=([status,headers,body])=>{res.writeHead(status,headers);res.end(body)}
 const path=req.url.split('?')[0],cookies=Object.fromEntries((req.headers.cookie||'').split(/; */).map(c=>c.split('=')))
 const [code,coach]=(cookies.reps||'').split('.'),own=/^[a-f0-9]{48}$/.test(coach)?check(code):null,guest=check(cookies.repsguest),room=guest||own
 const origin='https://'+req.headers.host,safe='; Path=/; HttpOnly; Secure; SameSite=Lax'
 if(!allowed(req.method))return reply(refused)
 // An invite link carries the room, so it works on a phone that has never opened the demo. The seat key stays after the #.
 const invited=/^\/r\/([a-z0-9-]+)\/$/.exec(path)?.[1]
 if(invited){
  const to=check(invited);if(!to||!await ask(to,'/home'))return reply(page(404,'This room has closed','Ask your coach for a new link, or open a room of your own.',start))
  return reply([303,{'Set-Cookie':'repsguest='+invited+safe+'; Max-Age=86400',Location:'/'},''])
 }
 if(path==='/health'){
  // Rooms close 15 minutes after the coach's last page, and Vercel ends every room at 45.
  if(own&&req.url.endsWith('?seen'))await Sandbox.get({name:own.name}).then(box=>box.extendTimeout(minutes(1))).catch(()=>{})
  return reply([200,{'Content-Type':'text/plain','Cache-Control':'no-store'},'ok'])
 }
 const still=file(path);if(still)return reply(still)
 if(path==='/home'&&(!room||!await ask(room,'/home')))return reply(home())
 if(path==='/demo'){
  if(req.method==='GET')return own&&await ask(own,'/home')?reply([303,{Location:'/scout#'+coach},'']):reply(home())
  if(![origin,'null'].includes(req.headers.origin))return reply([403,{},'Forbidden'])
  try{
   const mine=own&&await ask(own,'/home')?{...own,coach}:await open(origin)
   return reply([303,{'Set-Cookie':['reps='+mine.code+'.'+mine.coach+safe+'; Max-Age=86400','repsguest='+safe+'; Max-Age=0'],Location:'/scout#'+mine.coach},''])
  }catch(e){
   console.error(e.message);const full=[402,429].includes(e.response?.status)
   return reply(full?page(503,'Every demo room is in use','Rooms free up within 45 minutes. Try again shortly, or run REPS on your own computer from the repository.',start):page(500,'The room did not open','Something went wrong while starting it. Try again.',start))
  }
 }
 if(!room)return reply(closed(req))
 let body
 if(req.method==='POST'){const parts=[];let size=0;for await(const c of req){size+=c.length;if(size>50000)return reply([413,{'Content-Type':'application/json'},'"Route too long"']);parts.push(c)}body=Buffer.concat(parts)}
 const {'content-length':_,...headers}=forward(req),from=await ask(room,req.url,{method:req.method,headers,body})
 if(!from)return reply(closed(req))
 const keep=Object.fromEntries(['content-type','cache-control','referrer-policy','x-frame-options','location'].flatMap(k=>from.headers.has(k)?[[k,from.headers.get(k)]]:[])),content=Buffer.from(await from.arrayBuffer())
 reply([from.status,keep,wantsPage(req,path)?Buffer.concat([content,Buffer.from(tail(path))]):content])
})
