// The same quantized model is used locally and on the free CPU service.
import {createHash} from 'node:crypto'
import {mkdir,readFile,rename,writeFile} from 'node:fs/promises'
import {setTimeout as delay} from 'node:timers/promises'

const file='data/smol.gguf'
const url='https://huggingface.co/bartowski/SmolLM2-135M-Instruct-GGUF/resolve/main/SmolLM2-135M-Instruct-Q4_K_M.gguf'
const matches=bytes=>createHash('sha256').update(bytes).digest('hex')==='2e8040ceae7815abe0dcb3540b9995eaa1fa0d2ca9e797d0a635ae4433c68c2d'
await mkdir('data',{recursive:true})
if(!await readFile(file).then(matches,()=>false)){
  for(let attempt=0;attempt<3;attempt++){
    try {
      const response=await fetch(url,{signal:AbortSignal.timeout(120000)})
      if(!response.ok)throw Error('Download failed (HTTP '+response.status+')')
      const data=new Uint8Array(await response.arrayBuffer())
      if(!matches(data))throw Error('Model checksum mismatch')
      await writeFile(file+'.part',data)
      await rename(file+'.part',file)
      break
    }catch(e){
      if(attempt===2)throw e
      await delay((attempt+1)*2000)
    }
  }
}
console.log('SmolLM2 135M model verified')
