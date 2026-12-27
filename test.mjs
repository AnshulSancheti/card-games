import assert from 'node:assert/strict'
import worker,{Room} from './worker.mjs'
const page=await (await worker.fetch(new Request('https://test/'))).text()
const E=Function('return ('+page.split(')((').at(-1).split(')())</script>')[0]+')()')()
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
 assert.equal(E.view(g,2).last.n,5)
 for(const invalid of [-1,5,0.5,undefined,'0',null]){
  assert(!E.move(g,2,{action:'call',pick:invalid,rev:3}))
 }
 assert(E.move(g,2,{action:'call',pick,rev:3}))
 const matched=pick<3
 const loser=matched?2:1
 assert.deepEqual(g.reveal,{card:[0,1,2,48,49][pick],pick,claim:'A',loser,total:6})
 assert.deepEqual(g.hands[loser].slice(-6),[3,0,1,2,48,49])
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
