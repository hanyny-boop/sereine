// A Resend test sender can only deliver to the account owner's address.
// Keep that restriction on the server, including retry paths.
export function receiptEmailSettings(){
 const key=(Deno.env.get('RESEND_API_KEY')||'').trim()
 const from=(Deno.env.get('RECEIPT_FROM_EMAIL')||'').trim()
 const testRecipient=(Deno.env.get('RECEIPT_TEST_RECIPIENT')||'').trim().toLowerCase()
 const mailbox=(from.match(/<([^<>]+)>$/)?.[1]||from).trim()
 const testOnly=Boolean(testRecipient)||/@resend\.dev$/i.test(mailbox)
 const validTestRecipient=/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(testRecipient)
 return {key,from,testRecipient,testOnly,configured:Boolean(key&&from&&(!testOnly||validTestRecipient))}
}
export function receiptEmailAllowed(settings:ReturnType<typeof receiptEmailSettings>,recipient:unknown){
 return settings.configured&&(!settings.testOnly||(typeof recipient==='string'&&recipient.trim().toLowerCase()===settings.testRecipient))
}
