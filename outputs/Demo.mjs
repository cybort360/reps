// Public demo: every visitor gets a private REPS room of their own, with a match plan already started.
//
//   PORT=8080 node outputs/Demo.mjs
//
// REPS keeps one team per process, so each visitor runs in a separate process behind this small proxy.
// Rooms close after 30 idle minutes. REPS_ROOMS limits how many run at once (default 8).
import {spawn} from 'node:child_process'
import {randomBytes} from 'node:crypto'
import {mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs'
import http from 'node:http'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {createServer} from 'node:net'
import {pipeline} from 'node:stream'

const port=Number(process.env.PORT||8080),limit=Number(process.env.REPS_ROOMS||8),idle=30*60000,rooms=new Map()
const sample=readFileSync(new URL('../tools/sample-plan.json',import.meta.url),'utf8')
const freePort=()=>new Promise((ok,fail)=>{const s=createServer();s.once('error',fail);s.listen(0,'127.0.0.1',()=>{const {port}=s.address();s.close(()=>ok(port))})})
function close(id){const r=rooms.get(id);if(!r)return;rooms.delete(id);r.child?.kill();rmSync(r.folder,{recursive:true,force:true})}
async function open(origin){
 for(const [id,r] of rooms)if(Date.now()-r.used>idle)close(id)
 if(rooms.size>=limit)return null
 const id=randomBytes(24).toString('hex'),room={used:Date.now(),invite:randomBytes(12).toString('hex'),folder:mkdtempSync(join(tmpdir(),'reps-'))}
 rooms.set(id,room) // Holds the place while the room starts, so the limit cannot be passed.
 try{
  room.port=await freePort()
  writeFileSync(join(room.folder,'prep-'+room.port+'.json'),sample)
  room.child=spawn(process.execPath,[new URL('TrainingRoom.mjs',import.meta.url).pathname],{env:{PATH:process.env.PATH,...(process.env.LD_LIBRARY_PATH?{LD_LIBRARY_PATH:process.env.LD_LIBRARY_PATH}:{}),REPS_PORT:String(room.port),REPS_STATE:room.folder,REPS_PUBLIC:origin+'/r/'+room.invite},stdio:['ignore','pipe','inherit']})
  room.child.once('exit',()=>close(id))
  await new Promise((ok,fail)=>{room.child.stdout.once('data',ok);room.child.once('exit',()=>fail(Error('Room did not start')));room.child.once('error',fail);setTimeout(()=>fail(Error('Room took too long')),15000).unref()})
  room.coach=JSON.parse(readFileSync(join(room.folder,'seats-'+room.port+'.json'))).keys[0]
  return id
 }catch(e){close(id);throw e}
}
const page=(status,title,text,action='')=>[status,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','X-Frame-Options':'DENY'},'<!doctype html><html lang=en><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><title>REPS</title><link rel=icon href=/ui/favicon.svg type=image/svg+xml><link rel="alternate icon" href=/ui/favicon.png><link rel=apple-touch-icon href=/ui/favicon.png><link rel=stylesheet href=/ui/app.css><link rel=stylesheet href=/ui/icons.css><header class=top><b>REPS</b></header><div class=page><h1>'+title+'</h1><p class=lede>'+text+'</p>'+action+'</div>']
const start='<form method=post action=/demo style="margin-top:1.4rem"><button class=primary data-i=play>Open my demo room</button></form>'
// The home page and its pictures work before a visitor has a room.
const home=()=>[200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','X-Frame-Options':'DENY','Referrer-Policy':'no-referrer'},readFileSync(new URL('ui/home.html',import.meta.url),'utf8').replace('<html lang=en>','<html lang=en data-demo>')]
const types={css:'text/css',js:'text/javascript',mjs:'text/javascript',jpg:'image/jpeg',png:'image/png',svg:'image/svg+xml'}
const asset=path=>path==='/map.png'?'../work/art/map11.png':/^\/icons\/[A-Za-z]+$/.test(path)?'../work'+path+'.png':/^\/ui\/(shots\/)?[a-z-]+\.(css|js|mjs|jpg|svg|png)$/.test(path)?'.'+path:null

async function handle(req,res){
 const reply=([status,headers,body])=>{res.writeHead(status,headers);res.end(body)}
 const path=req.url.split('?')[0],cookie=/(?:^|; )reps=([a-f0-9]{48})/.exec(req.headers.cookie||'')?.[1],guest=/(?:^|; )repsguest=([a-f0-9]{24})/.exec(req.headers.cookie||'')?.[1]
 const byInvite=code=>[...rooms.values()].find(r=>r.coach&&r.invite===code),own=rooms.get(cookie),room=byInvite(guest)||own
 const secure=req.headers['x-forwarded-proto']==='https',origin=(secure?'https://':'http://')+req.headers.host
 // An invite link carries the room, so it works on a phone that has never opened the demo. The seat key stays after the #.
 const invited=/^\/r\/([a-f0-9]{24})\/$/.exec(path)?.[1]
 if(invited){
  if(!byInvite(invited))return reply(page(404,'This room has closed','Ask your coach for a new link, or open a room of your own.',start))
  res.writeHead(303,{'Set-Cookie':'repsguest='+invited+'; Path=/; HttpOnly; SameSite=Lax; Max-Age=86400'+(secure?'; Secure':''),Location:'/'});return res.end()
 }
 if(path==='/health'){
  // Open pages call this so the host stays awake. Only a tab someone is looking at keeps its room.
  if(room&&req.url.endsWith('?seen'))room.used=Date.now()
  return reply([200,{'Content-Type':'text/plain'},'ok'])
 }
 if(asset(path)&&!room){
  try{return reply([200,{'Content-Type':types[asset(path).split('.').at(-1)]},readFileSync(new URL(asset(path),import.meta.url))])}catch{return reply([404,{},''])}
 }
 if(path==='/home'&&req.method==='GET')return reply(home())
 if(path==='/demo'&&req.method==='POST'){
  if(req.headers.origin&&req.headers.origin!==origin&&req.headers.origin!=='null')return reply([403,{},'Forbidden'])
  try{
   const id=own?.coach?cookie:await open(origin)
   if(!id)return reply(page(503,'Every demo room is in use','Rooms free up after 30 idle minutes. Try again shortly, or run REPS on your own computer from the repository.',start))
   const tail='; Path=/; HttpOnly; SameSite=Lax'+(secure?'; Secure':'')
   res.writeHead(303,{'Set-Cookie':['reps='+id+tail+'; Max-Age=86400','repsguest='+tail+'; Max-Age=0'],Location:'/scout#'+rooms.get(id).coach});return res.end()
  }catch(e){console.error(e.message);return reply(page(500,'The room did not open','Something went wrong while starting it. Try again.',start))}
 }
 if(!['GET','HEAD','POST'].includes(req.method))return reply([405,{Allow:'GET, HEAD, POST'},''])
 if(!room?.coach)return reply(req.headers.authorization?[410,{'Content-Type':'application/json'},JSON.stringify('This demo room has closed. Select the REPS logo to open a new one.')]:home())
 room.used=Date.now()
 const html=req.method==='GET'&&/^\/[a-z]*$/.test(path)&&(req.headers.accept||'').includes('text/html')
 if(path==='/demo'){if(!own?.coach||own!==room)return reply(home());res.writeHead(303,{Location:'/scout#'+own.coach});return res.end()}
 // Only what a room needs. Passing on headers such as Trailer lets one bad request stop every room.
 const headers=Object.fromEntries(['authorization','accept',...(req.method==='POST'?['content-type','content-length']:[])].flatMap(k=>req.headers[k]===undefined?[]:[[k,req.headers[k]]]))
 const up=http.request({agent:false,host:'127.0.0.1',port:room.port,path:req.url,method:req.method,headers:{...headers,host:'127.0.0.1:'+room.port}},from=>{
  if(!html){res.writeHead(from.statusCode,from.headers);return pipeline(from,res,()=>{})}
  // A page opened without its private key goes back to the home page or the visitor's own room.
  const {'content-length':__,...rest}=from.headers;res.writeHead(from.statusCode,rest);from.on('error',()=>res.destroy());from.pipe(res,{end:false});from.on('end',()=>res.end('<script>setInterval(()=>fetch("/health"+(document.hidden?"":"?seen")).catch(()=>{}),60000);if(!location.hash)location.replace("'+(path==='/'?'/home':'/demo')+'")</script>'))
 })
 up.on('error',()=>{if(!res.headersSent)reply(page(502,'This room has closed','Open a new one to continue.',start));else res.destroy()})
 // Only POST carries a body. Sent on any other method it could reach the room as a second, hidden request.
 if(req.method==='POST')pipeline(req,up,()=>{});else{req.resume();up.end()}
}
export default function handler(req,res){
 return handle(req,res).catch(e=>{console.error(e.message);if(res.headersSent)res.destroy();else{res.writeHead(500);res.end()}})
}
// Vercel imports the handler. Everywhere else this file is the server.
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)http.createServer(handler).listen(port,()=>console.log('REPS demo on port '+port))
for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>{for(const id of [...rooms.keys()])close(id);process.exit()})
