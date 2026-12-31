// Shared page furniture: header, in-page confirmation, copying, segmented choices.
const NAV={
 coach:[['prep','/scout','Match prep'],['room','/','Room'],['practice','/planner','Practice'],['scenarios','/library','Scenarios'],['playbook','/playbook','Playbook'],['review','/weekly','Review']],
 player:[['room','/','Room'],['me','/me','My practice']]
}
function shell(kind,here,who=''){
 const top=document.querySelector('.top')
 top.innerHTML='<a class=logo href="/home'+location.hash+'" aria-label="REPS home"'+(here==='home'?' aria-current=page':'')+'>REPS</a><nav aria-label=Main>'+(NAV[kind]||[]).map(([id,path,label])=>'<a data-i='+({me:'practice',prep:'target'}[id]||id)+' href="'+path+location.hash+'"'+(id===here?' aria-current=page':'')+'>'+label+'</a>').join('')+'</nav><span class=who data-i=user></span>'
 top.querySelector('.who').textContent=who
}
function reviewTabs(here){tabs(here,[['week','/weekly','This week'],['trends','/progress','Trends']])}
function prepTabs(here){tabs(here,[['show','/scout','Opponent'],['draft','/draft','Draft board'],['play','/rehearse','Rehearsal']])}
function tabs(here,list){
 document.querySelector('.sub').innerHTML=list.map(([id,path,label])=>'<a data-i='+id+' href="'+path+location.hash+'"'+(id===here?' aria-current=page':'')+'>'+label+'</a>').join('')
}
// Replaces window.confirm, which some embedded browsers silently cancel.
function ask(question,detail,yes){
 return new Promise(done=>{
  const d=document.createElement('dialog')
  d.innerHTML='<h2></h2><p></p><div class=actions><button class=primary value=yes></button><button value=no data-i=close>Cancel</button></div>'
  d.querySelector('h2').textContent=question;d.querySelector('p').textContent=detail;d.querySelector('.primary').textContent=yes
  d.onclick=e=>{if(e.target.value)d.close(e.target.value)}
  d.onclose=()=>{d.remove();done(d.returnValue==='yes')}
  document.body.append(d);d.showModal()
 })
}
// navigator.clipboard is missing on http:// LAN addresses, so fall back to a selection copy.
async function copyText(text){
 try{await navigator.clipboard.writeText(text);return true}catch{}
 const box=document.createElement('textarea'),host=document.querySelector('dialog[open]')||document.body
 box.value=text;host.append(box);box.select()
 const ok=document.execCommand('copy');box.remove();return ok
}
// <div class=seg data-for=ID> buttons write their value into <input type=hidden id=ID>.
function choose(id,value){
 document.getElementById(id).value=value
 for(const b of document.querySelectorAll('.seg[data-for='+id+'] button'))b.setAttribute('aria-pressed',b.dataset.value===String(value))
}
document.addEventListener('click',e=>{
 const b=e.target.closest?.('.seg button');if(!b)return
 const id=b.parentElement.dataset.for;if(!id)return
 choose(id,b.dataset.value);document.getElementById(id).onchange?.()
})

