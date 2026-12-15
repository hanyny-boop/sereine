// Sandbox fee lookups only. Requests never book a carrier or collect COD.
export const carrierNames = ['ghn', 'ghtk', 'ahamove'] as const
export type Carrier = typeof carrierNames[number]
type Line = {product_id:number, quantity:number}
type Parcel = {name:string, quantity:number, weight:number, length:number, width:number, height:number}
const positive = (n:unknown):n is number => typeof n==='number' && Number.isSafeInteger(n) && n>0
const env = (key:string) => Deno.env.get(key)?.trim() || ''

export async function shippingParcels(db:any, lines:Line[]):Promise<Parcel[]> {
 const {data,error}=await db.from('products').select('id,package_g,package_cm_l,package_cm_w,package_cm_h')
  .eq('active',true).eq('purchase_enabled',true).in('id',lines.map(line=>line.product_id))
 if(error)throw error
 return lines.map(line=>{
  const product=data?.find((row:any)=>row.id===line.product_id)
  if(!product||![product.package_g,product.package_cm_l,product.package_cm_w,product.package_cm_h].every(positive))throw Error('PACKING_REQUIRED')
  return {name:'SKU '+line.product_id,quantity:line.quantity,weight:product.package_g,
   length:product.package_cm_l,width:product.package_cm_w,height:product.package_cm_h}
 })
}

export function checkedFee(fee:unknown):number {
 if(typeof fee!=='number'||!Number.isSafeInteger(fee)||fee<0||fee>100000000)throw Error('RATE_UNAVAILABLE')
 return fee
}

async function postRate(url:string, headers:Record<string,string>, body:object) {
 const response=await fetch(url,{method:'POST',redirect:'error',signal:AbortSignal.timeout(8000),
  headers:{'Content-Type':'application/json',...headers},body:JSON.stringify(body)})
 if(!response.ok)throw Error('RATE_UNAVAILABLE')
 return response.json()
}

export function shippingInput(input:any) {
 const text=(value:unknown,max:number)=>typeof value==='string'&&value.trim().length<=max?value.trim():''
 const address=text(input.address,300)
 if(address.length<12)throw Error('INVALID_ADDRESS')
 return {address,ward:positive(input.ward)?input.ward:null,wardName:text(input.wardName,120),
  province:text(input.province,120),district:text(input.district,120)}
}

export async function ghtkRate(parcels:Parcel[], destination:ReturnType<typeof shippingInput>, value:number) {
 const token=env('GHTK_STAGING_TOKEN'), partner=env('GHTK_STAGING_PARTNER_CODE')
 const pick_province=env('GHTK_STAGING_PICK_PROVINCE'),pick_district=env('GHTK_STAGING_PICK_DISTRICT')
 if(!token||!partner||!pick_province||!pick_district||!destination.province||!destination.district)throw Error('RATE_UNAVAILABLE')
 const result=await postRate('https://services-staging.ghtklab.com/services/shipment/3pl/fee',
  {Token:token,'X-Client-Source':partner},
  {pick_province,pick_district,pick_ward:env('GHTK_STAGING_PICK_WARD'),pick_address:env('GHTK_STAGING_PICK_ADDRESS'),
   customer_province:destination.province,customer_district:destination.district,
   customer_ward:destination.wardName,customer_address:destination.address,
   value,products:parcels.map(parcel=>({...parcel,weight:parcel.weight/1000}))})
 if(result.success!==true||result.data?.delivery===false)throw Error('RATE_UNAVAILABLE')
 return checkedFee(result.data?.total_value)
}

export async function ahamoveRate(parcels:Parcel[], destination:ReturnType<typeof shippingInput>) {
 const token=env('AHAMOVE_STAGING_TOKEN'),pickup=env('AHAMOVE_STAGING_PICK_ADDRESS'),phone=env('AHAMOVE_STAGING_TEST_PHONE')
 const service=env('AHAMOVE_STAGING_TRUCK_SERVICE')
 const maxWeight=Number(env('AHAMOVE_STAGING_TRUCK_MAX_G'))
 const size=env('AHAMOVE_STAGING_TRUCK_MAX_CM').split(',').map(Number).sort((a,b)=>a-b)
 if(!token||!pickup||!phone||!/^SGN-(TRUCK|VAN)-[0-9]+$/.test(service)||!positive(maxWeight)||
    size.length!==3||!size.every(positive)||parcels.reduce((sum,p)=>sum+p.weight*p.quantity,0)>maxWeight||
    parcels.reduce((sum,p)=>sum+p.length*p.width*p.height*p.quantity,0)>size[0]*size[1]*size[2]||
    parcels.some(p=>[p.length,p.width,p.height].sort((a,b)=>a-b).some((n,i)=>n>size[i])))throw Error('RATE_UNAVAILABLE')
 const result=await postRate('https://partner-apistg.ahamove.com/v3/orders/estimates',{Authorization:'Bearer '+token},
  {order_time:0,payment_method:'CASH',services:[{_id:service,requests:[]}],
   path:[{address:pickup,name:'SEREINE QA',mobile:phone},{address:destination.address,name:'SEREINE QA',mobile:phone,cod:0}],
   package_detail:parcels.flatMap(p=>Array.from({length:p.quantity},()=>({
    weight:p.weight/1000,length:p.length,width:p.width,height:p.height,description:p.name
   })))})
 if(!Array.isArray(result))throw Error('RATE_UNAVAILABLE')
 return checkedFee(result.find(row=>row.service_id===service)?.data?.total_price)
}
