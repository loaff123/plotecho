import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {solve,describe,binomial} from './engine.mjs'
import {parse,serialize,threshold,defaultID,files} from './format.mjs'
import panels from './examples/portal.json' with {type:'json'}
const row=(id,a='',b='')=>({id,a:[...a],b:[...b]})
const july=panels.find(p=>p.id===defaultID).rows
const header='plot,fixed,earlier,later\n'
const mirror=readFileSync('examples/mirror.csv','utf8')
const trio=[row('p','X','AB'),row('q','Y','B'),row('r','ABC','A')]
test('paired direction and July census fixture',()=>{
  const r=solve(july)
  const x=r.curve[11]
  assert.deepEqual([x.total,x.down,x.same,x.up],['2704156','841410','977490','885256'])
  assert.equal(threshold(r,90),24)
  assert.equal(threshold(r,80),23)
  assert.equal(r.curve[21].down,'3')
  assert.equal(r.curve[22].down,'0')
  assert.equal(r.curve[22].same,'3')
  assert.equal(r.curve[23].distance,.375)
})
test('plot pairing kept intact at every size',()=>{
  const r=solve(parse(mirror).rows)
  for(const x of r.curve) assert.equal(x.total,x.same)
  assert.equal(r.curve[0].empty,'1')
  assert.equal(r.curve[0].distance,0)
  assert.equal(r.stable,1)
})
test('pooling occurs before classifying shared taxa',()=>{
  const r=solve([row('x','A','B'),row('y','B','A')])
  assert.deepEqual(r.curve.map(x=>x.distance),[1,0])
  assert.equal(r.curve[1].bins[0].shared,2)
})
test('empty surveyed plots count in ties only, mean of ratios excludes empty unions',()=>{
  const r=solve([row('x','AB','AB'),row('y','C'),row('z')])
  assert.equal(r.curve[0].distance,.5)
  assert.equal(r.curve[0].same,'2')
  const a=solve([row('z'),row('1')],['1'])
  assert.equal(a.curve[0].distance,null)
  assert.equal(a.curve.at(-1).empty,'1')
})
test('pinned and fully mandatory plots',()=>{
  const r=solve(trio,['p'])
  assert.deepEqual(r.curve.map(x=>x.total),['1','2','1'])
  for(const x of r.curve) for(const b of x.bins) assert.ok(b.sites.includes('p'))
  const all=solve(trio,['q','p','r'])
  assert.equal(all.curve.length,1)
  assert.deepEqual(all.curve[0],r.curve[2])
})
test('threshold checks every higher effort, including a later dip',()=>{
  const r={n:4,direction:'up',curve:[1,2,3,4].map((k,i)=>({k,up:['9','8','9','10'][i],total:'10'}))}
  assert.equal(threshold(r,90),3)
  assert.equal(threshold(r,80),1)
  for(const x of [0,1.5,101,'80',NaN]) assert.throws(()=>threshold(r,x))
})
test('threshold uses integers even near certainty',()=>{
  const r={n:2,direction:'same',curve:[{k:1,total:'9007199254740993',same:'9007199254740992'},{k:2,total:'1',same:'1'}]}
  assert.equal(threshold(r,100),2)
})
test('row order does not affect witnesses or report',()=>{
  assert.deepEqual(solve(july),solve(july.toReversed()))
  const a=solve(trio)
  const b=solve(trio.map(r=>({id:r.id,a:r.b,b:r.a})))
  assert.deepEqual(a.curve.map(x=>x.down),b.curve.map(x=>x.up))
})
test('reserved names, code case, zero prefixes and explicit absence',()=>{
  const t=header+'001,1,NA na,__x\n'
  assert.throws(()=>parse(t))
  const good=t.replace('__x','constructor')
  const {rows,fixed}=parse('\uFEFF'+good.trimEnd().replaceAll('\n','\r\n'))
  assert.equal(serialize(rows,fixed),good)
  assert.equal(solve(rows,fixed).taxa,3)
})
test('no missing data, formula tokens, duplicate or invalid entries',()=>{
  for(const s of ['','A,1,X,','A,2,X,Y','A,1,X,X X','A,1,=Y,X','A,1,- -,Y','A,0,A,B\nA,1,A,B','A,0,A,B,C','A,0,A;,B','A,0,A, B','A,1,N\rA,B'])
    assert.throws(()=>parse(header+s))
  assert.throws(()=>parse('X'.repeat(800001)))
  assert.throws(()=>parse(readFileSync('examples/broken.csv','utf8')))
  for(const fixed of [['absent'],['p','p'],[,'p'],null]) assert.throws(()=>solve(trio,fixed))
  for(const rows of [[],[null],new Array(2),[row('x'),row('x')],[{id:'x',a:[,'A'],b:[]}],Array(97).fill(row('y'))]) assert.throws(()=>solve(rows))
})
test('maximum-width codes and 128 taxa round trip',()=>{
  const names=Array.from({length:128},(_,i)=>String(i).padStart(30,'0'))
  const rows=Array.from({length:96},(_,i)=>({id:names[i],a:names,b:names}))
  assert.deepEqual(parse(serialize(rows,[])).rows,rows)
  const r=solve(rows)
  assert.equal(r.curve[47].bins[0].shared,128)
  assert.equal(r.curve[47].total,String(binomial(96,48)))
  assert.throws(()=>solve([...rows.slice(1),row('X','Y')]))
})
test('a plot may supply a shared taxon even when it differs locally',()=>{
  assert.deepEqual(describe(trio,['p','q','r']),{shared:['A','B'],loss:['C','X','Y'],gain:[]})
})
test('greedy frontier keeps separated matching pairs tractable',()=>{
  const rows=Array.from({length:30},(_,i)=>({id:'P'+String(i).padStart(2,'0'),
    a:i<15?['A'+i]:[],b:i<15?[]:['A'+(i-15)]}))
  assert.throws(()=>solve(rows,[],{lexical:true}),/limit/)
  assert.ok(solve(rows).work.peak<2000)
})
test('high overlap graph is refused instead of returning a partial distribution',()=>{
  const rows=Array.from({length:32},(_,i)=>row('P'+i))
  for(let i=0;i<32;i++) for(const d of [1,5,11]){
    const id='T'+i+'_'+d
    rows[i].a.push(id)
    rows[(i+d)%32].b.push(id)
  }
  assert.throws(()=>solve(rows),/state limit/)
})
test('every CSV bin traces a valid witness and count',()=>{
  const out=files(trio,solve(trio,['p']))
  assert.deepEqual(parse(out['panel.csv']),{rows:trio,fixed:['p']})
  for(const line of out['joint.csv'].trim().split('\n').slice(1)){
    const [k,c,l,g,n,ids]=line.split(','),sites=ids.split(' ')
    assert.equal(+k,sites.length)
    assert.ok(+n>0)
    const x=describe(trio,sites)
    assert.deepEqual([x.shared.length,x.loss.length,x.gain.length],[+c,+l,+g])
  }
})
test('packed site counts agree with actual subsets, including duplicates, pinned sites and ties',()=>{
  const base=[...trio,row('s','ABC','A'),row('t'),row('a','X','AB'),row('b','Y','B')]
  for(let m=0;m<128;m++){
    const selected=bits=>base.filter((r,i)=>bits&(1<<i)).map(r=>r.id)
    const fixed=selected(m)
    const r=solve(base,fixed)
    const tally=new Map()
    for(let i=1;i<128;i++){
      if((i&m)!==m) continue
      const ids=selected(i)
      const {loss,gain}=describe(base,ids)
      const dir=gain.length>loss.length?'up':gain.length<loss.length?'down':'same'
      if(dir!==r.direction) continue
      if(!tally.has(ids.length)) tally.set(ids.length,[])
      tally.get(ids.length).push(ids)
    }
    for(const x of r.curve){
      if(x.k===7||x.k===fixed.length){assert.equal(x.inclusion,undefined);continue}
      const all=tally.get(x.k)??[]
      const d=x.inclusion
      assert.equal(d.plots.length,7-fixed.length)
      for(const p of d.plots){
        const inside=all.filter(ids=>ids.includes(p.id)).length
        assert.equal(p.with,String(inside))
        assert.equal(p.without,String(all.length-inside))
      }
    }
  }
})
