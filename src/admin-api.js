export async function adminRequest(client, body, functionName = 'admin-api') {
  const {data, error} = await client.functions.invoke(functionName, {body})
  if (error) {
    let response
    try { response = await error.context?.clone().json() } catch {}
    const status = error.context?.status
    throw Error(response?.error || (status === 401
      ? 'Your session has expired. Please sign in again.'
      : status === 403 ? 'This account does not have administrator access.'
      : 'The update could not be completed. Please check your connection and try again.'))
  }
  if (data?.error) throw Error(data.error)
  return data?.data
}
