// Draws where players stood in past games: a soft glow that builds up, plus one dot per game.
// Points are 1200 x 1200 board pixels, the same as the room.
function heat(ctx,points,color){
 for(const [x,y] of points){
  const g=ctx.createRadialGradient(x,y,0,x,y,95);g.addColorStop(0,color+'5c');g.addColorStop(1,color+'00')
  ctx.fillStyle=g;ctx.fillRect(x-95,y-95,190,190)
 }
 for(const [x,y] of points){ctx.beginPath();ctx.arc(x,y,9,0,7);ctx.fillStyle=color;ctx.fill();ctx.lineWidth=3;ctx.strokeStyle='#0b1820';ctx.stroke()}
}
function heatLabel(ctx,points,text,color){
 if(!points.length)return
 // Label the spot with the most games around it, not the average, which can land in a wall.
 const [x,y]=points.reduce((best,p)=>{const n=points.filter(q=>Math.hypot(q[0]-p[0],q[1]-p[1])<110).length;return n>best.n?{n,p}:best},{n:0}).p
 ctx.font='bold 27px Arial';ctx.textAlign='center';const w=ctx.measureText(text).width/2+12,cx=Math.max(w,Math.min(1200-w,x)),cy=Math.max(60,y)
 ctx.fillStyle='#0b1820';ctx.fillRect(cx-w,cy-58,2*w,38);ctx.fillStyle=color;ctx.fillText(text,cx,cy-30)
}
