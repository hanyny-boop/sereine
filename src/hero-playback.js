// Safari's native HLS player downloads complete segments, so it does not rely on
// the hosting CDN supporting byte ranges for one large MP4. Other browsers use MP4.
export function selectHeroSource(video, { heroVideo, heroVideoHls }) {
  return heroVideoHls && video.canPlayType('application/vnd.apple.mpegurl')
    ? heroVideoHls : heroVideo
}

// Keep the decorative film running without making a loading error a customer task.
export function createHeroPlayback(video, { win = window, doc = document, onState = () => {} } = {}) {
  const motion = win.matchMedia('(prefers-reduced-motion: reduce)')
  let wanted = !motion.matches, disposed = false, blocked = false
  let recovery = null, reloadNeeded = false, attempts = 0, resumeAt = null
  let lastTime = video.currentTime, lastProgress = Date.now()
  const listeners = []
  const listen = (target, event, handler) => {
    target.addEventListener(event, handler)
    listeners.push(() => target.removeEventListener(event, handler))
  }
  const clearRecovery = () => {
    if (recovery !== null) win.clearTimeout(recovery)
    recovery = null
    reloadNeeded = false
  }
  const canRun = () => !disposed && wanted && !blocked && doc.visibilityState !== 'hidden'
  const queueRecovery = (delay = Math.min(1000 * 2 ** attempts, 30000), reload = true) => {
    if (!canRun()) return
    reloadNeeded ||= reload
    if (recovery !== null) return
    recovery = win.setTimeout(() => {
      recovery = null
      if (!canRun()) return
      const shouldReload = reloadNeeded || Boolean(video.error)
      reloadNeeded = false
      if (shouldReload) {
        resumeAt = Number.isFinite(video.currentTime) ? video.currentTime : 0
        attempts = Math.min(attempts + 1, 5)
        lastProgress = Date.now()
        video.load()
      }
      play()
    }, delay)
  }
  const play = () => {
    if (!canRun()) return
    video.muted = true
    video.defaultMuted = true
    const failed = error => {
      if (disposed || !wanted) return
      if (error?.name === 'NotAllowedError') {
        blocked = true
        clearRecovery()
        onState('blocked')
      } else if (error?.name !== 'AbortError') queueRecovery()
    }
    try { video.play()?.catch(failed) } catch (error) { failed(error) }
  }
  const resume = () => {
    if (!canRun()) return
    if (video.error) queueRecovery(0)
    else play()
  }
  listen(video, 'playing', () => {
    if (!wanted) { video.pause(); return }
    clearRecovery()
    attempts = 0
    lastProgress = Date.now()
    onState('playing')
  })
  listen(video, 'timeupdate', () => {
    if (video.currentTime !== lastTime) {
      lastTime = video.currentTime
      lastProgress = Date.now()
      if (!video.paused && !video.error) clearRecovery()
    }
  })
  listen(video, 'loadedmetadata', () => {
    if (resumeAt !== null && Number.isFinite(video.duration)) {
      try { video.currentTime = Math.min(resumeAt, Math.max(0, video.duration - .1)) } catch {}
      resumeAt = null
    }
  })
  listen(video, 'canplay', resume)
  listen(video, 'error', () => { if (wanted) onState('loading'); queueRecovery() })
  listen(video, 'waiting', () => queueRecovery(10000))
  listen(video, 'stalled', () => queueRecovery(10000))
  listen(video, 'pause', () => {
    if (wanted) queueRecovery(300, false)
    else onState('paused')
  })
  // Native loop handles the usual case; this also covers browsers emitting ended.
  listen(video, 'ended', () => {
    if (!canRun()) return
    video.currentTime = 0
    play()
  })
  listen(doc, 'visibilitychange', () => {
    if (doc.visibilityState === 'hidden') clearRecovery()
    else { lastProgress = Date.now(); resume() }
  })
  for (const event of ['online', 'pageshow', 'focus']) listen(win, event, resume)
  const unlock = event => {
    // Let the explicit control handle its own gesture, so Play cannot toggle back.
    if (event.target?.closest?.('.hero-video-control')) return
    if (!wanted || !blocked) return
    blocked = false
    resume()
  }
  // Safari recognises a completed tap/click as a playback gesture. A pointerdown
  // alone can be rejected on iOS, including when automatic playback is disabled.
  listen(doc, 'click', unlock)
  listen(doc, 'touchend', unlock)
  listen(doc, 'keydown', unlock)
  listen(motion, 'change', () => {
    wanted = !motion.matches
    blocked = false
    clearRecovery()
    if (wanted) resume()
    else { video.pause(); onState('paused') }
  })
  const watchdog = win.setInterval(() => {
    if (canRun() && Date.now() - lastProgress > 15000) queueRecovery()
  }, 5000)
  video.loop = true
  video.muted = true
  video.defaultMuted = true
  video.playsInline = true
  onState(wanted ? 'loading' : 'paused')
  if (wanted) play()
  else video.pause()
  return {
    toggle() {
      if (disposed) return
      if (wanted && !video.paused && !blocked) {
        wanted = false
        clearRecovery()
        video.pause()
        onState('paused')
      } else {
        wanted = true
        blocked = false
        lastProgress = Date.now()
        resume()
      }
    },
    dispose() {
      disposed = true
      clearRecovery()
      win.clearInterval(watchdog)
      listeners.forEach(remove => remove())
      video.pause()
    },
  }
}
