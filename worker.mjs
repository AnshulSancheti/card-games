function engine(randomIndex){
 const ranks='A 2 3 4 5 6 7 8 9 10 J Q K'.split(' ')
 const rank=c=>ranks[c>>2]
 function uniform(n){
  const limit=2**32-(2**32%n)
  const word=new Uint32Array(1)
  do{crypto.getRandomValues(word)}while(word[0]>=limit)
  return word[0]%n
 }
 function shuffled(input){
  const d=[...input]
  for(let i=d.length-1;i>0;i--){
   const j=(randomIndex||uniform)(i+1)
   ;[d[i],d[j]]=[d[j],d[i]]
  }
  return d
 }
 function deal(names){
  const d=shuffled(Array.from({length:52},(_,i)=>i))
  return {names,hands:names.map((_,i)=>d.filter((_,j)=>j%names.length===i)),turn:0,pile:[],last:null,msg:names[0]+(names[0]==='You'?' lead.':' leads.')+' Choose a rank.',rev:1}
 }
 function view(g,i){
  const {names,hands,turn,pile,last,msg,rev,winner,reveal}=g
  return {names,hand:[...hands[i]].sort((a,b)=>a-b),counts:hands.map(h=>h.length),turn,size:pile.length,last:last&&{by:last.by,n:last.cards.length,r:last.r,open:!!last.open},msg,rev,winner,reveal,me:i}
 }
 function move(g,i,{action,cards,r,rev,pick}){
  const {turn,hands,last,names,pile}=g
  if(i!==turn||g.winner!=null||rev!==g.rev)return false
  const h=hands[i],final=last&&!hands[last.by].length
  const next=(i+1)%hands.length
  let reveal=null
  if(action==='call'&&last?.open){
   if(!Number.isInteger(pick)||pick<0||pick>=last.cards.length)return false
   const card=last.cards[pick]
   const lie=rank(card)!==last.r
   const loser=lie?last.by:i
   reveal={card,pick,loser,claim:last.r,total:pile.length}
   hands[loser].push(...pile)
   g.turn=lie?i:last.by
   g.msg=names[i]+' picked card '+(pick+1)+'. '+(lie?'Bluff caught! ':'Rank matched! ')+names[loser]+' picked up '+pile.length+'.'
   g.last=null;g.pile=[]
   if(final&&!lie)g.winner=last.by
  }else if(action==='pass'&&last){
   last.open=false
   g.turn=next
   g.msg=names[i]+' passed.'
   // Turns run clockwise. The last contributor passes last in a full orbit.
   if(final){
    g.winner=last.by
    g.msg=names[i]+' accepted the final claim.'
   }else if(i===last.by){
    g.turn=last.by
    g.msg='Everyone passed. Pile cleared. '+names[i]+(names[i]==='You'?' lead.':' leads.')
    g.pile=[];g.last=null
   }else{
    const passes=(i-last.by+hands.length)%hands.length
    g.msg+=' ('+passes+'/'+hands.length+' passes)'
   }
  }else if(action==='play'&&!final&&ranks.includes(r)&&(!last||last.r===r)&&Array.isArray(cards)&&cards.length>=1&&new Set(cards).size===cards.length&&cards.every(c=>h.includes(c))){
   const batch=shuffled(cards)
   g.last={by:i,cards:batch,r,open:true}
   g.pile.push(...batch)
   g.hands[i]=h.filter(c=>!cards.includes(c))
   g.turn=next
   g.msg=names[i]+' claimed '+cards.length+' × '+r+'.'
  }else return false
  g.reveal=reveal;g.rev++
  return true
 }
 function bot({hand,last,counts,rev}){
  const rnd=Math.random
  const r=last?.r||rank(hand[Math.floor(rnd()*hand.length)])
  const matches=hand.filter(c=>rank(c)===r)
  if(last?.open&&(matches.length+last.n>4||rnd()<(counts[last.by]===0?.78:.08+last.n*.07)))return {action:'call',rev,pick:Math.floor(rnd()*last.n)}
  if(last&&(counts[last.by]===0||(!matches.length&&rnd()<.59)))return {action:'pass',rev}
  return {action:'play',r,cards:matches.length&&rnd()>.12?matches:hand.slice(0,rnd()<.75?1:2),rev}
 }
 return {ranks,rank,deal,move,view,bot}
}
const game=engine()
const json=x=>Response.json(x,{headers:{'Cache-Control':'no-store'}})
export class Room{
 constructor(ctx){this.db=ctx.storage}
 async alarm(){await this.db.deleteAll()}
 async fetch(req){
  const m=await req.json()
  const db=this.db
  let room=db.kv.get('room')
  const fail=error=>json({error})
  if(!room){
   if(m.action!=='create')return fail('Room missing or expired.')
   room={players:[]}
  }else if(m.action==='create')return fail('Code in use. Try again.')
  const p=room.players
  let i=p.findIndex(x=>x.key===m.key)
  if(i<0){
   if(!['create','join'].includes(m.action)||room.g||p.length>=6)return fail('Room closed or full.')
   const name=String(m.name||'').trim()
   if(!/^[\p{L}\p{N} _-]{1,16}$/u.test(name)||p.some(x=>x.name.toLowerCase()===name.toLowerCase()))return fail('Choose a unique name using letters or numbers.')
   i=p.push({key:m.key,name})-1
  }
  const names=p.map(x=>x.name)
  if(m.action==='start'){
   if(i||p.length<2||(room.g&&room.g.winner==null))return fail('Waiting for the host or another player.')
   room.g=game.deal(names)
   room.g.rev=Date.now()
  }else if(m.action==='leave'){
   
   p.splice(i,1)
   if(!p.length){await db.deleteAll();return json({})}
   room.g=null
   db.kv.put('room',room)
   return json({})
  }else if(!['create','join','sync'].includes(m.action)){
   if(!room.g||!game.move(room.g,i,m))return fail('Turn changed. Try again.')
  }
  if(m.action!=='sync'){
   db.kv.put('room',room)
   await db.setAlarm(Date.now()+7200000)
  }
  return json(room.g?game.view(room.g,i):{names,me:i})
 }
}
export default {
 async fetch(req,env){
  const u=new URL(req.url)
  if(req.method==='POST'&&/^\/room\/[A-Z2-9]{6}$/.test(u.pathname)){
   if(req.headers.get('Origin')!==u.origin||req.headers.get('Content-Type')!=='application/json'||Number(req.headers.get('Content-Length')||9999)>2048)return new Response(null,{status:403})
   const m=await req.clone().json().catch(()=>null)
   if(!m||typeof m.key!=='string'||!/^[-a-f0-9]{36}$/.test(m.key))return json({error:'Invalid session'})
   return env.ROOMS.getByName(u.pathname).fetch(req)
  }
  if(u.pathname!=='/')return new Response(null,{status:404})
  return new Response(html+'<script>('+client.toString()+')(('+engine.toString()+')())</script>',{headers:{'Content-Type':'text/html;charset=utf-8','Content-Security-Policy':"default-src 'self'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data:; frame-ancestors 'none'"}})
 }
}
const html=`<!doctype html><html lang=en><meta charset=utf-8><meta name=viewport content="width=device-width, initial-scale=1"><title>Bluff! • Card Club</title>
<style>
*{box-sizing:border-box}body{margin:0;color:#fff5df;background:radial-gradient(ellipse at 50% 42%,#543493 0,#27164e 50%,#110c26 100%);font:16px system-ui,sans-serif;text-align:center;min-height:100dvh}
body:before{content:"";position:fixed;inset:0;pointer-events:none;background:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='150' height='150'%3E%3Cfilter id='f'%3E%3CfeTurbulence baseFrequency='.77' numOctaves='3'/%3E%3C/filter%3E%3Cpath filter='url(%23f)' opacity='.09' d='M0 0h150v150H0z'/%3E%3C/svg%3E")}
header,footer,.row{display:flex;align-items:center;justify-content:space-between;gap:10px}header,footer{padding:0 5vw;height:76px}header b{font-weight:900;letter-spacing:2px;font-size:14px}header b span{color:#ffca55;font-size:28px;vertical-align:middle}footer{height:48px;color:#c1afd9;font-size:12px;letter-spacing:1px}
main{min-height:calc(100dvh - 124px);display:grid;place-items:center;padding:10px 14px}section{width:min(100%,410px);position:relative}button,input,select{font:inherit;color:inherit;border:1px solid #ffffff40;background:#ffffff0e;border-radius:14px;padding:13px 17px;cursor:pointer;font-weight:700}button{transition:.16s}button:hover:enabled{transform:translateY(-3px);filter:brightness(1.12)}button:disabled{opacity:.44;cursor:default}button:active:enabled{transform:translateY(2px)}.small{padding:9px 14px;border-radius:30px;font-size:14px}input,select{background:#211738;min-width:0}input,.big{display:block;width:100%;margin:14px 0}.big{padding:16px;font-size:18px;background:#6740bd;box-shadow:0 4px #311864,inset 0 1px #ffffff44}.gold{background:linear-gradient(#ffda70,#ffba3d);color:#291434;border-color:#ffdf85;box-shadow:0 4px #b56824,inset 0 1px #fff6ba}.big svg{vertical-align:middle;width:24px;margin-right:10px}
h1,h2{font:italic 900 54px/.95 Georgia,serif;margin:12px auto;letter-spacing:-2px}h1{font-size:clamp(96px,min(22vw,16vh),155px);letter-spacing:-.075em;transform:rotate(-6deg);text-shadow:0 5px #bd8bea,0 11px #211139,0 15px 26px #18052e;margin:-.48em 0 0;padding-right:.1em}p{line-height:1.5;color:#e3d8f6}#home{width:min(350px,93vw)}#home p{margin:22px 0 28px;font-weight:500}
.art{width:min(100%,39vh);margin:auto;display:block;overflow:visible;filter:drop-shadow(0 10px 10px #14083066)}.link{border:none;background:none;color:#e2d2ff;font-size:15px}.eyebrow{font-size:12px;text-transform:uppercase;letter-spacing:2px;font-weight:800;color:#ffd578}.panel,dialog{background:#271a47;border:1px solid #ffffff30;padding:24px;border-radius:25px;color:inherit;box-shadow:0 18px 60px #0004}dialog{width:min(94%,420px);text-align:left}dialog::backdrop{background:#0a031bbd}h2{font-size:42px}#error{position:fixed;bottom:20px;left:50%;translate:-50%;background:#8e244d;padding:12px;border-radius:10px;z-index:4}#error:empty{display:none}
.table{width:min(100%,940px)}.players,.hand,.actions{display:flex;justify-content:center;gap:10px;flex-wrap:wrap}.player{padding:10px 15px;border-radius:14px;background:#1e1039;border:1px solid #ffffff25;font-size:14px;overflow-wrap:anywhere}.player strong{color:#cfbde7;margin-left:9px}.active{outline:2px solid #ffc759;color:#ffda70}
.felt{border-radius:150px;border:5px double #ba98ff6b;background:radial-gradient(#5d389c,#311c5b);box-shadow:inset 0 0 55px #14092988,0 8px 0 #150929;margin:20px auto;padding:22px 12px;max-width:740px}.back{width:63px;height:88px;margin:15px auto;display:grid;place-items:center;font-size:34px;border:3px solid #ffefd8;border-radius:8px;background:repeating-linear-gradient(45deg,#643bc1 0 4px,#764cd1 4px 6px);box-shadow:-4px 3px #a998cf,-7px 6px #776295;transform:rotate(9deg)}.empty{opacity:.55;background:none;border-style:dashed;box-shadow:none;transform:none}.hand{gap:6px;margin:22px auto 18px}.card{background:#fff6e6;color:#221834;width:60px;height:87px;border-radius:8px;box-shadow:0 4px #baa8ca;padding:5px;font:bold 23px Georgia;display:flex;flex-direction:column;align-items:start}.card span{font-size:34px;align-self:center}.red{color:#d03350}.card.selected,.card.selected:hover:enabled{transform:translateY(-11px);outline:3px solid #ffca55;background:#fff1ac}.card:disabled{opacity:1}.actions>*{padding:12px}.actions{gap:7px}.danger{background:#ae3464}
@media(max-width:600px){header{height:60px}footer{height:36px}main{min-height:calc(100dvh - 96px)}.card{width:clamp(36px,11.5vw,56px);height:65px;font-size:19px}.card span{font-size:24px}.hand{gap:5px;row-gap:15px}.felt{border-radius:60px;padding:15px 10px;margin:16px 0;font-size:14px}.player{padding:8px;font-size:13px}.actions>*{padding:11px 9px;font-size:14px}.back{height:66px;width:48px}.players{gap:7px}}

#pick{width:min(94vw,580px);text-align:center;padding:20px}
#options{display:flex;gap:12px;justify-content:center;flex-wrap:wrap;max-height:48dvh;overflow:auto;padding:10px 2px}
#options .back{margin:0;transform:none;padding:0;font-size:23px;box-shadow:0 3px #ac94d9}
#options .back:hover,#options .back:focus-visible{outline:3px solid #ffcc58;transform:translateY(-4px)}
.felt .card{margin:14px auto;align-items:center;justify-content:center}
.felt .card span{font-size:30px}
.flying{position:fixed;z-index:8;margin:0;pointer-events:none}
@media(prefers-reduced-motion:reduce){*{transition:none!important}}
</style>
<header><b><span>♠</span> CARD CLUB</b><button class=small id=help>ⓘ &nbsp; How to play</button></header>
<main></main><footer><span>♠ &nbsp; ♥ &nbsp; ♣ &nbsp; ♦</span><span id=status>BLUFF &nbsp; / &nbsp; 01</span></footer><div role=alert id=error></div>
<dialog><h2>How to play</h2><p>Be first to empty your hand. A standard deck is split between all players.</p><p><b>Lead.</b> Pick a rank and play any number of cards face down. Each play is shuffled automatically. You can lie about the rank.</p><p><b>Follow.</b> Claim the same rank, pass, or challenge cards played on the immediately preceding turn. A pass closes that challenge. Everyone must pass in a row, including the last person who played cards. Playing more cards resets the count. After everyone passes, discard the pile and let the last person who played cards lead again.</p><p><b>Call bluff.</b> Choose one face-down card. If it matches the claim, you take the entire pile. Otherwise the player who made the claim takes it. The other cards stay hidden. The winner of the challenge leads.</p><p>On a final claim, the next player must accept or challenge before the game ends.</p><form method=dialog><button class="big gold">Got it</button></form></dialog>
<dialog id=pick><div class=eyebrow>Call bluff</div><h2>Pick one card</h2><p></p><div id=options></div><form method=dialog><button class=link>Cancel</button></form></dialog>
<template id=landing><section id=home>
<svg class=art viewBox="0 0 360 242" aria-hidden=true>
<defs><g id=paper><rect width="132" height="187" rx="13" fill="#d7bbda" y="5"/><rect width="132" height="187" rx="13" fill="#fff3d9" stroke="#251433" stroke-width="3"/></g>
<path id=star d="M0 -20Q2 -2 15 0Q2 2 0 20Q-2 2 -15 0Q-2 -2 0 -20" fill="#ffcf58"/></defs>
<g font-family="Georgia,serif" font-weight="bold" font-size="30">
<g transform="translate(20 89) rotate(-25)" fill="#de3852"><use href="#paper"/><text x="10" y="33">Q</text><text x="11" y="61">♥</text><text x="24" y="126" font-size="85">♥</text></g>
<g transform="translate(220 33) rotate(25)" fill="#241436"><use href="#paper"/><text x="99" y="33">K</text><text x="97" y="61">♣</text><text x="25" y="126" font-size="85">♣</text></g>
<g transform="translate(109 10) rotate(-3 66 95)" fill="#251536"><use href="#paper"/><text x="10" y="32">A</text><text x="12" y="57">♠</text>
<path d="M67 29C50 58 11 77 19 106Q27 133 58 119L47 141H87L76 119Q108 132 114 106C123 76 83 58 67 29"/>
<path fill="#ffc742" d="M34 84Q52 84 62 99Q39 106 34 84M100 84Q82 84 72 99Q95 106 100 84"/>
<path d="M46 88l6 5 -2 9 -5 -6M88 88l-6 5 2 9 5 -6"/>
<path d="M59 110Q67 118 77 107" fill="none" stroke="#fff3d9" stroke-width="3" stroke-linecap="round"/>
</g></g>
<use href="#star" x="41" y="31"/><use href="#star" x="324" y="43"/><use href="#star" x="17" y="170"/><use href="#star" x="343" y="176"/>
<path d="M139 -2l-10 -18m33 12 -2 -19m132 211 14 3" stroke="#ffce5c" stroke-width="6" stroke-linecap="round"/></svg>
<h1>Bluff!</h1><p>Play your cards. Sell the lie.</p>
<button class="big gold" data-do="solo"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M6 3L21 12 6 21Z"/></svg>Play solo</button>
<button class=big data-do="friends"><svg viewBox="0 0 24 24" fill="currentColor"><circle cx="8" cy="7" r="4"/><circle cx="17" cy="8" r="3"/><path d="M1 20v-3a7 6 0 0 1 14 0v3M17 20v-3q0-3-2-5 8-1 8 8"/></svg>Play with friends</button>
<button class=link data-do="joinForm">Join with a code &nbsp; →</button></section></template>`
function client(E){
 const $=s=>document.querySelector(s), main=$('main')
 $('#help').onclick=()=>$('dialog').showModal()
 const key=localStorage.bluffKey ||=crypto.randomUUID()
 const picker=$('#pick')
 let code='',solo,v,chosen=[],busy=false,timer,toast,claim='A'
 const button=(id,label,cls='',off=false)=>`<button data-do="${id}" class="${cls}" ${off?'disabled':''}>${label}</button>`
 function error(msg){
  clearTimeout(toast);$('#error').textContent=msg
  toast=setTimeout(()=>$('#error').textContent='',3600)
 }
 function home(){
  picker.close();clearTimeout(timer);code='';v=solo=null;chosen=[]
  history.replaceState(null,'','/')
  $('#status').textContent='BLUFF  /  01'
  main.innerHTML=$('#landing').innerHTML
 }
 function form(join,invite=''){
  main.innerHTML=`<section class=panel><div class=eyebrow>Private table • 2–6 players</div><h2>${join?'Join a room':'Play with friends'}</h2>
  <input id=name maxlength=16 placeholder="Your name" aria-label="Your name" autocomplete=nickname>
  ${join?'<input id=code maxlength=6 placeholder="Room code" aria-label="Room code" style="text-transform:uppercase">':''}
  ${button(join?'join':'create',join?'Join room':'Create room','big gold')}
  ${join?'':button('joinForm','Join with a code','big')}${button('home','← Back','link')}</section>`
  $('#name').value=localStorage.bluffName||''
  if(join)$('#code').value=invite
 }
 async function send(action,data={}){
  if(busy)return
  busy=true
  try{
   const res=await fetch('/room/'+code,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({key,action,...data}),signal:AbortSignal.timeout(7500)})
   const state=await res.json()
   if(state.error){
    error(state.error)
    if(action==='sync'){home();return}
    return
   }
   if(action==='leave'){home();return}
   history.replaceState(null,'','/?room='+code)
   localStorage['joined'+code]='1'
   if(JSON.stringify(v)!==JSON.stringify(state)){
    update(state)
   }
   $('#status').textContent='ROOM  /  '+code
  }catch{
   if(v)$('#status').textContent='Reconnecting…'
   else error('Connection failed. Please try again.')
  }finally{busy=false}
 }
 function tick(){
  if(code&&v&&!busy&&!document.hidden)send('sync')
 }
 setInterval(tick,2200)
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)tick()})
 function step(m){
  if(!E.move(solo,solo.turn,m))return
  update(E.view(solo,0))
  if(v.turn&&v.winner==null)timer=setTimeout(()=>step(E.bot(E.view(solo,solo.turn))),v.reveal?2500:1250)
 }
 function face(c){return E.rank(c)+'♣♦♥♠'[c%4]}
 const reduced=matchMedia('(prefers-reduced-motion: reduce)')
 function fly(from,to,delay=0,duration=430){
  if(!from||!to||reduced.matches)return
  const card=document.createElement('div')
  card.className='back flying'
  card.textContent='♠'
  document.body.append(card)
  card.style.left=from.left+(from.width-card.offsetWidth)/2+'px'
  card.style.top=from.top+(from.height-card.offsetHeight)/2+'px'
  const x=to.left+to.width/2-from.left-from.width/2
  const y=to.top+to.height/2-from.top-from.height/2
  const anim=card.animate([
   {transform:'scale(.55) rotate(-18deg)',opacity:0},
   {transform:'translate('+x*.45+'px,'+(y*.45-32)+'px) rotate(-5deg)',opacity:1,offset:.45},
   {transform:'translate('+x+'px,'+y+'px) scale(.78) rotate(10deg)',opacity:.2}
  ],{duration,delay,fill:'both',easing:'ease-in-out'})
  anim.onfinish=()=>card.remove()
 }
 function update(state){
  const prev=v
  const oldPile=$('.felt .back')?.getBoundingClientRect()
  const selected=[...main.querySelectorAll('.selected')].map(el=>el.getBoundingClientRect())
  picker.close()
  v=state;chosen=[];claim=v.last?.r||'A';draw()
  if(!v.hand||reduced.matches)return
  const players=main.querySelectorAll('.player')
  const pile=$('.felt .back')
  const result=$('.result')
  if(!prev?.hand||prev.winner!=null){
   main.querySelectorAll('.hand .card').forEach((el,i)=>el.animate([
    {transform:'translateY(-90px) rotate(-12deg)',opacity:0},{transform:'none',opacity:1}
   ],{duration:340,delay:i*19,fill:'backwards',easing:'ease-out'}))
  }else if(result){
   const origin=result.getBoundingClientRect()
   const dest=players[v.reveal.loser].getBoundingClientRect()
   result.animate([{transform:'perspective(450px) rotateY(-90deg) scale(.8)'},{transform:'perspective(450px) rotateY(12deg) scale(1.18)'},{transform:'none'}],{duration:580,easing:'ease-out'})
   for(let i=0;i<Math.min(5,v.reveal.total);i++)fly(origin,dest,850+i*65)
   players[v.reveal.loser].animate([{background:'#ab326a',transform:'scale(1.12)'},{background:'#1e1039',transform:'none'}],{duration:560,delay:1260})
  }else if(v.last?.open&&pile){
   const from=players[v.last.by].getBoundingClientRect()
   const dest=pile.getBoundingClientRect()
   for(let i=0;i<Math.min(8,v.last.n);i++)fly(v.last.by===v.me?selected[i]||from:from,dest,i*45)
   pile.animate([{transform:'rotate(0deg) scale(.8)'},{transform:'rotate(14deg) scale(1.12)'},{transform:'rotate(9deg)'}],{duration:360,delay:330})
  }else if(oldPile&&!v.size&&prev.size){
   fly(oldPile,{...oldPile.toJSON(),left:innerWidth+80})
  }
 }
 function draw(){
  const {me,names,hand,counts,turn,last,size,winner,msg,reveal}=v
  const exit=button('exit',solo?'End game':'Leave room','link')
  if(!hand){
   main.innerHTML=`<section class=panel><div class=eyebrow>Room code</div><h2 style="letter-spacing:4px">${code}</h2>
    ${button('copy','Copy invite link','small')}<p>Players • ${names.length}/6</p>
    ${names.map((n,i)=>`<p class="player row">${n} ${me===i?'(you)':''}<strong>${i?'Ready':'Host'}</strong></p>`).join('')}
    ${me?'<p>Waiting for the host…</p>':button('start',names.length<2?'Waiting for players…':'Deal cards','big gold',names.length<2)}${exit}</section>`
   return
  }
  const mine=turn===me&&winner==null,final=last&&!counts[last.by]
  const players=names.map((n,i)=>`<div class="player ${turn===i?'active':''}">${i===me?'You':n}<strong>▤ ${counts[i]}</strong></div>`).join('')
  const controls=`${last?'':'<select aria-label="Claim rank" id=rank>'+E.ranks.map(r=>'<option '+(r===claim?'selected':'')+'>'+r+'</option>').join('')+'</select>'}
   ${final?'':button('play',chosen.length?'Play '+chosen.length+' × '+claim:'Play cards','gold',!chosen.length)}
   ${last?button('pass',final?'Accept win':'Pass')+(last.open?button('call','Call bluff','danger'):''):''}`
  main.innerHTML=`<section class=table><div class=players>${players}</div>
   <div class=felt><div class=eyebrow>${reveal&&!Array.isArray(reveal)?'Claimed '+reveal.claim+' · revealed '+face(reveal.card):last&&!last.open?'Current rank · '+last.r:last?(last.by===me?'You claim ':names[last.by]+' claims ')+last.n+' × '+last.r:'New pile'}</div>
   ${reveal&&!Array.isArray(reveal)?'<div class="card result '+([1,2].includes(reveal.card%4)?'red':'')+'">'+E.rank(reveal.card)+'<span>'+face(reveal.card).slice(-1)+'</span></div>':'<div class="back '+(size?'':'empty')+'">'+(size?'♠':'+')+'</div>'+size+(size===1?' card':' cards')+' in pile'}
   <div role=status><p>${msg}</p></div>
   <b>${winner!=null?(winner===me?'You win!':names[winner]+' wins!'):mine?(final?'Last cards! Challenge or accept?':'Your turn'):names[turn]+'’s turn…'}</b></div>
   ${winner!=null?(solo||!me?button(solo?'solo':'start','Play again','gold'):'Waiting for host to deal again'): `
   <div class=eyebrow>Your hand · ${hand.length} cards</div>
   <div class=hand>${hand.map(c=>button('c'+c,E.rank(c)+'<span>'+face(c).slice(-1)+'</span>','card '+([1,2].includes(c%4)?'red ':'')+(chosen.includes(c)?'selected':''),!mine||final)).join('')}</div>
   <div class=actions>${mine?controls:'Waiting for the next play…'}</div>`}
   <div>${exit}</div></section>`
  if($('#rank'))$('#rank').onchange=e=>{claim=e.target.value;draw()}
 }
 $('#options').onclick=e=>{
  const id=e.target.closest('button')?.dataset.do
  if(!id)return
  if(busy)return error('Syncing. Try again.')
  const m={action:'call',pick:Number(id.slice(4)),rev:v.rev}
  picker.close()
  if(solo)step(m);else send('call',m)
 }
 main.onclick=async e=>{
  const a=e.target.closest('button')?.dataset.do
  if(!a)return
  if(a==='call'){
   const {last}=v
   if(!last?.open||busy)return error('Syncing. Try again.')
   $('#pick p').textContent=v.names[last.by]+' claimed '+last.n+' × '+last.r+'. Cards are shuffled. Match the rank and you take all '+v.size+'.'
   $('#options').innerHTML=Array.from({length:last.n},(_,i)=>button('pick'+i,i+1,'back')).join('')
   picker.showModal()
   $('#options').scrollTop=0
   return
  }
  if(a==='home')home()
  else if(a==='friends'||a==='joinForm')form(a==='joinForm')
  else if(a==='solo'){
   solo=E.deal(['You','Nova','Milo','Ivy']);update(E.view(solo,0))
   $('#status').textContent='SOLO  /  3 BOTS'
  }else if(a==='create'||a==='join'){
   if(busy)return
   const name=$('#name').value.trim()
   if(!name)return error('Enter your name.')
   code=a==='create'?Array.from(crypto.getRandomValues(new Uint8Array(6)),n=>'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[n%32]).join(''):$('#code').value.trim().toUpperCase()
   if(!/^[A-Z2-9]{6}$/.test(code))return error('Use a six-character room code.')
   localStorage.bluffName=name
   await send(a,{name})
  }else if(a==='copy'){
   try{await navigator.clipboard.writeText(location.href);e.target.textContent='Link copied!'}catch{prompt('Invite link',location.href)}
  }else if(a==='exit'){
   if(!solo&&busy)return error('Syncing. Try again in a moment.')
   if(v.hand&&v.winner==null&&!confirm(solo?'End this game?':'Leaving ends this game for everyone. Continue?'))return
   if(solo)home();else await send('leave')
  }else if(/^c\d+$/.test(a)){
   const c=Number(a.slice(1))
   if(chosen.includes(c))chosen=chosen.filter(x=>x!==c)
   else chosen.push(c)
   draw()
   if(chosen.includes(c)&&!reduced.matches)main.querySelector('[data-do="c'+c+'"]').animate([{transform:'translateY(0)'},{transform:'translateY(-14px)'},{transform:'translateY(-11px)'}],{duration:175})
  }else{
   const m={action:a,cards:chosen,r:claim,rev:v.rev}
   if(solo)step(m);else await send(a,m)
  }
 }
 const invite=new URLSearchParams(location.search).get('room')
 if(/^[A-Z2-9]{6}$/.test(invite)){
  form(true,invite)
  if(localStorage['joined'+invite]){code=invite;send('join',{name:localStorage.bluffName})}
 }else home()
}
