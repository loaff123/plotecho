// State counts and subset witnesses never pass through floating point.
const validID = x => typeof x === 'string' && /^[A-Za-z0-9][A-Za-z0-9_.-]{0,29}$/.test(x)
const distinct = a => Array.isArray(a) && a.length<=128 && Array.from(a).every(validID)
  && new Set(a).size===a.length

export function validate(rows,fixed=[]) {
  if(!Array.isArray(rows)||!rows.length||rows.length>96) throw Error('Expected 1–96 paired plots / 需 1–96 个配对样地')
  const plots=new Set(),taxa=new Set()
  for(const r of rows) {
    if(!r||!validID(r.id)||plots.has(r.id)||!distinct(r.a)||!distinct(r.b))
      throw Error('Invalid or duplicate plot or taxon / 样地或分类单元编码有误或重复')
    plots.add(r.id)
    for(const x of [...r.a,...r.b]) taxa.add(x)
  }
  if(taxa.size>128) throw Error('Maximum 128 taxa / 最多 128 种')
  if(!distinct(fixed)||fixed.some(x=>!plots.has(x))) throw Error('Invalid fixed plots / 必选样地有误')
  return [...taxa].sort()
}
export function describe(rows,sites) {
  const selected=new Set(sites),a=new Set(),b=new Set()
  for(const r of rows) if(selected.has(r.id)){
    for(const x of r.a) a.add(x)
    for(const x of r.b) b.add(x)
  }
  return {shared:[...a].filter(x=>b.has(x)).sort(),loss:[...a].filter(x=>!b.has(x)).sort(),
    gain:[...b].filter(x=>!a.has(x)).sort()}
}

const bit=i=>1n<<BigInt(i)
function pop(x){
  let n=0
  while(x){x&=x-1n;n++}
  return n
}
const choose=[[1n]]
for(let i=1;i<=96;i++) {
  const a=choose[i-1]
  choose.push([1n,...a.slice(1).map((x,j)=>x+a[j]),1n])
}
export function binomial(n,k){return k<0||k>n?0n:choose[n][k]}

// A second calculation of first moments uses only no-hit combinations.
// Taxon t is lost on subsets that miss all later sightings but not all earlier ones.
function moments(rows,fixed,taxa){
  const pinned=new Set(fixed)
  const misses=taxa.map(t=>{
    let a=0,b=0,either=0
    for(const r of rows){
      const x=r.a.includes(t), y=r.b.includes(t)
      if(pinned.has(r.id)){
        if(x) a=-1000
        if(y) b=-1000
        if(x||y) either=-1000
      }else{
        if(!x) a++
        if(!y) b++
        if(!x&&!y) either++
      }
    }
    return [a,b,either]
  })
  return (k,total)=>{
    let loss=0n,gain=0n,shared=0n
    for(const triple of misses){
      const [x,y,z]=triple.map(n=>binomial(n,k-fixed.length))
      loss+=y-z;gain+=x-z;shared+=total-x-y+z
    }
    return {loss,gain,shared}
  }
}

// Greedily minimize the number of taxa spanning both sides of the cut.
// Leave earlier group order (plot ID) as the final deterministic tiebreaker.
function orderGroups(todo,seen){
  const result=[]
  while(todo.length){
    let suffix=0n,prefix=0n
    for(let i=todo.length-1;i>=0;i--){
      const g=todo[i]
      g.rest=suffix
      suffix|=g.a|g.b
    }
    let score=Infinity,next=0
    for(const [i,g] of todo.entries()){
      const here=g.a|g.b
      const width=pop((seen|here)&(prefix|g.rest))
      const cost=width*1000+pop(here&~seen)
      if(cost<score){score=cost;next=i}
      prefix|=here
    }
    const [g]=todo.splice(next,1)
    seen|=g.a|g.b
    result.push(g)
  }
  return result
}

