export function authIdentity(value) {
 const email=String(value||'').trim().toLowerCase()
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))throw Error('Enter a valid email address.')
 return {email}
}
export const loginIdentity=authIdentity
export function authError(error) {
 const code=error?.code||'',message=error?.message||''
 if(['user_already_exists','email_exists'].includes(code)||/already registered|already exists/i.test(message))return 'This email is already registered. Please sign in or reset your password.'
 if(code==='otp_expired')return 'This code is invalid or has expired. Check the code or request a new one.'
 if(/rate_limit|over_email/.test(code))return 'Too many attempts. Please wait before requesting another code.'
 if(code==='invalid_credentials')return 'The email address or password is incorrect.'
 if(code==='provider_disabled')return 'This sign-in method is currently unavailable. Please use your email and password.'
 return message||'We could not complete this request. Your entries are kept; please try again.'
}
