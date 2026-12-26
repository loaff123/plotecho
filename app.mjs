import {describe} from './engine.mjs'
import {defaultID,threshold} from './format.mjs'
const $=id=>document.getElementById(id)
const put=(id,v)=>$(id).textContent=v
const words=Array.from(document.querySelectorAll('[data-zh]'),el=>[el,el.textContent])
const t=(a,b)=>zh?b:a
const fmt=s=>BigInt(s).toLocaleString('en')
const pct=(n,d)=>{
  if(n==='0') return '0%'
  if(n===d) return '100%'
  const x=(100*Number(n)/Number(d)).toFixed(1)
  return x==='0.0'?'<0.1%':x==='100.0'?'>99.9%':x+'%'
}
const names=()=>({up:t('Increase','增加'),same:t('Tie','持平'),down:t('Decrease','减少')})
const dir=b=>b.loss>b.gain?'down':b.loss<b.gain?'up':'same'
const element=(name,value='')=>{
  const el=document.createElement(name)
  el.textContent=value
  return el
}
const kinds=['up','same','down']
let backup=null,seq=0
let zh=false,panels=[],report,rows,worker,initial=[],index=0,jobID='',inputName='',restore=''
const source=()=>$('source').value
const level=()=>report.curve[+$('k').value-report.curve[0].k]
function options(id){
  $('source').replaceChildren(...panels.map(p=>new Option(p.before+' → '+p.after,p.id)))
  if(id==='file') $('source').add(new Option(t('Imported data','已导入数据'),'file'))
  $('source').value=id
}
function fail(msg){
  report=null
  $('result').hidden=$('busy').hidden=true
  $('error').hidden=false
  $('recover').hidden=!backup
  put('error',msg)
}
function run(data,reset=false){
  if(reset) backup=null
  $('recover').hidden=true
  seq++
  report=null
  $('result').hidden=$('error').hidden=true
  $('busy').hidden=false
  put('busy',t('Computing paired subsets…','正在计算配对样地组合…'))
  worker??=new Worker('./worker.mjs',{type:'module'})
  worker.onerror=()=>{worker?.terminate();worker=null;fail(t('Worker failed. Reload in a recent browser.','计算失败，请使用新版浏览器刷新。'))}
  worker.onmessage=({data:x})=>{
    if(x.seq!==seq) return
    if(x.error){fail(x.error);return}
    if(x.name){
      const a=element('a')
      a.download=x.name
      a.href=URL.createObjectURL(new Blob([x.body],{type:x.name.endsWith('.csv')?'text/csv':'application/json'}))
      a.click()
      setTimeout(()=>URL.revokeObjectURL(a.href),30000)
      return
    }
    report=x.report;rows=x.rows
    backup={rows,fixed:report.fixed}
    if(reset){
      initial=report.fixed
      $('k').max=report.n
      $('k').min=report.curve[0].k
      $('k').value=Math.ceil(report.n/2)
      $('confidence').value='90'
      $('records').open=false
    }
    $('k').min=report.curve[0].k
    if(+$('k').value<report.curve[0].k) $('k').value=report.curve[0].k
    $('busy').hidden=true
    $('result').hidden=false
    render()
    if(restore) $(restore)?.focus({preventScroll:true})
    restore=''
  }
  worker.postMessage({...data,seq})
}
function selectPanel(){
  const id=source()
  const p=panels.find(x=>x.id===id)
  if(!p) return
  options(id)
  jobID=id;inputName='';restore=''
  run({rows:p.rows,fixed:[]},true)
}
function floor(){
  const q=+$('confidence').value
  const k=threshold(report,q)
  put('floor',t('From '+k+' plots onward, at least '+q+'% of subsets at each size match the full result ('+names()[report.direction].toLowerCase()+').',
    '从 '+k+' 块样地起，每种规模下至少 '+q+'% 的组合与全部样地的方向一致（'+names()[report.direction]+'）。'))
}
function graph(){
  const label=names()
  $('bars').replaceChildren(...report.curve.map(v=>{
    const b=element('button')
    b.className='bar'
    b.id='k'+v.k
    const key=v.k+t(' plots · ',' 块 · ')+kinds.map(s=>label[s]+' '+pct(v[s],v.total)).join(' / ')
    b.setAttribute('aria-label',key);b.title=key
    const svg=document.createElementNS('http://www.w3.org/2000/svg','svg')
    svg.setAttribute('viewBox','0 0 1 100')
    svg.setAttribute('preserveAspectRatio','none')
    svg.setAttribute('aria-hidden','true')
    let y=0
    for(const sign of kinds){
      const height=100*Number(v[sign])/Number(v.total)
      const box=document.createElementNS(svg.namespaceURI,'rect')
      for(const [attr,val] of Object.entries({x:0,y,width:1,height,class:sign})) box.setAttribute(attr,val)
      svg.append(box)
      y+=height
    }
    b.append(svg)
    b.onclick=()=>{$('k').value=v.k;update()}
    return b
  }))
  put('from',report.curve[0].k)
  put('to',report.curve.length===1?'':report.n)
  $('bars').classList.toggle('dense',report.curve.length>48)
}
function render(preserve=false){
  const s=report.curve.at(-1).bins[0]
  put('full',(s.shared+s.loss)+' → '+(s.shared+s.gain))
  put('sample',jobID==='file'?inputName:'PORTAL · '+jobID)
  put('caution',t('These fractions describe recorded detections under uniform plot retention. They cannot establish population trends or extinction.',
   '比例仅描述等概率保留样地时的记录变化。不能据此推断种群趋势或物种灭绝。')+(jobID==='file'?'':t(' Portal plots include different experimental treatments.',' Portal 样地含不同实验处理。')))
  $('raw').replaceChildren(...rows.map(r=>{
    const tr=element('tr')
    for(const col of [r.id,r.a.join(' ')||'–',r.b.join(' ')||'–']) tr.append(element('td',col))
    return tr
  }))
  graph()
  floor()
  update(preserve)
}
function update(preserve=false){
  const x=level()
  const labels=names()
  for(const bar of $('bars').children){
    const active=bar.id==='k'+x.k
    bar.setAttribute('aria-pressed',String(active))
    bar.tabIndex=-1 // equivalent keyboard control is the adjacent range input
  }
  put('quantity',x.k+' / '+report.n)
  $('k').setAttribute('aria-valuetext',x.k+t(' paired plots',' 块样地'))
  influence(x,labels)
  const odds=$('odds')
  odds.replaceChildren()
  odds.append(element('p',fmt(x.total)+t(' possible subsets',' 个可选组合')))
  for(const s of kinds){
    const item=element('div'),i=element('i')
    i.className=s
    item.append(i,element('span',labels[s]),element('small',fmt(x[s])),element('b',pct(x[s],x.total)))
    odds.append(item)
  }
  put('distance',t('Mean Jaccard distance','平均杰卡德距离')+'  '+(x.distance===null?'—':x.distance.toFixed(3))+
    (x.empty==='0'?'':t(' · empty unions excluded: ',' · 已排除空并集 ')+fmt(x.empty)))
  $('drop').disabled=report.curve.length<2
  $('exceptions').hidden=x.k!==report.n-1
  if(x.k===report.n-1){
    const eligible=rows.map(r=>r.id).filter(id=>!report.fixed.includes(id))
    const changes=eligible.filter(id=>{
      const s=describe(rows,rows.map(r=>r.id).filter(y=>y!==id))
      return dir({loss:s.loss.length,gain:s.gain.length})!==report.direction
    })
    put('exceptions',changes.length?t('Removing any one of these plots changes the full-panel direction (including a switch to a tie) · ',
      '单独移除以下任一样地会改变全样地的结果（包括转为持平） · ')+changes.join(', '):
      t('Every allowed single omission preserves the direction.','任意少查一块非必选样地，结果方向都不变。'))
  }
  const available=kinds.filter(s=>x[s]!=='0')
  const first=report.direction==='down'?'up':'down'
  const prior=$('outcome').value
  $('outcome').replaceChildren(...available.map(s=>new Option(labels[s],s)))
  $('outcome').value=preserve&&available.includes(prior)?prior:available.includes(first)?first:available[0]
  if(!preserve) index=0
  example()
}
function influence(x,labels){
  const d=x.inclusion
  $('inclusion').hidden=!d
  if(!d) return
  const gap=p=>{
    const diff=BigInt(p.with)*BigInt(d.withoutTotal)-BigInt(p.without)*BigInt(d.withTotal)
    return diff<0n?-diff:diff
  }
  const ranked=d.plots.toSorted((a,b)=>Number(gap(b)-gap(a)))
  const p=ranked[0],yes=pct(p.with,d.withTotal),no=pct(p.without,d.withoutTotal)
  const direction=labels[report.direction]
  put('contrast',!gap(p)?t('All optional plots have the same agreement rate when included as when omitted.','每块可选样地被保留与未被保留时的一致率相同。'):
    t('At '+x.k+' plots, '+p.id+' shows the largest gap (ties possible). '+yes+' of subsets including it match the full result ('+direction.toLowerCase()+'), compared with '+no+' without it. This association is descriptive.',
      '保留 '+x.k+' 块时，'+p.id+' 的差异最大（可能并列）。含它的组合中有 '+yes+' 与全部样地结果一致（'+direction+'），不含时为 '+no+'。这是描述性关联。'))
  $('influence').replaceChildren(...ranked.map(p=>{
    const tr=element('tr')
    for(const v of [p.id,pct(p.with,d.withTotal),pct(p.without,d.withoutTotal)]) tr.append(element('td',v))
    return tr
  }))
}
function example(){
  const x=level()
  const choices=x.bins.filter(b=>dir(b)===$('outcome').value)
  choices.sort((a,b)=>Number(BigInt(b.count)-BigInt(a.count)))
  const bin=choices[index]
  const sets=describe(rows,bin.sites)
  put('weight',t('This example is one of '+fmt(bin.count)+' subsets with these three counts.',
    '有 '+fmt(bin.count)+' 个组合符合下列三项计数，当前展示其中一个。'))
  const fields=[['loss',t('Earlier only','仅前期')],['shared',t('Shared','两期共有')],['gain',t('Later only','仅后期')]]
  $('species').replaceChildren(...fields.map(([key,label])=>{
    const line=element('div')
    line.append(element('dt',label+' · '+sets[key].length),element('dd',sets[key].join('  ')||'—'))
    return line
  }))
  put('page',t('Pattern ','类型 ')+(index+1)+' / '+choices.length)
  $('prev').disabled=index===0
  $('next').disabled=index+1===choices.length
  put('pins',report.fixed.length?t('Pinned: ','必选：')+report.fixed.join(' · '):t('No pinned plots','无必选样地'))
  $('tiles').replaceChildren(...rows.map((r,i)=>{
    const a=report.fixed.includes(r.id),selected=bin.sites.includes(r.id)
    const tile=element('button',(a?'◆ ':'')+r.id)
    tile.id='plot'+i
    tile.setAttribute('aria-pressed',String(a))
    tile.setAttribute('aria-label',(a?t('Unpin ','取消必选 '):t('Pin ','必选 '))+r.id+(selected?t(', in example','，本例选中'):t(', outside example','，本例未选')))
    tile.classList.toggle('chosen',selected)
    tile.onclick=()=>{
      restore=tile.id
      run({rows,fixed:a?report.fixed.filter(x=>x!==r.id):[...report.fixed,r.id]})
    }
    return tile
  }))
}
$('recover').onclick=()=>{if(backup) run(backup)}
$('k').oninput=()=>update()
$('drop').onclick=()=>{$('k').value=report.n-1;update()}
$('confidence').onchange=floor
$('outcome').onchange=()=>{index=0;example()}
$('prev').onclick=()=>{index--;example()}
$('next').onclick=()=>{index++;example()}
$('source').onchange=selectPanel
$('reset').onclick=()=>{restore='reset';run({rows,fixed:initial})}
$('import').onclick=()=>$('file').click()
$('file').onchange=()=>{
  const f=$('file').files[0]
  $('file').value=''
  if(!f) return
  options('file')
  inputName=f.name;jobID='file';restore=''
  run({file:f},true)
}
$('lang').onclick=()=>{
  zh=!zh
  document.documentElement.lang=t('en','zh-CN')
  $('lang').lang=t('zh-CN','en')
  put('lang',t('简体中文','English'))
  document.title=t('PlotEcho · Paired survey explorer','PlotEcho · 配对样地分析')
  for(const [el,en] of words) el.textContent=t(en,el.dataset.zh)
  options(source())
  if(report) render(true)
}
for(const key of ['panel.csv','curve.csv','joint.csv','sensitivity.csv','report.json'])
  $(key.split('.')[0]).onclick=()=>worker.postMessage({export:key,seq})
try{
  const response=await fetch('./examples/portal.json')
  if(!response.ok) throw Error('HTTP '+response.status)
  panels=await response.json()
  if(!jobID){options(defaultID);selectPanel()}
  else options(jobID)
}catch(e){if(!jobID) fail(t('Could not load examples. Import a CSV.','示例加载失败，请导入 CSV。'))}
