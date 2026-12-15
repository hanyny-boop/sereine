import {shippingParcels} from './shipping-rates.ts'
// All routes are fixed, read-only Staging APIs. Never accept a client-supplied URL or price.
const base='https://dev-online-gateway.ghn.vn/shiip/public-api/'
const positive=(x:unknown)=>Number.isSafeInteger(x)&&Number(x)>0
export function ghnClient(){
  const token=Deno.env.get('GHN_STAGING_TOKEN'),shop=Deno.env.get('GHN_STAGING_SHOP_ID')
  if(!token||!positive(Number(shop)))throw Error('NOT_CONFIGURED')

  async function call(path:string,body?:object){
   const res=await fetch(base+path,{method:body?'POST':'GET',redirect:'error',
    headers:{Token:token!,ShopId:shop!,'Content-Type':'application/json'},
    body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(8000)})
   if(!res.ok)throw Error('GHN')
   const result=await res.json()
   if(result.code!==200||!result.data)throw Error('GHN')
   return result.data
  }
  return call
}
export async function stagingFee(db:any,lines:{product_id:number,quantity:number}[],p:{ward:number|null,address:string}){
  if(!positive(p.ward)||typeof p.address!=='string'||p.address.trim().length<12||p.address.length>300)throw Error('INVALID_ADDRESS')
  const call=ghnClient()
  const items=await shippingParcels(db,lines)
  const weight=items.reduce((n,i)=>n+i.weight*i.quantity,0)
  const heavy=weight>=20000||items.length>1||items[0].quantity>1
  const {length,width,height}=items[0]
  const origin=Deno.env.get('GHN_STAGING_PICK_ADDRESS')?.trim()
  const ward=Number(Deno.env.get('GHN_STAGING_PICK_WARD_ID'))
  if((origin||ward)&&(!origin||!positive(ward)))throw Error('INVALID_PICKUP')
  const pickup=origin?{is_new_from_address:true,from_address_v2:origin,from_ward_id_v2:ward}:{}
  const fee=await call('v2/shipping-order/fee',{...pickup,is_new_to_address:true,to_ward_id_v2:p.ward,to_address_v2:p.address.trim(),
   service_type_id:heavy?5:2,weight,...(heavy?{items}:{length,width,height})})
  if(!Number.isSafeInteger(fee.total)||fee.total<0||fee.total>100000000)throw Error('Invalid fee')
  return fee.total
}
