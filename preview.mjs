// Preview the bundled production build without installing dependencies.
import {createServer} from 'node:http'
import {readFile,stat} from 'node:fs/promises'
import {resolve,extname,sep,dirname} from 'node:path'
import {fileURLToPath} from 'node:url'
const root=resolve(dirname(fileURLToPath(import.meta.url)),'dist')
const port=Number(process.env.SEREINE_PREVIEW_PORT||4173)
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json; charset=utf-8','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.webp':'image/webp','.avif':'image/avif','.svg':'image/svg+xml','.mp4':'video/mp4','.woff2':'font/woff2'}
const server=createServer(async(req,res)=>{
  try {
    if(!['GET','HEAD'].includes(req.method)){res.writeHead(405);res.end();return}
    const pathname=decodeURIComponent(new URL(req.url,'http://localhost').pathname)
    let path=resolve(root,'.'+pathname)
    if(path!==root&&!path.startsWith(root+sep)){res.writeHead(403);res.end();return}
    try{if(!(await stat(path)).isFile())path=resolve(root,'index.html')}catch{
      if(extname(path)){res.writeHead(404);res.end('Not found');return}
      path=resolve(root,'index.html')
    }
    const content=await readFile(path)
    res.writeHead(200,{'Content-Type':types[extname(path)]||'application/octet-stream','Content-Length':content.length,'Cache-Control':'no-cache','X-Content-Type-Options':'nosniff'})
    res.end(req.method==='HEAD'?undefined:content)
  }catch{res.writeHead(500);res.end('The preview build is unavailable. Run npm run build first.')}
})
server.on('error',error=>{console.error(`Cannot start preview: ${error.message}`);process.exitCode=1})
server.listen(port,'127.0.0.1',()=>console.log(`Sereine preview: http://127.0.0.1:${port}\nPress Ctrl+C to stop.`))
