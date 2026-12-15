import DeliveryQuote,{DeliveryAreas} from './DeliveryQuote'
import {shippingCarriers} from './shipping-carriers'
import {translate as uiText,useLanguage} from './i18n'
import {readPurchaseIntent,checkoutItems,selectedCart} from './purchase-selection'
import PhoneDetails from './PhoneDetails'
import CheckoutAddress from './CheckoutAddress'
import {emptyDeliveryAddress,formatDeliveryAddress,validateDeliveryAddress} from './checkout-address'
import React,{useEffect,useRef,useState} from 'react'
import {Link,useNavigate,useLocation} from 'react-router-dom'
import {ArrowRight} from 'lucide-react'
import {canBuy,vnd} from './catalog'
import {ProductImage,ProductLink} from './ProductPreview'
import {validateCustomer} from './commerce-utils'
import {OrderTotals,usePromotion} from './Promotions'
import {cartPricing} from './promotion-rules'
import useCheckoutPricing from './useCheckoutPricing'
import {checkoutRequest} from './checkout-api'
import {openSandboxCheckout} from './sandbox-checkout'
import {readCheckoutDraft,writeCheckoutDraft,checkoutRequestId} from './order-api'
import {useStoreConfig} from './StoreConfig'
export default function Checkout({app}){const language=useLanguage();
 const {products,cart,supabase,user,catalogLoading}=app,profile=user?.user_metadata||{},navigate=useNavigate(),formRef=useRef(null),sending=useRef(false)
 const location=useLocation(),purchaseId=new URLSearchParams(location.search).get('purchase')
 const intent=readPurchaseIntent(sessionStorage,purchaseId,user.id),selection=checkoutItems(intent,selectedCart(cart,app.excluded||[]))
 const {settings}=useStoreConfig()
 const [form,setForm]=useState(()=>{
  const draft=readCheckoutDraft(user.id,{
   name:profile.full_name||'',phone:profile.phone||user.phone||'',email:user.email||'',
   address:profile.address||'',note:'',region:'hcm',
  })
  return {...draft,deliveryAddress:{...emptyDeliveryAddress,...draft.deliveryAddress},shippingMethod:'delivery',paymentMethod:'sepay_sandbox'}
 })
 const [adminId,setAdminId]=useState(null)
 useEffect(()=>{let active=true;supabase.from('admin_users').select('user_id').eq('user_id',user.id).maybeSingle().then(({data})=>{if(active)setAdminId(data?.user_id||null)});return()=>{active=false}},[supabase,user.id])
 const [errors,setErrors]=useState({}),[error,setError]=useState(''),[busy,setBusy]=useState(false),[confirmed,setConfirmed]=useState(false),[closedRequest,setClosedRequest]=useState(false)
 useEffect(()=>writeCheckoutDraft(user.id,form),[user.id,form])
 const items=Object.entries(selection).map(([id,quantity])=>({product_id:Number(id),quantity,product:products.find(p=>p.id===Number(id))})).filter(x=>canBuy(x.product))
 const special=items.filter(x=>[100092,100061,100051].includes(x.product_id)&&Number(x.product.price)===1000)
 const trial=special.length>0&&special.length===items.length
 const real=!trial&&form.paymentMethod==='sepay_live'
 const {config,now}=usePromotion(),localPricing=cartPricing(items,config,now)
 const [ghnWard,setGhnWard]=useState(null),[carrier,setCarrier]=useState(null)
 const domestic=form.region==='domestic',local=form.region==='hcm'
 const address=form.deliveryAddress
 const deliveryBase={method:form.shippingMethod,region:form.region}
 const rateInput={...deliveryBase,ward:ghnWard,address:formatDeliveryAddress(address,form.region),
  province:local?'TP. Hồ Chí Minh':address.city,wardName:address.ward,district:address.district}
 const addressErrors=validateDeliveryAddress(address,form.region)
 const missing=addressErrors.street||addressErrors.city||addressErrors.ward||addressErrors.addressLength
 const ratesKey=JSON.stringify([rateInput,items.map(({product_id,quantity})=>[product_id,quantity])])
 const selectedCarrier=carrier?.key===ratesKey?carrier.code:null
 const selectedDemo=Boolean(selectedCarrier&&carrier.demo)
 const delivery=!real&&selectedCarrier&&selectedCarrier!=='store'?{...rateInput,carrier:selectedCarrier,...(selectedDemo?{demo:true}:{})}:deliveryBase
 const prices=useCheckoutPricing({supabase,userId:user.id,items,localPricing,delivery,paymentMethod:trial?'sepay_exam':form.paymentMethod})
 useEffect(()=>{if(!catalogLoading&&app.cartReady!==false&&!items.length&&!busy)navigate('/cart',{replace:true})},[catalogLoading,app.cartReady,items.length,busy,navigate])
 const update=(name,value)=>{setForm(f=>({...f,[name]:value}));setErrors(e=>({...e,[name]:undefined}));if(['shippingMethod','region','paymentMethod'].includes(name))setConfirmed(false)}
 function updateAddress(name,value){
  if(['ward','city'].includes(name))setGhnWard(null)
  setCarrier(null)
  setForm(previous=>({...previous,deliveryAddress:{...previous.deliveryAddress,[name]:value}}))
  setErrors(previous=>({...previous,[name]:undefined,addressLength:undefined}))
  setConfirmed(false)
 }
 function updateArea(city,ward,id){
  setGhnWard(id);setCarrier(null);setConfirmed(false)
  setForm(f=>({...f,deliveryAddress:{...f.deliveryAddress,city,ward,district:city===f.deliveryAddress.city?f.deliveryAddress.district:''}}))
 }
 function updateRegion(value){
  setGhnWard(null);setCarrier(null)
  if(domestic||value==='domestic')updateArea('','',null)
  setForm(f=>({...f,deliveryAddress:{...f.deliveryAddress,district:''}}))
  if(value==='international')update('paymentMethod','sepay_sandbox')
  update('region',value)
  setErrors(previous=>({...previous,street:undefined,unit:undefined,ward:undefined,city:undefined,postalCode:undefined,country:undefined,addressLength:undefined}))
 }
 async function submit(e){e.preventDefault();if(sending.current)return
  const customer={name:form.name,phone:form.phone,email:form.email,address:form.shippingMethod==='pickup'?settings.pickup_address:formatDeliveryAddress(form.deliveryAddress,form.region),note:form.note,checkout_source:intent?.source||'cart'}
  const validation=validateCustomer(customer,form.region==='international')
  if(form.shippingMethod==='delivery'){
   Object.assign(validation,validateDeliveryAddress(form.deliveryAddress,form.region))
   if(validation.address){
    validation.street ||= validation.address
    delete validation.address
   }
  }
  if(!confirmed)validation.confirmed='Please review and acknowledge your order details.'
  setErrors(validation);setError('');if(Object.keys(validation).length){requestAnimationFrame(()=>formRef.current?.querySelector('[aria-invalid="true"]')?.focus());return}
  if(!directDelivery){setError('Please contact the store for a delivery quote outside Ho Chi Minh City.');return}
  if(!payable){setError('Direct test payment is not available for this selection. Please review availability or contact the store.');return}
  if(!prices.ready){setError('Please review the current total before continuing.');return}
  if(trial&&!window.confirm((language==='vi'?'SePay sẽ thu tiền thật, gồm cả cước mô phỏng. Không giao hàng. Xác nhận thanh toán ':'Real payment including simulated shipping. No delivery. Confirm payment of ')+vnd(prices.pricing.finalTotal)+'?'))return
  sending.current=true;setBusy(true)
  try{const purchased=items.map(({product_id,quantity})=>({product_id,quantity})),payload={confirmReal:trial&&confirmed,customer,items:purchased,delivery,paymentMethod:trial?'sepay_exam':form.paymentMethod}
   const data=await checkoutRequest(supabase,{...payload,expectedFingerprint:prices.pricing.fingerprint,requestId:checkoutRequestId(user.id,payload)})
   if(data.code==='PRICE_CHANGED'){prices.changed(data.quote);setConfirmed(false);return}
   if(['cancelled','expired'].includes(data.orderState)){setClosedRequest(true);throw Error('Your previous checkout has closed. Start a new checkout below when you are ready.')}
   if(!data.orderId||!data.token)throw Error('Check your account orders before retrying this checkout.')
   const snapshot={...data,checkoutSource:intent?.source||'cart',items:purchased,customer};try{sessionStorage.setItem(`sereine:payment:${data.orderId}`,JSON.stringify(snapshot))}catch{}
   if(!real&&data.orderState==='awaiting_payment'){openSandboxCheckout(data,language,document,trial);return}
   navigate(`/payment-return?order_id=${encodeURIComponent(data.orderId)}&token=${encodeURIComponent(data.token)}`,{state:snapshot})
  }catch(err){
   if(selectedCarrier&&['GHN test rates are unavailable.','Selected carrier rate is unavailable.','Parcel measurements need confirmation.'].includes(err.message)){
    setConfirmed(false);prices.refresh()
   }
   setError(language==='vi'&&['GHN test rates are unavailable.','Selected carrier rate is unavailable.'].includes(err.message)?'Chưa xác nhận được cước. Vui lòng kiểm tra lại phí giao hàng.':err.message)
  }finally{sending.current=false;setBusy(false)}
 }
 function field(name,label,type='text',hint=''){
  const id=`checkout-${name}`,props={id,name,value:form[name],required:!['note','email'].includes(name),maxLength:name==='note'?1000:300,'aria-invalid':!!errors[name],'aria-describedby':`${id}-hint ${id}-error`,onChange:e=>update(name,e.target.value)}
  return <label htmlFor={id} className={name==='note'?'checkout-order-note':undefined}>{uiText(label)}{name==='note'?<textarea {...props} autoComplete="off" rows={2}/>:<input {...props} type={type} autoComplete={name==='name'?'name':name==='phone'?'tel':'email'}/>}<small id={`${id}-hint`} className="field-hint">{uiText(hint)}</small><span id={`${id}-error`} className="field-error">{uiText(errors[name])}</span></label>
 }
 const directDelivery=real?(local||domestic):form.shippingMethod==='delivery'&&((local&&(!selectedCarrier||selectedCarrier==='store'))||(selectedCarrier&&prices.pricing.shippingCarrier===selectedCarrier&&prices.pricing.directCheckout===true&&!prices.error))
 const payable=real?adminId===user.id&&directDelivery:directDelivery&&prices.pricing.directCheckout===true&&prices.pricing.readyToPay===true
 if(purchaseId&&!intent)return <main className="section page-start"><h1>{uiText("Checkout selection expired.")}</h1><p>{uiText("Please select your pieces again. Your bag is saved.")}</p><Link to="/cart">{uiText("Return to bag")}</Link></main>
 if(!catalogLoading&&special.length&&!trial)return <main className="section page-start"><h1 className="page-title">{language==='vi'?'Tách đơn thanh toán':'Separate your payments'}</h1><p>{language==='vi'?'Ba sản phẩm giá 1.000 ₫ dùng SePay thật. Hãy chọn riêng các sản phẩm này trong giỏ hàng vì các món khác dùng thanh toán mô phỏng.':'Select the 1,000 VND items separately in your bag. These use live SePay while the other items use simulated payments.'}</p><Link className="button dark" to="/cart">{uiText('Return to bag')}</Link></main>
 return <main className="section page-start commerce-checkout"><nav className="checkout-steps" aria-label={uiText("Checkout steps")}><Link to="/cart">{uiText("1. Bag")}</Link><span aria-current="step">{uiText("2. Delivery & payment")}</span><span>{uiText("3. Confirmation")}</span></nav><h1 className="page-title">{uiText("Your next ")}<em>{uiText("chapter.")}</em></h1><div className="checkout-layout"><form ref={formRef} className="checkout-form" onSubmit={submit} noValidate>
  <h2>{uiText("Contact details")}</h2><p>{uiText("Your entries stay saved in this tab if you go back or retry.")}</p>{uiText(field('name','Full name'))}<div className="form-row">{uiText(field('phone','Phone','tel',form.region==='international'?'Include your country code, e.g. +…':'Vietnamese phone number'))}{uiText(field('email','Receipt email (optional)','email','Suggested from your account. After payment, open your receipt and choose whether to email it.'))}</div>
  {form.shippingMethod==='pickup'
    ? <><h2>{uiText("Delivery")}</h2><p className="commerce-note">{uiText("Collection: ")}{uiText(settings.pickup_address)}</p></>
    : <CheckoutAddress fields={form.deliveryAddress} errors={errors} region={form.region}
        areaPicker={domestic&&<DeliveryAreas supabase={supabase} fields={address} onArea={updateArea} onChange={updateAddress}/>}
        onChange={updateAddress} onRegionChange={updateRegion} savedAddress={form.address}/>}

  {!trial&&adminId===user.id&&(local||domestic)&&<fieldset className="commerce-options"><legend>SePay · Admin</legend>
   <label className="checkbox-label"><input type="checkbox" checked={real} onChange={e=>{setCarrier(null);setError('');update('paymentMethod',e.target.checked?'sepay_live':'sepay_sandbox')}}/>
   {language==='vi'?'Dùng thanh toán thật sau khi duyệt đơn':'Use real payment after store review'}</label>
   {real&&<p>{language==='vi'?'Chưa thu tiền. Xác nhận tồn kho và phí giao hàng trong Admin, sau đó thanh toán ở Đơn hàng của tôi. Không gọi lấy hàng.':'No charge yet. Confirm inventory and delivery fees in Admin, then pay in My orders. No courier will be dispatched.'}</p>}</fieldset>}
  {!real&&(local||domestic)&&form.shippingMethod==='delivery'&&<DeliveryQuote trial={trial} key={ratesKey} supabase={supabase} items={items}
   delivery={rateInput} selected={selectedCarrier||(local?'store':null)} selectedDemo={selectedDemo}
   ready={rateInput.address.length>=12&&!missing}
   missing={missing?uiText(missing):language==='vi'?'Chọn tỉnh thành và phường xã để xem cước GHN.':'Select a province and ward to see GHN rates.'}
   onSelect={(code,demo)=>{setConfirmed(false);setError('');setCarrier({code,demo,key:ratesKey})}}/>}
  {selectedCarrier&&selectedCarrier!=='store'&&!directDelivery&&prices.loading&&<p role="status">{language==='vi'?'Đang xác nhận cước đã chọn…':'Verifying selected shipping fee…'}</p>}
  {selectedCarrier&&selectedCarrier!=='store'&&!directDelivery&&prices.error&&<div role="alert">
   <p>{language==='vi'?'Chưa xác nhận được cước đã chọn. Vui lòng thử lại hoặc chọn hãng khác.':'The selected rate could not be verified. Retry or select a different carrier.'}</p>
   <button type="button" onClick={prices.refresh}>{uiText('Retry verification')}</button>
  </div>}

  {settings.delivery_estimate&&<p>{uiText("Estimated delivery: ")}{uiText(settings.delivery_estimate)}</p>}{field('note','Order notes (optional)')}
  {directDelivery&&<>{trial&&<p className="commerce-note">{language==='vi'?'SePay · 1.000 ₫ mỗi sản phẩm, cộng cước đã chọn. Vận chuyển mô phỏng, không giao hàng.':'SePay · 1,000 VND per item plus the selected fee. Simulated shipping only.'}</p>}{!real&&!trial&&<><fieldset className="commerce-options"><legend>{uiText("Payment method")}</legend><label><input type="radio" name="payment" checked={form.paymentMethod==='sepay_sandbox'} onChange={()=>update('paymentMethod','sepay_sandbox')}/>{uiText(" SePay Sandbox · simulated bank transfer")}</label></fieldset><p className="payment-note">{uiText("Test store: no real payment or delivery is due. Live payments are disabled.")}</p></>}
  {!trial&&directDelivery&&prices.pricing.directCheckout&&prices.pricing.stockReady===false&&<p className="commerce-note">{uiText("You can proceed directly with this simulated payment. No real stock or delivery is promised by this test checkout.")}</p>}
  <label className="checkbox-label"><input type="checkbox" checked={confirmed} onChange={e=>{setConfirmed(e.target.checked);setErrors(previous=>({...previous,confirmed:undefined}))}} aria-invalid={!!errors.confirmed} aria-describedby="checkout-confirmed-error"/><span>{uiText("I have checked my details, the ")}<Link to="/delivery-returns">{uiText("delivery information")}</Link>{uiText(" and the ")}<Link to="/terms">{uiText("shopping information")}</Link>{trial?(language==='vi'?'. Tôi đồng ý thanh toán tiền thật, bao gồm cước đã chọn, và hiểu rằng không có giao hàng.':'. I agree to a real charge including the selected fee without delivery.'):real?(language==='vi'?'. Tôi hiểu đây là đơn thật, không tự động gọi giao hàng.':'. This is a real order without automatic dispatch.'):uiText(". I understand this is a test order.")}</span></label><span id="checkout-confirmed-error" className="field-error">{uiText(errors.confirmed)}</span>
  {prices.loading&&<p role="status">{uiText("Checking prices, offers and availability…")}</p>}{prices.error&&<div role="alert"><p>{uiText(prices.error)}</p><button type="button" onClick={prices.refresh}>{uiText("Retry verification")}</button></div>}{prices.needsReview&&!prices.loading&&<div className="commerce-note" role="alert"><strong>{uiText("Review the updated order summary.")}</strong><p>{uiText("Prices, availability or delivery options have changed. No new order has been placed.")}</p><button type="button" className="button" onClick={prices.accept}>{uiText("Accept updated summary")}</button></div>}{error&&<p role="alert" className="error">{uiText(error)}</p>}
  {closedRequest&&<button type="button" className="button" onClick={()=>{try{sessionStorage.removeItem(`sereine:checkout-request:${user.id}`)}catch{}setClosedRequest(false);setError('');prices.refresh()}}>{uiText("Start a new checkout")}</button>}<button className="button dark" disabled={busy||!prices.ready||!payable||closedRequest}>{trial?(language==='vi'?'Thanh toán · ':'Pay now · ')+vnd(prices.pricing.finalTotal??1000):real?(language==='vi'?'Gửi đơn chờ duyệt':'Submit for review'):uiText(busy?'Opening test payment…':'Continue to test payment')} <ArrowRight size={18}/></button>
 </>}
 {form.region==='international'&&<Link className="text-link" to="/contact#contact-form">{language==='vi'?'Liên hệ cửa hàng để nhận báo phí quốc tế':'Contact the store for international shipping'} ↗</Link>}
 </form><aside className="summary"><span className="eyebrow">{uiText("YOUR SELECTION")}</span><h2>{uiText("Order summary")}</h2><PhoneDetails title={uiText(`Your pieces (${items.length})`)}>{items.map(({product,quantity})=>{const line=prices.pricing.lines.find(l=>l.productId===product.id);return <div className="checkout-summary-item" key={product.id}><ProductLink className="checkout-summary-image" to={`/product/${product.slug}`}><ProductImage product={product}/></ProductLink><span className="checkout-summary-details"><ProductLink to={`/product/${product.slug}`}>{product.name}</ProductLink><small>{uiText("Quantity: ")}{uiText(quantity)}</small></span><strong>{uiText(vnd((line?.price??product.price)*quantity))}</strong></div>})}</PhoneDetails><OrderTotals pricing={domestic&&prices.error?localPricing:prices.pricing}/>
 {shippingCarriers[selectedCarrier]&&directDelivery&&<small>{language==='vi'?`Tổng đã gồm phí giao hàng thử nghiệm của ${shippingCarriers[selectedCarrier]}.`:`Total includes ${shippingCarriers[selectedCarrier]} test shipping.`}</small>}<Link className="text-link" to="/cart">{uiText("Edit your bag")}</Link></aside></div></main>
}
