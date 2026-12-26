// Cross-check the packed inclusion lanes against a new pinned solve per plot.
import assert from 'node:assert/strict'
import {solve} from './engine.mjs'
import panels from './examples/portal.json' with {type:'json'}
let decisions=0,runs=0
for(const panel of panels){
  const r=solve(panel.rows)
  for(const row of panel.rows){
    const fixed=solve(panel.rows,[row.id])
    runs++
    for(const x of r.curve){
      if(!x.inclusion) continue
      const d=x.inclusion
      const p=d.plots.find(z=>z.id===row.id)
      const forced=fixed.curve.find(z=>z.k===x.k)
      assert.equal(p.with,forced[r.direction])
      assert.equal(d.withTotal,forced.total)
      assert.equal(BigInt(p.without)+BigInt(p.with),BigInt(x[r.direction]))
      assert.equal(BigInt(d.withoutTotal)+BigInt(d.withTotal),BigInt(x.total))
      decisions++
    }
  }
}
console.log(JSON.stringify({panels:panels.length,runs,decisions},null,2))
