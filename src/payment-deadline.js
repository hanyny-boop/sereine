export function paymentTimeLeft(expiresAt,now=Date.now()) {
  const deadline=Date.parse(expiresAt)
  if(!Number.isFinite(deadline))return null
  return Math.max(0,Math.ceil((deadline-now)/1000))
}

export function formatPaymentTime(seconds) {
  return `${String(Math.floor(seconds/60)).padStart(2,'0')}:${String(seconds%60).padStart(2,'0')}`
}
