import {mkdirSync,readFileSync,statSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {solve} from './engine.mjs'
import {parse,files,summary,limit,defaultID} from './format.mjs'

function read(file,max){
  const st=statSync(file)
  if(!st.isFile()||st.size>max) throw Error('Invalid file size or type')
  return readFileSync(file)
}
function main([action,...args]){
  const usage='demo [NEW_DIR] | sample ID [NEW_DIR] | run PANEL.csv [NEW_DIR] | check PANEL.csv RESULT_DIR'
  if(!['demo','sample','run','check'].includes(action)) throw Error(usage)
  let job
  if(action==='demo'||action==='sample'){
    const id=action==='demo'?defaultID:args.shift()
    const panels=JSON.parse(readFileSync(new URL('./examples/portal.json',import.meta.url),'utf8'))
    const panel=panels.find(x=>x.id===id)
    if(!panel) throw Error('Expected '+panels.map(x=>x.id).join(', '))
    job={rows:panel.rows,fixed:[]}
  }else{
    if(!args.length) throw Error(usage)
    job=parse(new TextDecoder('utf-8',{fatal:true}).decode(read(args.shift(),limit)))
  }
  const dir=args.shift(),check=action==='check'
  if(args.length||check&&!dir||dir==='') throw Error(usage)
  const r=solve(job.rows,job.fixed)
  if(dir){
    const output=files(job.rows,r)
    if(!check) mkdirSync(dir)
    for(const [name,body] of Object.entries(output)){
      const path=join(dir,name)
      if(check){
        if(!read(path,50000000).equals(Buffer.from(body))) throw Error('Mismatch '+name)
      }else writeFileSync(path,body,{flag:'wx'})
    }
  }
  console.log(JSON.stringify({...summary(r),...(check?{verified:true}:{})},null,2))
}
try{main(process.argv.slice(2))}catch(e){console.error(e.message);process.exitCode=2}
