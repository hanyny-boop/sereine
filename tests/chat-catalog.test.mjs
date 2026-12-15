import test from 'node:test'
import assert from 'node:assert/strict'
import {parseFilters,catalogueResult} from '../supabase/functions/chat-catalog/catalog.js'
const now=Date.parse('2026-12-08T00:00:00Z')
const promo={id:'test',enabled:true,percent:10,startsAt:'2026-12-07T00:00:00Z',endsAt:'2027-01-07T00:00:00Z',productIds:[900001]}
const lamp={id:900001,slug:'test-lamp',sku:'TEST',name:'Test Table Lamp',active:true,catalog_source:'sereine-admin',price:3200000,price_status:'confirmed',purchase_enabled:true,category:'Lighting',product_type:'table-lamp',room:'bedroom',compatible_rooms:['bedroom'],mood:'Calm',colors:['Black'],specifications_confirmed:false,material:'Unverified material',dimensions:'Unverified size',quantity:100,private_note:'DO NOT DISCLOSE'}
const search=(rows,query='',date=now,availability=[])=>catalogueResult(rows,availability,promo,parseFilters(query),date)
test('live discounted price is used for budget filtering; end time excludes expired sale',()=>{
 const found=search([lamp],'type=table-lamp&room=bedroom&max_price=3000000')
 assert.equal(found.total_matches,1);assert.equal(found.products[0].price_vnd,2880000);assert.equal(found.products[0].saving_vnd,320000)
 assert.equal(search([lamp],'max_price=3000000',Date.parse(promo.endsAt)).total_matches,0)
})
test('hidden, legacy and unselected catalog products cannot leak',()=>{
 assert.equal(search([{...lamp,active:false},{...lamp,catalog_source:'legacy'},{...lamp,catalog_source:'moods-2026',id:900999}]).total_matches,0)
})
test('private fields and exact stock are excluded, only confirmed specifications are exposed',()=>{
 const p=search([lamp]).products[0]
 for(const field of ['quantity','private_note','id'])assert.equal(Object.hasOwn(p,field),false)
 assert.equal(p.confirmed_dimensions,null);assert.equal(p.confirmed_material,null);assert.equal(p.availability,'checked_before_payment')
 assert.equal(search([{...lamp,specifications_confirmed:true,material:'Details on request',dimensions:'120 cm'}]).products[0].confirmed_dimensions,'120 cm')
 assert.equal(search([{...lamp,specifications_confirmed:true,material:'Details on request'}]).products[0].confirmed_material,null)
 assert.equal(search([lamp],'',now,[{product_id:lamp.id,availability:'sold_out'}]).products[0].availability,'unavailable')
})
test('colour, room, type and multiple filters intersect and preserve the shop link',()=>{
 const result=search([lamp],'type=table-lamp&type=floor-lamp&room=bedroom&color=black')
 assert.equal(result.total_matches,1);assert.equal(result.shop_url,'https://sereine-bc0ac.web.app/shop?type=table-lamp&type=floor-lamp&room=bedroom&color=black')
 const empty=search([lamp],'type=sofa&color=black');assert.equal(empty.total_matches,0);assert.deepEqual(empty.products,[]);assert.ok(empty.shop_url.endsWith('type=sofa&color=black'))
})
test('bounded response and correct sorted prices',()=>{
 const result=search(Array.from({length:7},(_,i)=>({...lamp,id:900100+i,price:700000-i*10000})),'sort=price_asc')
 assert.equal(result.products.length,3);assert.equal(result.total_matches,7);assert.deepEqual(result.products.map(p=>p.price_vnd),[640000,650000,660000])
})
test('invalid/private queries are rejected instead of silently broadening filters',()=>{
 for(const query of ['order_id=1','email=test@example.com','type=invalid','room=unknown','max_price=3m','max_price=-1','min_price=10&max_price=9','q=<script>','https://evil.test/','q=a&q=b'])assert.throws(()=>parseFilters(query))
 assert.equal(search([lamp],'q=Test+Table+Lamp').total_matches,1)
})
