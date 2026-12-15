import {readFile,writeFile} from 'node:fs/promises'
import {resolve,dirname} from 'node:path'
import {fileURLToPath} from 'node:url'
import {build} from 'esbuild'
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..')
const output=resolve(process.argv[2]||resolve(root,'../Sereine-Rooms-Xem-Thu.html'))
const media=resolve(root,'../Sereine-Media')
const read=async p=>JSON.parse(await readFile(resolve(root,p),'utf8'))
const site=await read('src/site-content.json'),scenes=await read('src/room-scenes.json')
const ids=new Set(Object.values(site.roomProductIds).flat())
const products=(await read('data/products.json')).filter(p=>ids.has(p.id))
const paths=new Set([...products.map(p=>p.cutout_image),...scenes.map(s=>s.src)])
const assets=Object.fromEntries(await Promise.all([...paths].map(async path=>[path,`data:image/webp;base64,${(await readFile(resolve(media,path))).toString('base64')}`])))
const entry=`
import React,{useState} from 'react'
import {createRoot} from 'react-dom/client'
import {HashRouter,Navigate,Routes,Route} from 'react-router-dom'
import RoomDesigner from './src/RoomDesigner.jsx'
import {normalizeProduct} from './src/catalog.js'
const products=${JSON.stringify(products)}.map(normalizeProduct)
function Preview(){
 const [wish,setWish]=useState([]),[notice,setNotice]=useState('')
 const toggleWish=id=>setWish(a=>a.includes(id)?a.filter(x=>x!==id):[...a,id])
 const add=id=>setNotice('Đã chọn '+products.find(p=>p.id===id).name+' trong bản xem thử.')
 return <><div className="preview-brand"><strong>S E R E I N E</strong><span>ROOMS / BẢN XEM THỬ</span></div><HashRouter><Routes><Route path="/rooms/:room" element={<RoomDesigner products={products} wish={wish} toggleWish={toggleWish} add={add}/>}/><Route path="*" element={<Navigate to="/rooms/living-room" replace/>}/></Routes></HashRouter><footer className="preview-note">Chọn sản phẩm để xem nền và vị trí tự điều chỉnh. Dùng Backgrounds để đổi ánh sáng; dùng Adjust position & size để chỉnh thêm. Đây là bản xem thử, không tạo đơn hàng.</footer>{notice&&<button className="preview-notice" onClick={()=>setNotice('')} aria-label="Đóng thông báo">{notice} ×</button>}</>
}
createRoot(document.getElementById('root')).render(<Preview/>)
`
const result=await build({stdin:{contents:entry,resolveDir:root,loader:'jsx'},bundle:true,write:false,outdir:resolve(root,'../preview-build'),format:'iife',platform:'browser',minify:true,define:{'process.env.NODE_ENV':'"production"','import.meta.env':JSON.stringify({VITE_MEDIA_BASE_URL:'/media'})},
 plugins:[{name:'inline-preview-media',setup(b){
  b.onResolve({filter:/^virtual:room-media$/},()=>({path:'virtual:room-media',namespace:'inline-media'}))
  b.onLoad({filter:/.*/,namespace:'inline-media'},()=>({contents:JSON.stringify(assets),loader:'json'}))
  b.onLoad({filter:/\/src\/catalog\.js$/},async args=>({contents:"import previewMedia from 'virtual:room-media'\n"+(await readFile(args.path,'utf8')).replace(/^export const mediaUrl=(.+)$/m,'const rawMediaUrl=$1\nexport const mediaUrl=path=>previewMedia[path]||rawMediaUrl(path)'),loader:'js'}))
 }}]})
const js=result.outputFiles.find(f=>f.path.endsWith('.js')).text
const css=result.outputFiles.find(f=>f.path.endsWith('.css')).text
const base=`html{color-scheme:light}body{margin:0;background:#f7f6ef;font:15px/1.5 Arial,sans-serif;color:#293c31;--serif:Georgia,serif}a{color:inherit}button,input{font:inherit}button{cursor:pointer}.preview-brand{display:flex;align-items:center;justify-content:space-between;padding:24px clamp(16px,3vw,52px);border-bottom:1px solid #dbe0d3;background:#fffef8;gap:16px}.preview-brand strong{font:25px Georgia,serif;letter-spacing:.2em}.preview-brand span{font-size:10px;letter-spacing:.12em;color:#75806e}.preview-note{padding:20px 32px 40px;font-size:12px;color:#6b776b;max-width:1000px;margin:auto}.preview-notice{position:fixed;bottom:20px;left:50%;transform:translateX(-50%);background:#293c31;color:white;padding:15px 22px;border:0;border-radius:10px;box-shadow:0 10px 40px #0002;z-index:50;max-width:90vw}.section{padding:50px}`
const html=`<!doctype html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Sereine — Rooms xem thử</title><style>${base}\n${css}</style></head><body><div id="root"></div><script>${js.replaceAll('</script','<\\/script')}</script></body></html>`
await writeFile(output,html)
if(process.argv.includes('--serve'))await writeFile(resolve(root,'public/rooms-preview.html'),html)
console.log(`Standalone Rooms preview: ${(Buffer.byteLength(html)/1e6).toFixed(2)} MB, ${products.length} products, ${scenes.length} backgrounds.`)
