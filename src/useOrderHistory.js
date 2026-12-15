import {useEffect, useRef, useState} from 'react'
import {watchUpdates} from './live-updates'

export default function useOrderHistory(client, userId) {
  const [orders, setOrders] = useState([]), [loading, setLoading] = useState(true)
  const [error, setError] = useState(''), [refreshing, setRefreshing] = useState(false)
  const watcher = useRef(null)
  useEffect(() => {
    setOrders([]); setLoading(true); setError('')
    const updates = watchUpdates({
      read: async signal => {
        const {data, error} = await client.from('orders')
          .select('*,order_items(product_id,quantity,unit_price),order_history(id,event,created_at,refundRef:detail->>reference,stage:detail->>fulfillment_status,checkpoint:detail->>checkpoint,location:detail->>location),order_requests(id,kind,status)')
          .eq('user_id', userId).order('created_at', {ascending: false}).abortSignal(signal)
        if (error) throw error
        return data || []
      },
      onData: data => { setOrders(data); setError('') },
      onError: () => setError('We could not refresh your orders. Please try again.'),
      onSettled: () => { setLoading(false); setRefreshing(false) }
    })
    watcher.current = updates
    return () => { updates.stop(); watcher.current = null }
  }, [client, userId])
  const refresh = () => { setRefreshing(true); return watcher.current?.refresh() }
  return {orders, loading, error, refreshing, refresh}
}
