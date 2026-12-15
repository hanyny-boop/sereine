import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,rm,readFile} from 'node:fs/promises'
import {resolve,dirname} from 'node:path'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {build} from 'esbuild'
import {helpTopics} from '../src/support-faq.js'
import {journalGuides} from '../src/journal-guides.js'
import {scenesFor} from '../src/room-layout.js'
import {backgroundCategories,filterBackgrounds} from '../src/room-background-filter.js'
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..'),tmp=await mkdtemp(resolve(root,'tests/.i18n-'))
try {
 await build({stdin:{contents:`export * from './src/i18n.js';export {receiptHtml} from './src/receipt-document.js';`,resolveDir:root,loader:'js'},outfile:resolve(tmp,'check.mjs'),bundle:true,platform:'node',format:'esm',packages:'external',logLevel:'silent'})
 const {translate:t,initialLanguage,searchText,receiptHtml}=await import(pathToFileURL(resolve(tmp,'check.mjs')))
 await test('language preference is remembered, falls back safely and translates complete money/action phrases',()=>{
  assert.equal(initialLanguage({getItem:()=> 'vi'},'en-US'),'vi')
  assert.equal(initialLanguage({getItem:()=> 'en'},'vi-VN'),'en')
  assert.equal(initialLanguage({getItem(){throw Error('blocked')}},'vi-VN'),'vi')
  assert.equal(initialLanguage({getItem:()=> 'xx'},'en-US'),'en')
  assert.equal(t('Save {0}',['2.489.000 ₫'],'vi'),'Tiết kiệm 2.489.000 ₫')
  assert.equal(t('Save to wishlist: Aura Sofa 01',undefined,'vi'),'Lưu vào yêu thích: Aura Sofa 01')
  assert.equal(t('Buy now',undefined,'en'),'Buy now')
  assert.equal(t('4 min',undefined,'vi'),'4 phút')
  assert.equal(t('Hằng Ny',undefined,'vi'),'Hằng Ny')
  assert.equal(searchText('Ghế Đơn'),'ghe don')
 })
 await test('catalogue descriptions, care guidance, Help questions/answers and article introductions have Vietnamese copy',async()=>{
  const products=JSON.parse(await readFile(resolve(root,'src/product-enrichment.json'),'utf8'))
  const requireTranslation=s=>{if(s)assert.notEqual(t(s,undefined,'vi'),s,`Missing Vietnamese: ${s}`)}
  for(const product of Object.values(products))for(const field of ['appearance','description','care'])requireTranslation(product[field])
  for(const faq of helpTopics){for(const field of ['label','text','link'])requireTranslation(faq[field]);for(const text of faq.details||[])requireTranslation(text);for(const link of faq.links||[])requireTranslation(link.label)}
  for(const guide of Object.values(journalGuides))for(const field of ['title','intro','takeaway'])requireTranslation(guide[field])
 })
 await test('receipt language preserves customer/product content, escaping and sandbox warning',()=>{
  const receipt={number:'TEST-SR1',document:{code:'SR1',name:'Warm <script>',issuedAt:'2026-12-08',items:[{name:'Calm Sofa',quantity:1,price:100000}],before:100000,savings:0,shipping:0,total:100000}}
  const vi=receiptHtml(receipt,{language:'vi',translate:t}),en=receiptHtml(receipt)
  assert(vi.includes('lang="vi"'));assert(vi.includes('Biên nhận thanh toán'));assert(vi.includes('không phải hóa đơn thuế.'));assert(vi.includes('Warm &lt;script&gt;'));assert(vi.includes('Calm Sofa'));assert(vi.includes('100.000 VND'));assert(!vi.includes('<script>'))
  assert(en.includes('Sandbox payment verified'));assert(en.includes('100,000 VND'))
 })
 await test('background surface filters never introduce incompatible placements or mutate the original options',async()=>{
  const scenes=JSON.parse(await readFile(resolve(root,'src/room-scenes.json'),'utf8'))
  for(const room of ['living-room','bedroom','dining-room','bathroom'])for(const placement of ['floor','tabletop','wall','pendant','ceiling','rug']){
   const options=scenesFor(scenes,room,placement),original=options.map(s=>s.id)
   for(const category of backgroundCategories(options))assert(filterBackgrounds(options,category).every(scene=>original.includes(scene.id)&&scene.placements.includes(placement)))
   assert.deepEqual(filterBackgrounds(options,'All'),options)
   assert.deepEqual(filterBackgrounds(options,'unknown'),[])
   assert.deepEqual(options.map(s=>s.id),original)
  }
 })
} finally {await rm(tmp,{recursive:true,force:true})}
