// What both demo servers share: the pages a visitor sees before they have a room, and what may pass through to one.
import {readFileSync} from 'node:fs'
export const sample=new URL('../tools/sample-plan.json',import.meta.url)
export const page=(status,title,text,action='')=>[status,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','X-Frame-Options':'DENY'},'<!doctype html><html lang=en><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><title>REPS</title><link rel=icon href=/ui/favicon.svg type=image/svg+xml><link rel="alternate icon" href=/ui/favicon.png><link rel=apple-touch-icon href=/ui/favicon.png><link rel=stylesheet href=/ui/app.css><link rel=stylesheet href=/ui/icons.css><header class=top><b>REPS</b></header><div class=page><h1>'+title+'</h1><p class=lede>'+text+'</p>'+action+'</div>']
export const start='<form method=post action=/demo style="margin-top:1.4rem"><button class=primary data-i=play>Open my demo room</button></form>'
// The home page and its pictures work before a visitor has a room.
export const home=()=>[200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','X-Frame-Options':'DENY','Referrer-Policy':'no-referrer'},readFileSync(new URL('ui/home.html',import.meta.url),'utf8').replace('<html lang=en>','<html lang=en data-demo>')]
const types={css:'text/css',js:'text/javascript',mjs:'text/javascript',jpg:'image/jpeg',png:'image/png',svg:'image/svg+xml'}
const asset=path=>path==='/map.png'?'../work/art/map11.png':/^\/icons\/[A-Za-z]+$/.test(path)?'../work'+path+'.png':/^\/ui\/(shots\/)?[a-z-]+\.(css|js|mjs|jpg|svg|png)$/.test(path)?'.'+path:null
export function file(path){
 const at=asset(path);if(!at)return null
 // s-maxage lets a host keep copies near its visitors. A new deployment clears them.
 try{const body=readFileSync(new URL(at,import.meta.url));return [200,{'Content-Type':body[0]===255?'image/jpeg':types[at.split('.').at(-1)],'Cache-Control':'public,max-age=600,s-maxage=86400'},body]}catch{return [404,{},'']}
}
// Only what a room needs. Passing on headers such as Trailer lets one bad request stop every room.
export const forward=req=>Object.fromEntries(['authorization','accept',...(req.method==='POST'?['content-type','content-length']:[])].flatMap(k=>req.headers[k]===undefined?[]:[[k,req.headers[k]]]))
export const wantsPage=(req,path)=>req.method==='GET'&&/^\/[a-z]*$/.test(path)&&(req.headers.accept||'').includes('text/html')
export const allowed=method=>['GET','HEAD','POST'].includes(method)
export const refused=[405,{Allow:'GET, HEAD, POST'},'']
export const closed=req=>req.headers.authorization?[410,{'Content-Type':'application/json'},JSON.stringify('This demo room has closed. Select the REPS logo to open a new one.')]:home()
// Added to every page. It keeps the room awake, and sends a page opened without its private key somewhere useful.
export const tail=path=>'<script>setInterval(()=>fetch("/health"+(document.hidden?"":"?seen")).catch(()=>{}),60000);if(!location.hash)location.replace("'+(path==='/'?'/home':'/demo')+'")</script>'
export const guard=handle=>(req,res)=>handle(req,res).catch(e=>{console.error(e.message);if(res.headersSent)res.destroy();else{res.writeHead(500);res.end()}})
