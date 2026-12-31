// QR codes drawn in the browser, so private invite links never go to another service.
// Byte mode, medium error correction, versions 1 to 10 (up to 213 characters).
function qr(text){
 const data=[...new TextEncoder().encode(text)]
 const T=[[26,10,1],[44,16,1],[70,26,1],[100,18,2],[134,24,2],[172,16,4],[196,18,4],[242,22,4],[292,22,5],[346,26,5]]
 const version=T.findIndex(([all,ec,n],i)=>all-ec*n>=data.length+(i>8?3:2))+1;if(!version)throw Error('Link is too long for a QR code')
 const [all,ec,count]=T[version-1],room=all-ec*count,size=17+4*version
 // Data bits: mode, length, bytes, end, then alternating padding.
 const bits=[],push=(v,n)=>{while(n--)bits.push(v>>n&1)}
 push(4,4);push(data.length,version>9?16:8);data.forEach(b=>push(b,8));push(0,Math.min(4,room*8-bits.length));while(bits.length%8)bits.push(0)
 const words=[];for(let i=0;i<bits.length;i+=8)words.push(parseInt(bits.slice(i,i+8).join(''),2))
 for(let i=0;words.length<room;i++)words.push(i%2?17:236)
 // Reed-Solomon over GF(256).
 const exp=[],log=[];for(let i=0,x=1;i<255;i++){exp[i]=x;log[x]=i;x<<=1;if(x>255)x^=285}
 const mul=(a,b)=>a&&b?exp[(log[a]+log[b])%255]:0
 let gen=[1];for(let i=0;i<ec;i++){const next=Array(gen.length+1).fill(0);gen.forEach((g,k)=>{next[k]^=g;next[k+1]^=mul(g,exp[i])});gen=next}
 const small=Math.floor(room/count),longer=room%count,blocks=[];let at=0
 for(let b=0;b<count;b++){
  const d=words.slice(at,at+=small+(b>=count-longer?1:0)),rest=[...d,...Array(ec).fill(0)]
  for(let i=0;i<d.length;i++){const f=rest[i];if(f)gen.forEach((g,k)=>rest[i+k]^=mul(g,f))}
  blocks.push([d,rest.slice(d.length)])
 }
 const stream=[];for(let i=0;i<=small;i++)for(const [d] of blocks)if(i<d.length)stream.push(d[i])
 for(let i=0;i<ec;i++)for(const [,e] of blocks)stream.push(e[i])
 const code=stream.flatMap(w=>[7,6,5,4,3,2,1,0].map(k=>w>>k&1))
 // Fixed patterns. null marks a cell that still takes data.
 const base=Array.from({length:size},()=>Array(size).fill(null)),put=(r,c,v)=>{if(r>=0&&c>=0&&r<size&&c<size)base[r][c]=v?1:0}
 for(const [r,c] of [[0,0],[0,size-7],[size-7,0]])for(let y=-1;y<8;y++)for(let x=-1;x<8;x++){const d=Math.max(Math.abs(x-3),Math.abs(y-3));put(r+y,c+x,d!==2&&d!==4)}
 for(let i=8;i<size-8;i++){put(6,i,i%2===0);put(i,6,i%2===0)}
 const mid=version<2?[]:version<7?[6,10+4*version]:[6,8+2*version,10+4*version]
 for(const r of mid)for(const c of mid)if(!(r===6&&c===6||r===6&&c===size-7||r===size-7&&c===6))for(let y=-2;y<3;y++)for(let x=-2;x<3;x++)put(r+y,c+x,Math.max(Math.abs(x),Math.abs(y))!==1)
 const bch=(v,poly,n)=>{let d=v<<n;const top=x=>31-Math.clz32(x);while(d&&top(d)>=n)d^=poly<<(top(d)-n);return v<<n|d}
 const format=(grid,mask)=>{
  const f=bch(mask,0x537,10)^0x5412,bit=i=>f>>i&1 // medium correction is 00
  for(let i=0;i<15;i++){
   grid[i<6?i:i<8?i+1:size-15+i][8]=bit(i)
   grid[8][i<8?size-1-i:i<9?7:14-i]=bit(i)
  }
  grid[size-8][8]=1
 }
 if(version>6){const v=bch(version,0x1f25,12);for(let i=0;i<18;i++){const r=Math.floor(i/3),c=size-11+i%3;put(r,c,v>>i&1);put(c,r,v>>i&1)}}
 format(base,0)
 const masks=[(r,c)=>(r+c)%2,r=>r%2,(r,c)=>c%3,(r,c)=>(r+c)%3,(r,c)=>(Math.floor(r/2)+Math.floor(c/3))%2,(r,c)=>r*c%2+r*c%3,(r,c)=>(r*c%2+r*c%3)%2,(r,c)=>((r+c)%2+r*c%3)%2]
 const draw=mask=>{
  const grid=base.map(r=>r.slice());let i=0,up=true
  for(let c=size-1;c>0;c-=2){if(c===6)c--;for(let k=0;k<size;k++){const r=up?size-1-k:k;for(const x of [c,c-1])if(grid[r][x]===null)grid[r][x]=(code[i++]||0)^(masks[mask](r,x)?0:1)}up=!up}
  format(grid,mask);return grid
 }
 // Prefer the mask with the fewest long runs, solid squares and imbalance.
 const cost=g=>{
  let n=0;const lines=[...g,...g[0].map((_,c)=>g.map(r=>r[c]))]
  for(const l of lines){let run=1;for(let i=1;i<=size;i++)if(l[i]===l[i-1])run++;else{if(run>4)n+=run-2;run=1}n+=40*(l.join('').match(/(?=10111010000|00001011101)/g)||[]).length}
  for(let r=1;r<size;r++)for(let c=1;c<size;c++)if(g[r][c]===g[r-1][c]&&g[r][c]===g[r][c-1]&&g[r][c]===g[r-1][c-1])n+=3
  return n+10*Math.floor(Math.abs(g.flat().reduce((a,b)=>a+b)/size/size*20-10))
 }
 return masks.map((_,m)=>draw(m)).reduce((a,b)=>cost(b)<cost(a)?b:a)
}
function qrImage(text){
 const g=qr(text),n=g.length+8
 return '<svg class=qr viewBox="0 0 '+n+' '+n+'" role=img aria-label="QR code" shape-rendering=crispEdges><path fill=#fff d="M0 0h'+n+'v'+n+'H0z"/><path fill=#000 d="'+g.flatMap((r,y)=>r.flatMap((v,x)=>v?['M'+(x+4)+' '+(y+4)+'h1v1h-1z']:[])).join('')+'"/></svg>'
}
