// Shared by the three match prep pages.
const $=id=>document.getElementById(id),key=location.hash.slice(1)
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;')
const day=d=>new Date(d+'T12:00').toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'})
const plural=(n,one,many=one+'s')=>n+' '+(n===1?one:many)
let icons={}
const face=(c,extra='')=>'<img alt="" loading=lazy src="/icons/'+icons[c]+'"'+extra+'>'
async function api(path,body){
 let r
 try{r=await fetch('/'+path,{method:body?'POST':'GET',headers:{Authorization:'Bearer '+key},body:body&&JSON.stringify(body)})}catch{throw Error('Connection lost. Check that REPS is still running.')}
 const v=await r.json();if(!r.ok)throw Error(v);return v
}
function fail(e){$('error').textContent=e.message;scrollTo(0,0)}
