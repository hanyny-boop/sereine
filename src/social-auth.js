const NEXT_KEY='sereine:auth:next'
const NEXT_TTL=30*60*1000

export function safeAuthDestination(value) {
 if(typeof value!=='string'||!value.startsWith('/')||value.startsWith('//')||/[\\\x00-\x20]/.test(value))return '/account'
 try {
  const url=new URL(value,'https://sereine.local')
  if(url.origin!=='https://sereine.local'||url.pathname.startsWith('//')||/%(?:2f|5c|0[0-9a-f]|1[0-9a-f]|20)/i.test(url.pathname)||/^\/(?:auth|login|register|forgot-password|reset-password)(?:\/|$)/.test(url.pathname))return '/account'
  return url.pathname+url.search+url.hash
 } catch {return '/account'}
}

// Only expose a configured provider. No OAuth secrets belong in the frontend.
export async function readGoogleEnabled({url,key,signal,fetcher=fetch}) {
 if(!url||!key)return false
 const response=await fetcher(`${url.replace(/\/$/,'')}/auth/v1/settings`,{headers:{apikey:key},credentials:'omit',cache:'no-store',signal})
 if(!response.ok)throw Error('Authentication settings could not be loaded.')
 const settings=await response.json()
 return settings?.external?.google===true
}

export async function startGoogleSignIn({supabase,origin,destination,storage,now=Date.now()}) {
 const base=new URL(origin)
 if(!['https:','http:'].includes(base.protocol))throw Error('Invalid website address.')
 // Stop before redirecting if the browser cannot keep the return destination.
 try {storage.setItem(NEXT_KEY,JSON.stringify({destination:safeAuthDestination(destination),createdAt:now}))}
 catch {throw Error('Please allow browser storage to continue with Google, or sign in with email.')}
 const {error}=await supabase.auth.signInWithOAuth({provider:'google',options:{redirectTo:`${base.origin}/auth/callback`,queryParams:{prompt:'select_account'}}})
 if(error)throw error
}

export function savedAuthDestination(storage,now=Date.now()) {
 try {
  const saved=JSON.parse(storage.getItem(NEXT_KEY))
  if(!saved||!Number.isFinite(saved.createdAt)||saved.createdAt>now||now-saved.createdAt>NEXT_TTL)return '/account'
  return safeAuthDestination(saved.destination)
 } catch {return '/account'}
}

export async function completeGoogleSignIn({supabase,callbackUrl,storage}) {
 const url=new URL(callbackUrl),fragment=new URLSearchParams(url.hash.slice(1))
 const error=url.searchParams.get('error')||fragment.get('error')
 if(error)throw Error(error==='access_denied'?'Google sign-in was cancelled. You can try again or sign in with email.':'Google sign-in could not be completed. Please try again or sign in with email.')
 if(!supabase)throw Error('Account services are temporarily unavailable. Please try again later.')
 // The Supabase SDK handles the OAuth response and persists the authenticated session.
 const session=await supabase.auth.getSession()
 if(session.error||!session.data?.session?.user?.id)throw Error('Your sign-in session is missing or has expired. Please sign in again.')
 const verified=await supabase.auth.getUser()
 if(verified.error||verified.data?.user?.id!==session.data.session.user.id)throw Error('Your sign-in session could not be verified. Please sign in again.')
 const destination=savedAuthDestination(storage)
 try {storage.removeItem(NEXT_KEY)}catch {}
 return destination
}
