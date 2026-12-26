import {solve} from './engine.mjs'
import {parse,limit,files} from './format.mjs'

let active
self.onmessage=({data})=>{
  const send=message=>postMessage({...message,seq:data.seq})
  try{
    if(data.export){
      if(!active) throw Error('No result / 没有结果')
      const body=files(active.rows,active.report)[data.export]
      if(typeof body!=='string') throw Error('Output / 输出')
      send({body,name:data.export})
      return
    }
    active=null
    if(data.file){
      if(data.file.size>limit) throw Error('File exceeds 800,000 bytes / 文件过大')
      const raw=new FileReaderSync().readAsArrayBuffer(data.file)
      const job=parse(new TextDecoder('utf8',{fatal:true}).decode(raw))
      data.rows=job.rows
      data.fixed=job.fixed
    }
    const report=solve(data.rows,data.fixed)
    active={rows:data.rows,report}
    send(active)
  }catch(e){send({error:e.message})}
}
