import {readFile,mkdtemp,rm} from 'node:fs/promises'
import {resolve,dirname} from 'node:path'
import {fileURLToPath,pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'
import {build} from 'esbuild'
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..'),tmp=await mkdtemp(resolve(root,'tests/.account-'))
try{
 await build({stdin:{contents:`import React from 'react';import {renderToStaticMarkup} from 'react-dom/server';import {MemoryRouter} from 'react-router-dom';import {AccountOrder} from './src/AccountDashboard.jsx';export const render=(order,products)=>renderToStaticMarkup(<MemoryRouter><AccountOrder order={order} products={products}/></MemoryRouter>);`,resolveDir:root,loader:'jsx'},outfile:resolve(tmp,'render.mjs'),bundle:true,platform:'node',format:'esm',packages:'external',define:{'import.meta.env':'{}'},logLevel:'silent'})
 const {render}=await import(pathToFileURL(resolve(tmp,'render.mjs')))
 const product={id:1,name:'Sofa',slug:'sofa',price:99999999,image:'/sofa.webp'}
 const order={id:'original-order',status:'paid',payment_mode:'sepay_sandbox',created_at:'2026-10-20T01:00:00Z',total:44802000,order_items:[{product_id:1,quantity:2,unit_price:22401000}],customer_name:'<script>alert(1)</script>',delivery_address:'Test address',fulfillment_status:'shipped',shipping_carrier:'Carrier',tracking_number:'TRACK-123'}
 let html=render(order,[product]);assert(html.includes('44.802.000'));assert(html.includes('22.401.000'));assert(!html.includes('99.999.999'),'Historical orders must not reprice from the current catalogue');assert(html.includes('Simulated payment'));assert(html.includes('Ho Chi Minh City'));assert(html.includes('TRACK-123'));assert(html.includes('Shipped'));assert(html.includes('&lt;script&gt;'));assert(!html.includes('<script>'))
 html=render({...order,payment_mode:'bank_transfer',order_items:[{product_id:404,quantity:1,unit_price:22401000}],fulfillment_status:'unconfirmed'},[]);assert(html.includes('Product #404'));assert(html.includes('1 item'));assert(!html.includes('1 items'));assert(!html.includes('Simulated payment'));assert(html.includes('Awaiting confirmation'))
 const route={...order,order_history:[
  {id:1,event:'admin_delivery',stage:'shipped',checkpoint:'picked',created_at:'2026-10-21T01:00:00Z',location:'Station A'},
  {id:2,event:'admin_delivery',stage:'shipped',checkpoint:'courier',created_at:'2026-10-22T01:00:00Z',location:'Station B'},
  {id:3,event:'customer_address',location:'Private change',created_at:'2026-10-23T01:00:00Z'}]}
 html=render(route,[product])
 assert(html.includes('Parcel collected')&&html.includes('Out for delivery')&&html.indexOf('Station B')<html.indexOf('Station A'))
 assert(!html.includes('Private change'))
 for(const patch of [{status:'cancelled'},{shipping_method:'pickup'},{order_state:'expired'}])assert(!render({...route,...patch},[]).includes('Parcel journey'))
 assert(render({...route,tracking_number:null},[]).includes('Not assigned'))
 const waiting={...order,status:'pending',fulfillment_status:'unconfirmed',shipping_carrier:null,tracking_number:null}
 html=render(waiting,[])
 assert(html.includes('Track order')&&html.includes('Order progress'))
 assert(render({...waiting,status:'cancelled'},[]).includes('View details'))
 console.log('Passed: historical order prices, sandbox label, delivery details, removed products and escaped customer content.')
}finally{await rm(tmp,{recursive:true,force:true})}
