import {createClient} from 'npm:@supabase/supabase-js@2'
export const dbClient=()=>createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
const allowed=new Set(['https://sereine-bc0ac.web.app','https://sereine-bc0ac.firebaseapp.com','http://127.0.0.1:4193','http://127.0.0.1:4194','http://127.0.0.1:4192','http://localhost:5173',...(Deno.env.get('SITE_ORIGIN')||'').split(',').filter(Boolean)])
export function responses(req:Request){
 const origin=req.headers.get('Origin');const headers={'Access-Control-Allow-Origin':origin&&allowed.has(origin)?origin:'https://sereine-bc0ac.web.app','Access-Control-Allow-Headers':'authorization, x-client-info, apikey, content-type','Access-Control-Allow-Methods':'POST, GET, OPTIONS','Vary':'Origin','Content-Type':'application/json','Cache-Control':'no-store'}
 const json=(value:unknown,status=200)=>new Response(JSON.stringify(value),{status,headers})
 return {json,preflight:origin&&!allowed.has(origin)?json({error:'Origin not allowed'},403):req.method==='OPTIONS'?json({}):null}
}
export async function actor(db:any,req:Request){const token=req.headers.get('Authorization')?.replace(/^Bearer\s+/i,'');if(!token)return null;const {data,error}=await db.auth.getUser(token);return error?null:data.user}
const errors:Record<string,string>={
 DUPLICATE_REFUND_REFERENCE:'This refund reference has already been recorded.',INVALID_REFUND_ACCOUNT:'Check the bank and account holder.',
 CONTACT_FOR_DELIVERY:'Direct test payment is available for Ho Chi Minh City only. Please contact the store for a delivery quote for other destinations.',
 STOCK_CHANGED:'One or more pieces are no longer available in the requested quantity. Please edit your bag or try again later.',
 REQUEST_CONFLICT:'This checkout request has changed. Review your account orders before placing another order.',
 TOO_MANY_OPEN_ORDERS:'You have several open orders. Please review or cancel them in your account before placing another.',
 INVENTORY_CHANGED:'Stock was updated by another session. Reload before saving.',BELOW_RESERVED_STOCK:'The new stock cannot be lower than quantities reserved by open orders.',
 CANCELLATION_PENDING:'Resolve the pending cancellation request before updating delivery.',
 USE_AFTER_SALES_CASE:'This order has an after-sales case. Record the refund in Commerce → After-sales.',REFUND_NOT_PENDING:'This order is not awaiting a real refund.',REFUND_CONFIRMATION_REQUIRED:'Confirm the completed refund and enter its transaction reference.',
 ORDER_ALREADY_CONFIRMED:'The store has already confirmed this order. It can no longer be cancelled.',
 ORDER_CHANGED:'This order has changed. Refresh and review its latest details.',ORDER_LOCKED:'This action is no longer available for the current order status.',ORDER_NOT_READY:'The store must confirm availability and shipping first.',
 PAYMENT_REQUIRED:'Payment must be verified before fulfilment, except a confirmed COD test order.',
 CONFIRM_BEFORE_SHIPPING:'Confirm and prepare the order before marking it shipped.',SHIP_BEFORE_DELIVERY:'Mark the order shipped before marking it delivered.',
 CONFIRM_DELIVERY_FEE_UNCHANGED:'Confirm the new address is in the same delivery area and the delivery fee is unchanged.',
 HCM_DELIVERY_IS_FREE:'Delivery within Ho Chi Minh City is free.',CARRIER_REQUIRED:'Enter the carrier used to confirm this delivery fee.',SHIPPING_FEE_REQUIRED:'Enter the confirmed delivery fee.',
 PAYMENT_METHOD_UNAVAILABLE:'This payment method is not enabled.',PICKUP_UNAVAILABLE:'Collection is not available yet.',PICKUP_ADDRESS_REQUIRED:'Enter the confirmed collection address first.',
 ADDRESS_REQUIRED:'Enter a complete address (12–300 characters).',REASON_REQUIRED:'Please enter a reason.',CONFIG_CHANGED:'This configuration changed. Reload before saving.',INVALID_PROMOTION:'Check the selected products and promotion dates.',
 LEGACY_ORDER_CONTACT_STORE:'This older order needs an administrator to review the change.',ORDER_NOT_FOUND:'Order not found.',COD_NOT_READY:'COD collection can only be recorded after delivery of a confirmed COD test order.'}
export function commerceError(error:any){const code=String(error?.message||'').trim();return {code,error:errors[code]||'The request could not be completed. Your details are kept. Please refresh and try again.'}}
export function validCustomer(c:any,international=false){
 if(!c||typeof c!=='object')return 'Enter your contact details.'
 for(const key of ['name','phone','email','address'])if(typeof c[key]!=='string'||c[key].length>300)return `Check your ${key}.`
 if(c.name.trim().length<2)return 'Enter your full name.'
 if(!(international?/^\+[1-9]\d{6,14}$/:/^(?:0|\+84)[1-9]\d{8}$/).test(c.phone.replace(/[\s().-]/g,'')))return international?'Enter an international phone number with country code.':'Enter a valid Vietnamese phone number.'
 if(c.email.trim()&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c.email.trim()))return 'Enter a valid email address.'
 if(c.address.trim().length<12)return 'Enter a complete delivery address.'
 if(c.note&&String(c.note).length>1000)return 'Keep order notes under 1,000 characters.'
 return null
}
export function orderItems(input:any){
 if(!Array.isArray(input)||!input.length||input.length>30)throw Error('Invalid order items')
 const quantities=new Map<number,number>()
 for(const item of input){const id=Number(item.product_id),q=Number(item.quantity);if(!Number.isSafeInteger(id)||id<1||!Number.isInteger(q)||q<1||q>99)throw Error('Invalid order items');quantities.set(id,(quantities.get(id)||0)+q)}
 if([...quantities.values()].some(q=>q>99))throw Error('Invalid quantity')
 return [...quantities].sort((a,b)=>a[0]-b[0]).map(([product_id,quantity])=>({product_id,quantity}))
}
