import {translate as uiText,useLanguage,localeTag} from './i18n'
import React,{useId,useState} from 'react'
import {colorOptions,materialOptions} from './product-attributes'
import './product-attributes.css'
import {Link} from 'react-router-dom'
import {canBuy,vnd,rooms} from './catalog'
import {useStoreConfig} from './StoreConfig'
import ContactPage from './ContactPage'
import {SHIPPING_NOTE} from './commerce-utils'

export function ProductFacts({product:p}) {
  const vi=useLanguage()==='vi'
  const approx=<small>{vi?'Ước tính':'Approx.'}</small>
  const kg=g=>new Intl.NumberFormat(localeTag(),{maximumFractionDigits:3}).format(g/1000)+' kg'
  const parcel=[p.package_cm_l,p.package_cm_w,p.package_cm_h]
  const size=vi?p.estimated_dimensions?.replace('Fixture:', 'Thân đèn:').replace('Shade:', 'Chao đèn:').replace(/([WLDHØ]) (?=\d)/g,(_,key)=>({W:'rộng ',L:'dài ',D:'sâu ',H:'cao ',Ø:'đường kính '})[key]).replace(/^./,c=>c.toUpperCase()):p.estimated_dimensions
  const known=value=>Boolean(value?.trim()&&!/details on request|not yet confirmed|not confirmed/i.test(value))
  const dimensions=p.specifications_confirmed&&known(p.dimensions),material=p.specifications_confirmed&&known(p.material)
  const roomNames=(p.rooms||[]).map(slug=>rooms.find(room=>room.slug===slug)?.name).filter(Boolean)
  return <section className="product-facts" aria-label={uiText("Product information")}>
    <dl>
      {known(p.appearance)&&<div><dt>{uiText("Design ")}<small>{uiText("As pictured")}</small></dt><dd>{uiText(p.appearance)}</dd></div>}
      {roomNames.length>0&&<div><dt>{uiText("Room")}</dt><dd>{uiText(roomNames.join(' · '))}</dd></div>}
      {(dimensions||known(p.estimated_dimensions))&&<div><dt>{vi?'Kích thước':'Dimensions'}{!dimensions&&approx}</dt><dd>{dimensions?p.dimensions:size}</dd></div>}
      {p.estimated_weight_g>0&&<div><dt>{vi?'Khối lượng tịnh':'Net weight'}{approx}</dt><dd>{kg(p.estimated_weight_g)}</dd></div>}
      {p.package_g>0&&parcel.every(n=>n>0)&&<div><dt>{vi?'Sau đóng gói':'Packed size & weight'}{p.package_estimated&&approx}</dt><dd>{parcel.join(' × ')} cm · {kg(p.package_g)}<br/><small>{vi?'Dài × rộng × cao':'Length × width × height'}</small></dd></div>}
      {p.colors?.length>0&&<div><dt>{uiText("Colour ")}<small>{uiText("As pictured")}</small></dt><dd className="product-color-values">{p.colors.map((c,i)=><span key={c}>{colorOptions.find(x=>x.id===p.colorGroups?.[i])&&<i className="product-color-swatch" style={{background:colorOptions.find(x=>x.id===p.colorGroups[i]).swatch}} aria-hidden="true"/>}{uiText(c)}</span>)}</dd></div>}
      {material?<div><dt>{uiText("Material")}</dt><dd>{uiText(p.material)}</dd></div>:p.materialGroups?.length>0&&<div><dt>{uiText("Material & finish ")}<small>{uiText("As pictured")}</small></dt><dd>{uiText(p.materialGroups.map(id=>materialOptions.find(m=>m.id===id)?.label).filter(Boolean).join(' · '))}</dd></div>}
      <div><dt>{uiText("Availability")}</dt><dd>{uiText(!canBuy(p)?'Currently unavailable':p.availability==='available'?'Available to order':'Checked before payment')}</dd></div>
      {known(p.delivery_estimate)&&<div><dt>{uiText("Delivery estimate")}</dt><dd>{uiText(p.delivery_estimate)}</dd></div>}
      {p.care&&<div><dt>{uiText("Care")}</dt><dd>{uiText(p.care)}</dd></div>}
    </dl>
    {(!dimensions||!material)&&<p className="specification-note">{!dimensions&&known(p.estimated_dimensions)&&<>{uiText("Approximate sizes are for space planning. ")}</>}{uiText("Need exact ")}{uiText((!dimensions&&!material)?'dimensions or material details':!dimensions?'dimensions':'material details')}? <Link to={`/contact?product=${encodeURIComponent(p.name)}`}>{uiText("Ask about this piece ↗")}</Link></p>}
  </section>
}