export function solve(rows,fixed=[],{lexical=false}={}){
  const taxa=validate(rows,fixed), t=taxa.length, width=BigInt(t)
  const codes=new Map(taxa.map((x,i)=>[x,bit(i)]))
  const encode=list=>list.reduce((m,x)=>m|codes.get(x),0n)
  const ordered=[...rows].sort((a,b)=>a.id<b.id?-1:1)
  const distinctPairs=new Map()
  const start={a:0n,b:0n,c:0,l:0,g:0,k:fixed.length,count:1n,w:0n,marked:0n}
  ordered.forEach((r,i)=>{
    const a=encode(r.a),b=encode(r.b)
    if(fixed.includes(r.id)){
      start.a|=a;start.b|=b;start.w|=bit(i)
    }else{
      const key=(a<<width)|b
      if(!distinctPairs.has(key)) distinctPairs.set(key,{a,b,sites:[]})
      distinctPairs.get(key).sites.push(i)
    }
  })
  const groups=lexical?[...distinctPairs.values()]:orderGroups([...distinctPairs.values()],start.a|start.b)
  if(!groups.length) groups.push({a:0n,b:0n,sites:[]})
  // One lane per identical group counts subsets containing its first plot.
  // Under site exchangeability this applies to every member. At fixed k the
  // total count is strictly below 2^n, so separate n-bit lanes never carry.
  const stride=BigInt(rows.length)
  const mask=bit(stride)-1n
  const offsets=new Map()
  for(const [i,g] of groups.entries()){
    g.shift=stride*BigInt(i)
    for(const j of g.sites) offsets.set(ordered[j].id,g.shift)
  }
  let suffix=0n
  for(let i=groups.length-1;i>=0;i--){
    const group=groups[i]
    group.live=suffix
    suffix|=group.a|group.b
  }
  // Only carry taxa that can still occur. Finalized categories fit in a byte.
  let states=[start],peak=1,work=0
  const over=()=>{throw Error('Exact state limit exceeded. Fix more plots or reduce the panel. / 超出精确计算上限，请增加必选样地或缩小样本。')}
  for(const {a,b,sites,live,shift} of groups){
    const out=new Map()
    function merge(s,x,y,j,w){
      if(++work>2000000) over()
      const oldX=x&~live,oldY=y&~live,shared=pop(oldX&oldY)
      const c=s.c+shared,l=s.l+pop(oldX)-shared,g=s.g+pop(oldY)-shared,k=s.k+j
      x&=live;y&=live
      const key=(((x<<width)|y)<<32n)|BigInt(((k*256+c)*256+l)*256+g)
      const ways=binomial(sites.length,j)
      const count=s.count*ways
      const here=j?s.count*binomial(sites.length-1,j-1):0n
      const marked=s.marked*ways+(here<<shift)
      const hit=out.get(key)
      if(hit){hit.count+=count;hit.marked+=marked}
      else {
        if(out.size>=80000) over()
        out.set(key,{a:x,b:y,c,l,g,k,count,w,marked})
      }
    }
    for(const s of states){
      merge(s,s.a,s.b,0,s.w)
      let w=s.w
      for(const [i,idx] of sites.entries()){
        w|=bit(idx)
        merge(s,s.a|a,s.b|b,i+1,w)
      }
    }
    peak=Math.max(peak,out.size)
    states=out.values()
  }
  const check=moments(rows,fixed,taxa)
  const bins=Array.from({length:rows.length+1},()=>[])
  const all=describe(rows,rows.map(r=>r.id))
  const target=Math.sign(all.gain.length-all.loss.length)
  const matched=bins.map(()=>0n)
  let emitted=0
  for(const s of states){
    if(!s.k) continue
    if(++emitted>12000) over()
    if(Math.sign(s.g-s.l)===target) matched[s.k]+=s.marked
    const sites=ordered.filter((_,i)=>s.w&bit(i)).map(r=>r.id)
    bins[s.k].push({shared:s.c,loss:s.l,gain:s.g,count:String(s.count),sites})
  }
  const curve=[]
  for(let k=Math.max(1,fixed.length);k<=rows.length;k++){
    const total=binomial(rows.length-fixed.length,k-fixed.length)
    const list=bins[k].sort((p,q)=>p.gain-p.loss-(q.gain-q.loss)||p.loss-q.loss||p.shared-q.shared)
    const counts=check(k,total)
    const signs={down:0n,same:0n,up:0n}
    let mass=0n,defined=0n,distance=0
    for(const b of list){
      const n=BigInt(b.count)
      mass+=n
      for(const stat of ['shared','loss','gain']) counts[stat]-=n*BigInt(b[stat])
      signs[b.gain<b.loss?'down':b.gain>b.loss?'up':'same']+=n
      const union=b.shared+b.loss+b.gain
      if(union){
        defined+=n
        distance+=Number(n)*(b.loss+b.gain)/union
      }
    }
    if(mass!==total||Object.values(counts).some(x=>x!==0n)) throw Error('Internal mass or moment mismatch')
    curve.push({k,total:String(total),down:String(signs.down),same:String(signs.same),up:String(signs.up),
      empty:String(total-defined),distance:defined?Number((distance/Number(defined)).toFixed(12)):null,bins:list})
  }
  const full=curve.at(-1).bins[0]
  const direction=full.gain>full.loss?'up':full.gain<full.loss?'down':'same'
  for(const r of curve){
    const size=r.k-fixed.length,n=rows.length-fixed.length
    if(size===0||size===n) continue
    const inside=binomial(n-1,size-1),outside=binomial(n-1,size)
    const agreeing=BigInt(r[direction])
    let sum=0n
    const plots=[]
    for(const id of [...offsets.keys()].sort()){
      const value=(matched[r.k]>>offsets.get(id))&mask
      const rest=agreeing-value
      if(value>inside||rest<0n||rest>outside) throw Error('Invalid inclusion mass')
      sum+=value
      plots.push({id,with:String(value),without:String(rest)})
    }
    if(sum!==agreeing*BigInt(size)) throw Error('Invalid inclusion sum')
    r.inclusion={withTotal:String(inside),withoutTotal:String(outside),plots}
  }
  let stable=rows.length
  for(const r of curve.toReversed()){
    if(r[direction]!==r.total) break
    stable=r.k
  }
  return {n:rows.length,taxa:t,fixed:[...fixed].sort(),direction,stable,
    work:{patterns:distinctPairs.size,peak,transitions:work},curve}
}
