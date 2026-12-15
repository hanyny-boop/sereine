// Mark a reply read only when its ending is visible in the open conversation.
export function watchVisibleReplies(container, {
  onRead, documentTarget = globalThis.document, Observer = globalThis.IntersectionObserver,
}) {
  if (!Observer || !documentTarget) return () => {} // Keep unread history if visibility cannot be checked.
  let stopped = false
  const markers = [...container.querySelectorAll('[data-reply-id]')]
  const publish = elements => {
    if (stopped || documentTarget.visibilityState !== 'visible') return
    const ids = elements.map(el => Number(el.dataset.replyId)).filter(id => Number.isSafeInteger(id) && id > 0)
    if (ids.length) void onRead(Math.max(...ids))
  }
  const observer = new Observer(entries => {
    publish(entries.filter(e => e.isIntersecting && e.intersectionRatio >= 1).map(e => e.target))
  }, {root:container, threshold:1})
  markers.forEach(el => observer.observe(el))
  const visibleAgain = () => {
    if (documentTarget.visibilityState !== 'visible') return
    const root = container.getBoundingClientRect()
    publish(markers.filter(el => {
      const r = el.getBoundingClientRect()
      return r.height > 0 && r.width > 0 && r.top >= root.top && r.bottom <= root.bottom && r.left >= root.left && r.right <= root.right
    }))
  }
  documentTarget.addEventListener('visibilitychange', visibleAgain)
  return () => {stopped = true; observer.disconnect(); documentTarget.removeEventListener('visibilitychange', visibleAgain)}
}
