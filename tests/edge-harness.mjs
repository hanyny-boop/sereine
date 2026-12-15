import {build} from 'esbuild'
import {runInNewContext} from 'node:vm'
import {webcrypto} from 'node:crypto'
import {fileURLToPath} from 'node:url'
export async function edgeHandler(file,db,options={}){
 const env={SUPABASE_URL:'https://example.test',SUPABASE_SERVICE_ROLE_KEY:'test-service',SEPAY_PG_ENV:'sandbox',SEPAY_PG_MERCHANT_ID:'TEST',SEPAY_PG_SECRET_KEY:'TEST-SECRET',...options.env}
 const result=await build({entryPoints:[fileURLToPath(new URL(file,import.meta.url))],bundle:true,write:false,platform:'node',format:'cjs',external:['npm:*'],logLevel:'silent'})
 let handler;const module={exports:{}}
 runInNewContext(result.outputFiles[0].text,{module,exports:module.exports,require:name=>{if(name.startsWith('npm:@supabase/supabase-js'))return{createClient:()=>db};throw Error(`Unexpected import ${name}`)},Deno:{env:{get:key=>env[key]},serve:f=>handler=f},Response,Request,URL,Headers,crypto:webcrypto,TextEncoder,Uint8Array,btoa,AbortSignal,console,fetch:options.fetch||(()=>{throw Error('Unexpected network call')})})
 return handler
}
