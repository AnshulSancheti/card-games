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
assert.deepEqual((await act(1,'call',{rev:state.rev})).counts,[26,26])
console.log('500 complete games and room checks passed')
