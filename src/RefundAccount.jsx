import React,{useState} from 'react'
import {useLanguage} from './i18n'
import {vnd} from './catalog'
import './refund-account.css'

export function RefundAccount({total,disabled}){
 const vi=useLanguage()==='vi'
 return <fieldset className="refund-account" disabled={disabled}>
  <legend>{vi?'Tài khoản nhận tiền':'Refund account'} · {vnd(total)}</legend>
  <p>{vi?'Số tiền gồm cả phí giao hàng đã trả. Vui lòng dùng tài khoản đã chuyển tiền. SEREINE không yêu cầu số thẻ, mật khẩu hay OTP.':'Includes any delivery fee paid. Use the original paying account. Never enter a card number, password or OTP.'}</p>
  <label>{vi?'Ngân hàng':'Bank'}<input autoComplete="off" name="bank" required minLength={2} maxLength={80} placeholder="MB, Vietcombank…"/></label>
  <label>{vi?'Số tài khoản':'Account number'}<input autoComplete="off" name="number" required type="text" inputMode="numeric" pattern="[0-9]{4,20}" maxLength={20} title={vi?'Nhập từ 4 đến 20 chữ số, không có khoảng trắng':'Enter 4 to 20 digits without spaces'}/></label>
  <label>{vi?'Tên chủ tài khoản':'Account holder'}<input autoComplete="off" name="holder" required minLength={2} maxLength={100}/></label>
  <label className="refund-consent"><input type="checkbox" name="verified" required/>{vi?'Tôi đã kiểm tra thông tin và đồng ý để SEREINE sử dụng tài khoản này cho lần hoàn tiền này.':'I checked these details and agree to their use for this refund.'}</label>
 </fieldset>
}

export function AdminRefundAccount({supabase,order}){
 const vi=useLanguage()==='vi'
 const [account,setAccount]=useState(null),[busy,setBusy]=useState(false),[message,setMessage]=useState('')
 async function reveal(){
  if(account){setAccount(null);return}
  setBusy(true);setMessage('')
  try{
   const {data,error}=await supabase.rpc('read_refund_destination',{p_order:order.id})
   if(error)throw error
   if(!data)setMessage(vi?'Chưa có thông tin hoặc đơn đã thay đổi. Kiểm tra lại trước khi chuyển tiền.':'No details available or order changed. Check before transferring.')
   else setAccount(data)
  }catch{setMessage(vi?'Không tải được thông tin. Vui lòng thử lại.':'Could not load account details. Try again.')}
  finally{setBusy(false)}
 }
 return <div className="refund-transfer">
  <p>{vi?'Đối chiếu tài khoản với giao dịch gốc. Kiểm tra lịch sử ngân hàng để tránh chuyển hai lần. Chuyển khoản thủ công rồi nhập mã giao dịch bên dưới.':'Match the account to the original payment and check for previous refunds. Transfer through your bank, then enter the transaction reference below.'}</p>
  <button type="button" disabled={busy} aria-expanded={!!account} onClick={reveal}>{account?(vi?'Ẩn tài khoản':'Hide account'):(vi?'Xem tài khoản nhận tiền':'View refund account')}</button>
  {message&&<p role="status">{message}</p>}
  {account&&<dl>
   <dt>{vi?'Ngân hàng':'Bank'}</dt><dd>{account.bank}</dd>
   <dt>{vi?'Số tài khoản':'Account number'}</dt><dd>{account.number}</dd>
   <dt>{vi?'Chủ tài khoản':'Account holder'}</dt><dd>{account.holder}</dd>
   <dt>{vi?'Số tiền':'Amount'}</dt><dd>{vnd(order.total)}</dd>
   <dt>{vi?'Nội dung chuyển khoản':'Transfer memo'}</dt><dd>SEREINE {order.payment_code}</dd>
  </dl>}
 </div>
}
