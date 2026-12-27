import assert from 'node:assert/strict'
import worker,{Room} from './worker.mjs'
const page=await (await worker.fetch(new Request('https://test/'))).text()
const makeEngine=Function('return ('+page.split(')((').at(-1).split(')())</script>')[0]+')')()
const E=makeEngine()
for(let n=2;n<=6;n++){
 for(let round=0;round<100;round++){
  const g=E.deal(Array.from({length:n},(_,i)=>String(i)))
  while(g.winner==null){
   const v=E.view(g,g.turn)
   assert(!('hands' in v))
   const m=E.bot(v)
   assert(!E.move(g,(g.turn+1)%n,m))
   assert(E.move(g,g.turn,m))
   assert(!E.move(g,g.turn,m))
   assert(g.rev<5000)
   const cards=[...g.hands.flat(),...g.pile]
   assert.equal(cards.length,new Set(cards).size)
  }
  assert.equal(g.hands[g.winner].length,0)
 }
}
let data
const room=new Room({storage:{kv:{get:()=>structuredClone(data),put:(_,v)=>data=structuredClone(v)},setAlarm:()=>{}}})
const act=async(i,action,extra={})=>(await room.fetch({json:async()=>({key:String(i),name:'P'+i,action,...extra})})).json()
await act(0,'create')
await act(1,'join')
assert((await act(1,'start')).error)
const a=await act(0,'start'), b=await act(1,'sync')
assert.equal(new Set([...a.hand,...b.hand]).size,52)
const c=a.hand[0],rev=a.rev
assert((await act(0,'play',{rev,cards:[c,c],r:'K'})).error)
assert((await act(0,'play',{rev,cards:[b.hand[0]],r:'K'})).error)
await act(0,'play',{rev,cards:[c],r:E.rank(c)==='A'?'K':'A'})
const state=await act(1,'sync')
assert.equal(state.last.cards,undefined)
assert.deepEqual((await act(1,'call',{rev:state.rev,pick:0})).counts,[26,26])
console.log('500 complete games and room checks passed')

new Function(page.split('<script>')[1].split('</script>')[0])
for(const pick of [0,1,2,3,4]){
 const g=E.deal(['Opener','Dealer','Caller'])
 g.hands=[[3,6],[0,1,2,48,49],[7,8]]
 assert(E.move(g,0,{action:'play',cards:[3],r:'A',rev:1}))
 assert(E.move(g,1,{action:'play',cards:[0,1,2,48,49],r:'A',rev:2}))
 const batch=g.last.cards.slice()
 assert.equal(E.view(g,2).last.n,5)
 for(const invalid of [-1,5,0.5,undefined,'0',null]){
  assert(!E.move(g,2,{action:'call',pick:invalid,rev:3}))
 }
 assert(E.move(g,2,{action:'call',pick,rev:3}))
 const matched=E.rank(batch[pick])==='A'
 const loser=matched?2:1
 assert.deepEqual(g.reveal,{card:batch[pick],pick,claim:'A',loser,total:6})
 assert.deepEqual(g.hands[loser].slice(-6),[3,...batch])
 assert.equal(g.winner,matched?1:undefined)
 assert.equal(g.pile.length,0)
}
const g=E.deal(['A','B','C'])
assert(E.move(g,0,{action:'play',r:'K',cards:g.hands[0].slice(0,12),rev:1}))
assert(E.move(g,1,{action:'pass',rev:2}))
assert(!E.view(g,2).last.open)
assert(!E.move(g,2,{action:'call',pick:0,rev:3}))
assert(E.move(g,2,{action:'play',cards:g.hands[2],r:'K',rev:3}))
assert(E.view(g,0).last.open)
console.log('All five picks, older pile, final play, unlimited hand and pass checks passed')


for(let n=2;n<=6;n++){
 const table=E.deal(Array.from({length:n},(_,i)=>'P'+i))
 const play=()=>assert(E.move(table,table.turn,{action:'play',r:'Q',cards:[table.hands[table.turn][0]],rev:table.rev}))
 const pass=()=>assert(E.move(table,table.turn,{action:'pass',rev:table.rev}))
 play()
 for(let k=1;k<n;k++)pass()
 assert.equal(table.turn,0)
 assert.equal(table.pile.length,1)
 assert(!table.last.open)
 play()
 assert.equal(table.pile.length,2)
 if(n>2)pass()
 play()
 const leader=table.last.by
 for(let k=1;k<n;k++){
  pass()
  assert.equal(table.pile.length,3)
  assert.equal(table.last.r,'Q')
 }
 assert.equal(table.turn,leader)
 pass()
 assert.equal(table.pile.length,0)
 assert.equal(table.last,null)
 assert.equal(table.turn,leader)
}
console.log('Full-table passing and pass resets verified for 2–6 players')

// Enumerate every possible sequence of Fisher-Yates swaps for five distinct cards.
const positions=[0,0,0,0,0], orders=new Set()
for(let k=0;k<120;k++){
 let choices=k
 const engine=makeEngine(n=>{
  const j=choices%n
  choices=Math.floor(choices/n)
  return j
 })
 const cards=Object.freeze([4,5,6,7,8])
 const table=E.deal(['A','B','C'])
 table.hands=[[20,21],[...cards,10],[30]]
 assert(engine.move(table,0,{action:'play',cards:[20],r:'2',rev:1}))
 assert(engine.move(table,1,{action:'play',cards,r:'2',rev:2}))
 const order=table.last.cards.slice()
 orders.add(order.join(','))
 positions[order.indexOf(8)]++
 assert.deepEqual(table.pile,[20,...order])
 assert.deepEqual(order.slice().sort((a,b)=>a-b),cards)
 assert(!('cards' in engine.view(table,2).last))
 const pick=k%5
 assert(engine.move(table,2,{action:'call',pick,rev:3}))
 assert.equal(table.reveal.card,order[pick])
 assert.equal(table.reveal.loser,order[pick]===8?1:2)
}
assert.equal(orders.size,120)
assert.deepEqual(positions,[24,24,24,24,24])
console.log('All 120 orders verified. Three positions:',positions)
