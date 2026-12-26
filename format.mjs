import {validate} from './engine.mjs'
export const defaultID='P476-P487'
export const limit=800000
export function parse(text){
  if(typeof text!=='string'||text.length>limit) throw Error('File too large / 文件过大')
  const lines=text.replace(/^\uFEFF/,'').replaceAll('\r\n','\n').split('\n')
  if(lines.at(-1)==='') lines.pop()
  if(lines.shift()!=='plot,fixed,earlier,later'||lines.length>96)
    throw Error('Expected plot,fixed,earlier,later and up to 96 plots / 检查表头和行数')
  const fixed=[]
  const ids=s=>s==='-'?[]:s.split(' ')
  const rows=lines.map((s,i)=>{
    const c=s.split(',')
    if(c.length!==4||!['0','1'].includes(c[1])||!c[2]||!c[3])
      throw Error('CSV row '+(i+2)+' · Use - only for surveyed zeros / 已调查但无记录请填 -')
    if(c[1]==='1') fixed.push(c[0])
    return {id:c[0],a:ids(c[2]),b:ids(c[3])}
  })
  validate(rows,fixed)
  return {rows,fixed}
}
export function serialize(rows,fixed){
  const col=xs=>xs.join(' ')||'-'
  return ['plot,fixed,earlier,later',...rows.map(r=>[r.id,+fixed.includes(r.id),col(r.a),col(r.b)].join(','))].join('\n')+'\n'
}
export function files(rows,report){
  const curve=['k,total,down,same,up,empty,mean_jaccard_nonempty']
  const sensitivity=['k,plot,with_agree,with_total,without_agree,without_total']
  const bins=['k,shared,earlier_only,later_only,count,witness']
  for(const r of report.curve){
    curve.push([r.k,r.total,r.down,r.same,r.up,r.empty,r.distance??''].join(','))
    const d=r.inclusion
    if(d) for(const p of d.plots)
      sensitivity.push([r.k,p.id,p.with,d.withTotal,p.without,d.withoutTotal].join(','))
    for(const b of r.bins) bins.push([r.k,b.shared,b.loss,b.gain,b.count,b.sites.join(' ')].join(','))
  }
  return {'panel.csv':serialize(rows,report.fixed),'curve.csv':curve.join('\n')+'\n',
    'sensitivity.csv':sensitivity.join('\n')+'\n','joint.csv':bins.join('\n')+'\n','report.json':JSON.stringify(report)+'\n'}
}
export function threshold(report,percent){
  if(!Number.isInteger(percent)||percent<1||percent>100) throw Error('Invalid percentage / 百分比有误')
  let floor=report.n
  for(const r of report.curve.toReversed()){
    if(BigInt(r[report.direction])*100n<BigInt(percent)*BigInt(r.total)) break
    floor=r.k
  }
  return floor
}
export function summary(report){
  const {curve,...base}=report
  const k=Math.max(curve[0].k,Math.ceil(report.n/2))
  const {bins,inclusion,...half}=curve.find(r=>r.k===k)
  const {shared,loss,gain}=curve.at(-1).bins[0]
  return {...base,full:{earlier:shared+loss,later:shared+gain,shared,loss,gain},halfOrMinimum:half,
    agreement90:threshold(report,90)}
}
