// Rift board shared by the live room and solo practice: drawing, routes, pointer input.
// Coordinates are 1200 x 1200 canvas pixels; 1 pixel = 12.5 map units.
const $=id=>document.getElementById(id),board=$('board'),ctx=board.getContext('2d'),col=['#4dbdf5','#ff8a78','#f6c869'],roles=['Top','Jungle','Mid','Bot','Support'],colors=['#7ddaff','#a0ed88','#d6a4ff','#ffcb66','#53ead5']
let key=location.hash.slice(1),state,F,N,C,I,T,pics,t=0,trail=false,pick=-1,idx=0,spots=[],paths=[],draft=[],previous=[],drag=false,busy=false,show=true,seq=0,applied=0,scrub=false
// The seat being drawn for: a player's own, or the one the coach is trying alone.
const seat=()=>state.id>=0?state.id:state.as??-1
const clock=s=>Math.floor(s/60)+':'+String(Math.floor(s%60)).padStart(2,'0')
function xy([x,y]){return [x*.08,(14700-y)*.08]}
function circle(x,y,r,c){ctx.beginPath();ctx.arc(x,y,r,0,7);ctx.fillStyle=c;ctx.fill()}
function line(ps,c,w){ctx.beginPath();ps.forEach(([x,y])=>ctx.lineTo(x,y));ctx.strokeStyle=c;ctx.lineWidth=w;ctx.lineJoin=ctx.lineCap='round';ctx.stroke()}
function paint(f,ev){
ctx.clearRect(0,0,1200,1200)
for(let [id,v] of Object.entries(T)){if(ev.some(e=>e[4]==id))continue;let [x,y]=xy(v);circle(x,y,14,'#101a23');ctx.fillStyle=col[v[2]];ctx.fillRect(x-7,y-7,14,14)}
if(!take||t<take[0]){let [x,y]=pit;circle(x,y,64,'#ffcd6626');ctx.strokeStyle=col[2];ctx.lineWidth=4;ctx.stroke();ctx.font='bold 21px Arial';ctx.textAlign='center';ctx.fillStyle=col[2];ctx.fillText(mark,x,y+7)}
spots=f[3].map((p,i)=>{let [x,y]=xy(p);return {x,y,u:x,v:y,i,c:col[+(i>=5)],p}})
for(let a of spots)if(trail||a.i==pick){let pts=[];for(let k=idx;k>=0&&F[k][0]>=f[0]-20;k--){let b=F[k][3][a.i];if(!b[2]||pts.length&&F[k+1][0]-F[k][0]>10)break;pts.push(xy(b))}line(pts,a.c,5)}
for(let k=0;k<26;k++)for(let a of spots){
for(let b of spots)if(b.i<a.i){let dx=a.u-b.u,dy=a.v-b.v;if(!dx&&!dy)dx=1;let d=Math.hypot(dx,dy)
if(d<91){let m=(91-d)/2/d;a.u+=dx*m;a.v+=dy*m;b.u-=dx*m;b.v-=dy*m}}
a.u=Math.max(51,Math.min(1149,a.u));a.v=Math.max(41,Math.min(1134,a.v))}
for(let a of spots){line([[a.x,a.y],[a.u,a.v]],a.c,3);circle(a.x,a.y,7,a.c)}
for(let {x,y,u,v,i,c,p} of spots){
ctx.save();if(pick>=0&&pick!=i)ctx.globalAlpha=.45
if(!p[2])ctx.globalAlpha=.35
if(pick==i)circle(u,v,48,'white')
circle(u,v,42,'#09131f');circle(u,v,38,c);circle(u,v,32,'#141921')
ctx.save();ctx.clip();if(pics[i].naturalWidth)ctx.drawImage(pics[i],u-34,v-34,68,68);ctx.restore()
ctx.font='bold 23px Arial';ctx.textAlign='center';ctx.lineWidth=7;ctx.strokeStyle='#0a121c';ctx.strokeText(N[i],u,v+60);ctx.fillStyle='#fff';ctx.fillText(N[i],u,v+60);ctx.restore()}
for(let ps of paths){line(ps,'#12151b88',13);line(ps,col[2],7)}
}

const calls={contest:'Contest',give:'Concede',wait:'Undecided'}
let pit=[804,823],mark='DRAGON'
const radius=160
const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1])
const units=d=>Math.round(d/.08).toLocaleString('en-US')
const origin=i=>xy(F[0][3][i])
function route(i,path,label=roles[i]){
 if(!path?.length||pick>=0&&pick!=i)return
 let a=origin(i),b=path.at(-1),color=colors[i],ps=[a,...path]
 if(path.length===1&&Math.hypot(b[0]-a[0],b[1]-a[1])<2){circle(...a,55,color+'55');ctx.strokeStyle=color;ctx.lineWidth=6;ctx.stroke();return}
 line(ps,'#000b',15);line(ps,color,8)
 let q=ps.slice().reverse().find(p=>Math.hypot(p[0]-b[0],p[1]-b[1])>18)||a
 let angle=Math.atan2(b[1]-q[1],b[0]-q[0])
 const tip=d=>[b[0]-24*Math.cos(angle+d),b[1]-24*Math.sin(angle+d)]
 line([tip(.55),b,tip(-.55)],color,9)
 let x=Math.max(63,Math.min(1137,b[0])),y=Math.max(35,b[1]-39)
 ctx.textAlign='center';ctx.font='bold 26px Arial'
 const w=ctx.measureText(label).width/2+12
 x=Math.max(w,Math.min(1200-w,x));ctx.fillStyle='#0b1820';ctx.fillRect(x-w,y-22,2*w,40);ctx.fillStyle=color;ctx.fillText(label,x,y+8)
}
function remember(){previous.push(draft.slice());if(previous.length>50)previous.shift()}
function point(e){let r=board.getBoundingClientRect();return [e.clientX-r.left,e.clientY-r.top].map(v=>Math.min(1200,Math.max(0,Math.round(1200*v/r.width))))}
board.onpointerdown=e=>{
 if(draft.length>=1100||!state||seat()<0||state.locked[seat()]||busy||drag)return
 remember();drag=true;board.setPointerCapture(e.pointerId)
 if(draft.length===1&&draft[0][0]===origin(seat())[0]&&draft[0][1]===origin(seat())[1])draft=[]
 draft.push(point(e));render()
}
board.onpointermove=e=>{if(busy||!drag||draft.length>=1100)return;let p=point(e),b=draft.at(-1);if(Math.hypot(p[0]-b[0],p[1]-b[1])>7){draft.push(p);render()}}
board.onlostpointercapture=board.onpointerup=board.onpointercancel=()=>{drag=false;render()}
$('undo').onclick=()=>{draft=previous.pop()||[];render()}
$('clear').onclick=()=>{remember();draft=[];render()}
$('hold').onclick=()=>{remember();draft=[origin(seat())];render()}