export function Newsletter({supabase,showHeading=true}) {useLanguage();
  const emailId=useId(),feedbackId=useId()
  const [email,setEmail]=useState(''),[busy,setBusy]=useState(false),[message,setMessage]=useState(''),[error,setError]=useState(false)
  async function subscribe(e) {
    e.preventDefault();if(busy)return;setBusy(true);setError(false);setMessage('')
    try {
      if(!supabase)throw Error('Newsletter signup is currently unavailable. Please try again later.')
      const {error:failure}=await supabase.rpc('subscribe_newsletter',{subscriber_email:email.trim().toLowerCase()})
      if(failure)throw Error('We could not save your subscription. Please try again later.')
      setMessage('Thank you. Your newsletter preference has been saved.');setEmail('')
    }catch(e){setError(true);setMessage(e.message)}finally{setBusy(false)}
  }
  return <div className="newsletter">{showHeading&&<h3>{uiText("Join Our Newsletter")}</h3>}<p>{uiText("New arrivals, mood stories and quiet inspiration.")}</p>
    <form onSubmit={subscribe} aria-busy={busy}><label className="sr-only" htmlFor={emailId}>{uiText("Email for newsletter")}</label><input id={emailId} type="email" disabled={busy} aria-describedby={feedbackId} aria-invalid={error||undefined} autoComplete="email" placeholder={uiText("Your email address")} required maxLength={254} value={email} onChange={e=>setEmail(e.target.value)}/><button disabled={busy}>{uiText(busy?'Saving…':'Subscribe')}</button></form>
    <small>{uiText("By subscribing, you ask to receive Sereine updates. ")}<Link to="/privacy">{uiText("How we use your data")}</Link></small>
    <p id={feedbackId} role={error?'alert':'status'}>{message&&uiText(message)}</p>
  </div>
}

export {default as ProfileAndOrders} from './AccountDashboard'

