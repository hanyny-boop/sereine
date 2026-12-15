export async function checkoutRequest(client,body){
  const {data,error}=await client.functions.invoke('create-order',{body})
  if(error){
    let response
    try{response=await error.context?.clone().json()}catch{}
    if(response?.code==='PRICE_CHANGED'&&response.quote)return response
    throw Error(response?.error||'Current prices could not be verified. Your bag is saved; please try again.')
  }
  if(data?.error&&data.code!=='PRICE_CHANGED')throw Error(data.error)
  return data
}
