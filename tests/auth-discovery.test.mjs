import {mkdtemp,rm} from 'node:fs/promises'
import {resolve,dirname} from 'node:path'
import {fileURLToPath,pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'
import {build} from 'esbuild'
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..'),tmp=await mkdtemp(resolve(root,'tests/.auth-'))
try{
 await build({stdin:{contents:`import React from 'react';import {renderToStaticMarkup} from 'react-dom/server';import {MemoryRouter} from 'react-router-dom';import AuthPanel from './src/AuthPanel.jsx';export {discoveryProducts} from './src/EmptyCollection.jsx';export const render=path=>renderToStaticMarkup(<MemoryRouter initialEntries={[path]}><AuthPanel supabase={null}/></MemoryRouter>);`,resolveDir:root,loader:'jsx'},outfile:resolve(tmp,'render.mjs'),bundle:true,platform:'node',format:'esm',packages:'external',define:{'import.meta.env':'{}'},loader:{'.css':'empty'},logLevel:'silent'})
 const {render,discoveryProducts}=await import(pathToFileURL(resolve(tmp,'render.mjs')))
 for(const [path,scene,title] of [['/login','living','Welcome back.'],['/register','dining','Create your account.'],['/forgot-password','bathroom','Forgot your password?'],['/reset-password','bathroom','Create a new password.']]){
  const html=render(path);assert(html.includes(title));assert(html.includes(`/auth-rooms/${scene}-outline.webp`));assert(html.includes(`/auth-rooms/${scene}-finished.webp`));assert(html.includes('role="slider"'));assert(html.includes('aria-valuenow="50"'));assert(!html.includes('readOnly'));assert(!html.includes('<iframe'));assert(html.includes('required=""'))
  assert(!html.includes('Phone number'));assert(!html.includes('auth-channel'));assert(!html.includes('Facebook'));if(path!=='/reset-password'){assert(html.includes('Email address'));assert(html.includes('type="email"'))}if(path==='/login')assert(html.includes('autoComplete="username"'))
  if(path==='/register')assert(html.includes('Confirm password'))
  if(path==='/forgot-password'){assert(html.includes('Send reset link'));assert(!html.includes('id="password"'))}
  if(path==='/reset-password'){assert(html.includes('disabled=""'));assert(html.includes('Open the reset link sent to your email.'))}
 }
 const product=(id,type,extra={})=>({id,product_type:type,image:'/sample.webp',price:10000,purchase_enabled:true,active:true,...extra})
 const items=[product(1,'sofa'),product(2,'sofa'),product(3,'lamp'),product(4,'table'),product(5,'chair'),product(6,'bed',{active:false}),product(7,'rug',{purchase_enabled:false})]
 assert.deepEqual(discoveryProducts(items).map(p=>p.id),[1,3,4,5])
 assert.equal(discoveryProducts(items,[2])[0].id,2)
 assert.deepEqual(discoveryProducts([items[5],items[6]]),[])
 assert(!discoveryProducts(items,[],[1,3,5]).some(p=>[1,3,5].includes(p.id)))
 const matching=[product(11,'chair',{mood:'Calm',rooms:['living-room']}),product(12,'lamp',{mood:'Warm',rooms:['living-room']}),product(13,'table',{mood:'Energetic',rooms:['dining-room']})]
 assert.equal(discoveryProducts(matching,[],[],[{mood:'Warm',rooms:['living-room'],product_type:'sofa'}])[0].id,12)
 assert.deepEqual(discoveryProducts([product(20,'bed',{availability:'sold_out'})]),[])
 assert.equal(new Set(discoveryProducts(items).map(p=>p.id)).size,discoveryProducts(items).length)
 console.log('Passed: real writable auth fields and route-specific scenes, reset requires recovery; suggestions exclude hidden/unavailable products and prioritise saved pieces.')
}finally{await rm(tmp,{recursive:true,force:true})}