const information={
  '/delivery-returns':{title:'Delivery & returns.',intro:'Know what is included before you order.',sections:[
    ['Shipping costs',SHIPPING_NOTE],
    ['Timing and access','Delivery estimates appear only when the store has confirmed them. Include building access, lift availability and assembly needs in your order notes. Collection is offered only when a verified collection address has been configured.'],
    ['Product details','Approximate dimensions help with space planning. Colour and finish descriptions follow the product photos; supplier-confirmed specifications take priority when available. Confirm exact fit and material composition before a real purchase. Room previews are not to scale.'],
    ['Returns and damaged items','A confirmed return window, return address and refund conditions have not yet been supplied for this collection. Obtain these details from the store before purchase. Keep your order reference and photos if an item arrives damaged.'],
    ['Payment confirmation','Checkout currently uses SePay Sandbox. Payment and any enabled COD option are simulations; test orders do not arrange real payment or delivery. Payment status and delivery status are shown separately in your account.']
  ]},
  '/privacy':{title:'Your privacy.',intro:'How this website uses information you provide.',sections:[
    ['Account and orders','Email addresses, verification codes and account credentials are processed through Supabase authentication. If you choose Google sign-in when available, Google shares your basic profile and email address for authentication. Delivery details and order items are stored to support your orders. You can update your profile from your account.'],
    ['Your saved choices','When signed in, your wishlist is saved to your account and loaded when you sign in on another device. Guest favourites are stored in this browser. Shopping bags are saved separately for each account in this browser and are not shared when you switch accounts. Checkout and contact drafts are kept in this tab’s session storage so a validation error or return visit does not erase your text. Guest favourites stay separate from account wishlists. Uploaded room photos are used locally in your browser and are not uploaded by the room designer.'],
    ['Newsletter','If you subscribe, your email and consent time are saved for Sereine updates. Signing up does not itself send a marketing email.'],
    ['Payment data','SePay Sandbox processes simulated checkout transactions. The site stores an order reference and verified payment status, not bank passwords or card details. A real-payment mode is not enabled. You may supply an optional receipt email at checkout; the payment receipt is queued for that address after server verification when email delivery is configured. The configured email provider (Resend) processes the recipient address and the receipt content, including customer name, order items and amounts, to send that message.'],
    ['After-sales requests','Return, refund, exchange and warranty requests keep your description, store replies, timestamps and the policy revision in use when submitted. Only the account owner and authorized administrators can view these records.'],
    ['Chatling support', 'Our website chat is provided by Chatling. Messages you enter in this widget are processed by Chatling and its AI service providers so the assistant and store can respond. Chatling may retain conversation history in your browser; this history is separate from your SEREINE account. We do not automatically send your SEREINE account, cart or order details to Chatling. Do not enter passwords, payment credentials or unnecessary sensitive information. You can also contact the store through Contact & FAQ.'],
    ['Contact information','General enquiries can be sent without an account. Keep the private reply link secure: anyone who has it can read that guest conversation. We store the enquiry, reply, timestamps and a hashed network identifier used to limit abuse. No email notification is sent. Use Contact & FAQ from your account for private order or privacy requests. Messages and the store’s replies are private to you and administrators. A retention schedule and verified business contact details are awaiting confirmation; do not include unnecessary sensitive information.']
  ]},
  '/terms':{title:'Shopping information.',intro:'A few things to check before choosing your piece.',sections:[
    ['Images and room previews','Mood room scenes are styled visualisations based on the listed catalogue pieces. Select a numbered point to see the original product photograph and details. Unlisted architecture, bedding and styling accessories are not included. Room previews do not show measured scale or guaranteed colours.'],
    ['Prices and availability','Prices are displayed in VND. The server rechecks product prices and purchase availability when creating an order. Delivery within Ho Chi Minh City is free. Other destinations require a confirmed carrier fee; the full total is presented for your approval before payment. No product price quote is required.'],
    ['Your order','Check your contact details and delivery address before proceeding. Test orders for Ho Chi Minh City go directly to sandbox payment. For other destinations, contact the store for a delivery quote first. A pending payment is not a payment confirmation. You have 30 minutes from when payment becomes available. If payment is not completed by the displayed deadline, the order is automatically cancelled and reserved stock is released. Keep your order reference when asking about an order.'],
    ['Changes and cancellation','Your order details show the actions currently available. While awaiting store confirmation, you can use the available Cancel order action on the payment page or My orders. Once the store confirms an order, customer cancellation is unavailable. Contact customer care about an exceptional issue. If approved, cancellation and refund are tracked separately: a real payment remains Awaiting refund until the store records a confirmed refund. Sandbox orders do not require a real refund. For dispatched orders, contact the store about returns. Eligible address changes are requests for store approval. Address changes after dispatch are not available. Each approved or declined request is recorded in the order history.'],
    ['Delivery and returns','Review the delivery and returns page and obtain any unconfirmed specifications, timing or return conditions before payment.']
  ]}
}
export function InformationPage({path,supabase,user}){useLanguage();
  if(path==='/contact')return <ContactPage supabase={supabase} user={user}/>
  const page=information[path]
  return <main className="section page-start information-page"><span className="eyebrow">{uiText("SEREINE / CUSTOMER CARE")}</span><h1 className="page-title">{uiText(page.title)}</h1><p className="information-intro">{uiText(page.intro)}</p><nav><Link to="/care-policy">{uiText("Returns, refunds & warranty")}</Link><Link to="/delivery-returns">{uiText("Delivery & returns")}</Link><Link to="/privacy">{uiText("Privacy")}</Link><Link to="/terms">{uiText("Shopping information")}</Link><Link to="/contact">{uiText("Contact & FAQ")}</Link></nav>{page.sections.map(([title,text])=><section key={title}><h2>{uiText(title)}</h2><p>{uiText(text)}</p></section>)}<Link className="button dark" to="/shop">{uiText("Back to the shop")}</Link></main>
}
