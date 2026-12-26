import {strict as assert} from 'node:assert'
import {solve,describe} from './engine.mjs'
import {threshold,parse} from './format.mjs'
import {readFileSync} from 'node:fs'
import panels from './examples/portal.json' with {type:'json'}

// Independent exhaustive traversal. All Portal panels fit in two 16-bit sets.
const pc=new Uint8Array(65536)
for(let i=1;i<pc.length;i++) pc[i]=pc[i>>1]+(i&1)
const offset=(k,c,l,g)=>((k*17+c)*17+l)*17+g
function brute(rows){
  const taxa=[...new Set(rows.flatMap(r=>r.a.concat(r.b)))]
  assert.ok(taxa.length<=16&&rows.length===24)
  const mask=xs=>xs.reduce((s,x)=>s|(1<<taxa.indexOf(x)),0)
  const a=rows.map(r=>mask(r.a)),b=rows.map(r=>mask(r.b))
  const hist=new Uint32Array(25*17**3)
  function walk(i,k,x,y){
    if(i===rows.length){
      hist[offset(k,pc[x&y],pc[x&~y],pc[y&~x])]++
      return
    }
    walk(i+1,k,x,y)
    walk(i+1,k+1,x|a[i],y|b[i])
  }
  walk(0,0,0,0)
  return hist
}
function verify(r,rows,hist){
  hist[0]-- // drop the empty panel
  for(const level of r.curve){
    let distance=0,denom=0
    const signs=[0,0,0]
    for(const x of level.bins){
      const {shared:c,loss:l,gain:g}=x
      const idx=offset(level.k,c,l,g),count=hist[idx]
      assert.equal(String(count),x.count)
      hist[idx]=0
      signs[Math.sign(g-l)+1]+=count
      const w=describe(rows,x.sites)
      assert.equal(x.sites.length,level.k)
      assert.equal(new Set(x.sites).size,level.k)
      assert.deepEqual([w.shared.length,w.loss.length,w.gain.length],[c,l,g])
      if(c+l+g){distance+=count*((l+g)/(c+l+g));denom+=count}
    }
    assert.deepEqual(signs.map(String),[level.down,level.same,level.up])
    assert.equal(level.empty,String(+level.total-denom))
    if(denom) assert.ok(Math.abs(distance/denom-level.distance)<1e-11)
    else assert.equal(level.distance,null)
  }
  assert.ok(hist.every(x=>x===0))
}

// Random permutations of plots. Every prefix is a paired sample at that effort.
function permutations(rows,draws,seed){
  const freq=rows.map(()=>[0,0,0]),ids=rows.map((_,i)=>i)
  let x=seed
  function random(n){
    do{x^=x<<13;x^=x>>>17;x^=x<<5}while((x>>>0)>Math.floor(4294967295/n)*n)
    return (x>>>0)%n
  }
  for(let j=0;j<draws;j++){
    const a=new Set(),b=new Set()
    for(let i=0;i<ids.length;i++){
      const pick=i+random(ids.length-i)
      ;[ids[i],ids[pick]]=[ids[pick],ids[i]]
      const row=rows[ids[i]]
      for(const s of row.a) a.add(s)
      for(const s of row.b) b.add(s)
      freq[i][Math.sign(b.size-a.size)+1]++
    }
  }
  return freq
}
const timed=fn=>{
  const start=performance.now(),data=fn(),ms=+(performance.now()-start).toFixed(3)
  return {ms,data}
}
function compare(){
  const trials=[],results=[],draws=4096,seed=551032
  let bins=0
  for(const [i,p] of panels.entries()){
    const methods=[()=>solve(p.rows),()=>brute(p.rows),()=>permutations(p.rows,draws,seed+i)]
    const runs=[]
    for(let j=0;j<3;j++){
      const idx=(j+i)%3
      runs[idx]=timed(methods[idx])
      assert.ok(runs[idx].ms<5000,p.id+' exceeded 5 seconds')
    }
    const [r,hist,estimate]=runs.map(x=>x.data)
    trials.push({panel:p.id,ms:runs.map(x=>x.ms)})
    verify(r,p.rows,hist)
    const lexical=solve(p.rows,[],{lexical:true})
    verify(lexical,p.rows,brute(p.rows))
    bins+=r.curve.reduce((sum,x)=>sum+x.bins.length,0)
    const errors=[]
    for(const [j,x] of r.curve.entries()){
      for(const [idx,kind] of ['down','same','up'].entries()){
        const actual=Number(x[kind])/Number(x.total),estimated=estimate[j][idx]/draws
        errors.push({k:x.k,kind,actual,estimated,error:Math.abs(actual-estimated)})
      }
    }
    const missed=errors.filter(x=>x.actual>0&&!x.estimated)
    results.push({id:p.id,direction:r.direction,stable:r.stable,k90:threshold(r,90),
      peak:r.work.peak,lexicalPeak:lexical.work.peak,mae:errors.reduce((s,e)=>s+e.error,0)/errors.length,
      worst:errors.sort((a,b)=>b.error-a.error)[0],missed})
  }
  return {deterministic:{seed,draws,panels:panels.length,subsets:panels.length*(2**24-1),bins,
    mae:results.reduce((s,r)=>s+r.mae,0)/results.length,missed:results.flatMap(r=>r.missed).length,results},
    timings:{node:process.version,platform:process.platform,order:['exact','brute','permutation'],trials}}
}
function unpaired(){
  const {rows}=parse(readFileSync('examples/mirror.csv','utf8'))
  const count=[0,0,0]
  for(const a of rows) for(const b of rows) count[Math.sign(b.b.length-a.a.length)+1]++
  const p=solve(rows).curve[0]
  assert.deepEqual(count,[5,6,5])
  return {k:1,paired:[p.down,p.same,p.up].map(Number),independent:count}
}
function stress(){
  const rows=Array.from({length:96},(_,i)=>{
    const t=i%8
    return {id:'P'+i,a:['Common','A'+t],b:['Common','B'+t]}
  })
  const {ms,data:r}=timed(()=>solve(rows))
  const peakKiB=process.resourceUsage().maxRSS
  const mid=r.curve[47]
  assert.equal(mid.total,'6435067013866298908421603100')
  assert.equal(mid.total,mid.same)
  assert.equal(mid.bins.find(x=>x.loss===4).count,'70')
  assert.ok(ms<5000&&peakKiB<262144)
  return {node:process.version,platform:process.platform,ms,peakKiB,plots:r.n,taxa:r.taxa,work:r.work,
    middle:mid.total}
}
if(process.argv[2]==='--stress') console.log(JSON.stringify(stress(),null,2))
else {
  const {deterministic,timings}=compare()
  console.error(JSON.stringify(timings,null,2))
  console.log(JSON.stringify({...deterministic,mirror:unpaired()},null,2))
}