// Themed menu for every <select>. The real select keeps its value, label and events; only the system popup is replaced.
let menu=null,touch=null
function closeMenu(focus){
 if(!menu)return
 const {box,select}=menu;menu=null;box.remove();select.setAttribute('aria-expanded','false');if(focus)select.focus()
}
function openMenu(select){
 closeMenu()
 const box=document.createElement('div'),rows=[...select.options],edge=select.getBoundingClientRect()
 box.className='menu';box.tabIndex=-1;box.setAttribute('role','listbox')
 box.setAttribute('aria-label',select.getAttribute('aria-label')||select.labels[0]?.firstChild.textContent.trim()||'Options')
 let group=null
 const items=rows.map((o,i)=>{
  const parent=o.parentElement
  if(parent.label&&parent!==group){const g=document.createElement('div');g.className='group';g.textContent=parent.label;box.append(g)}
  group=parent
  const item=document.createElement('div')
  item.id='menu-'+i;item.textContent=o.text;item.setAttribute('role','option');item.setAttribute('aria-selected',o.selected)
  if(o.disabled)item.setAttribute('aria-disabled','true')
  box.append(item);return item
 })
 let at=-1,typed='',timer
 const mark=i=>{if(i<0||!items[i]||rows[i].disabled)return;box.querySelector('.on')?.classList.remove('on');at=i;items[i].classList.add('on');box.setAttribute('aria-activedescendant',items[i].id)}
 const move=i=>{mark(i);items[at]?.scrollIntoView({block:'nearest'})}
 const step=by=>{let i=at+by;while(rows[i]?.disabled)i+=by;if(rows[i])move(i)}
 const pick=()=>{
  const i=at,changed=i>=0&&i!==select.selectedIndex;closeMenu(true);if(!changed)return
  select.selectedIndex=i
  for(const type of ['input','change'])select.dispatchEvent(new Event(type,{bubbles:true}))
 }
 box.onmousemove=e=>{const i=items.indexOf(e.target);if(i>=0&&i!==at)mark(i)}
 box.onclick=e=>{const i=items.indexOf(e.target);if(i>=0&&!rows[i].disabled){at=i;pick()}}
 box.onblur=()=>closeMenu()
 box.onkeydown=e=>{
  const act={ArrowDown:()=>step(1),ArrowUp:()=>step(-1),Home:()=>{at=-1;step(1)},End:()=>{at=rows.length;step(-1)},Enter:pick,Escape:()=>closeMenu(true),Tab:()=>closeMenu(true)}[e.key]
  if(act){if(e.key!=='Tab')e.preventDefault();act()}
  else if(e.key===' '&&!typed){e.preventDefault();pick()}
  else if(e.key.length===1&&!e.metaKey&&!e.ctrlKey&&!e.altKey){
   e.preventDefault();typed+=e.key.toLowerCase();clearTimeout(timer);timer=setTimeout(()=>typed='',700)
   move(rows.findIndex(o=>!o.disabled&&o.text.toLowerCase().startsWith(typed)))
  }
  e.stopPropagation()
 }
 ;(select.closest('dialog')||document.body).append(box)
 const below=innerHeight-edge.bottom-12,above=edge.top-12,up=below<Math.min(box.scrollHeight,220)&&above>below
 box.style.minWidth=edge.width+'px';box.style.maxHeight=Math.min(up?above:below,420)+'px'
 box.style.left=Math.max(8,Math.min(edge.left,innerWidth-box.offsetWidth-8))+'px'
 box.style[up?'bottom':'top']=(up?innerHeight-edge.top+4:edge.bottom+4)+'px'
 menu={box,select};select.setAttribute('aria-expanded','true')
 box.focus({preventScroll:true});move(select.selectedIndex)
}
const toggle=select=>{if(menu?.select===select)closeMenu(true);else openMenu(select)}
// Tapping elsewhere does not always move focus on a phone, so close here as well.
document.addEventListener('pointerdown',e=>{if(menu&&!menu.box.contains(e.target)&&e.target!==menu.select)closeMenu()},true)
// Phones open their own picker after a tap, so take the tap itself. A finger that moved was scrolling.
document.addEventListener('touchstart',e=>{const t=e.touches[0];touch=e.touches.length===1&&e.target.closest?.('select')?{select:e.target.closest('select'),x:t.clientX,y:t.clientY}:null},{capture:true,passive:true})
document.addEventListener('touchend',e=>{
 const t=e.changedTouches[0],from=touch;touch=null
 if(!from||from.select.disabled||!e.cancelable||Math.hypot(t.clientX-from.x,t.clientY-from.y)>10)return
 e.preventDefault();toggle(from.select)
},{capture:true,passive:false})
document.addEventListener('mousedown',e=>{
 const select=e.target.closest?.('select')
 if(!select||select.disabled||e.button)return
 e.preventDefault();toggle(select)
},true)
document.addEventListener('keydown',e=>{
 if(e.target.tagName==='SELECT'&&[' ','Enter','ArrowDown','ArrowUp'].includes(e.key)){e.preventDefault();e.stopPropagation();openMenu(e.target)}
},true)
addEventListener('resize',()=>closeMenu())
document.addEventListener('scroll',e=>{if(menu&&e.target!==menu.box)closeMenu()},true)
