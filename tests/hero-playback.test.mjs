import test from 'node:test'
import assert from 'node:assert/strict'
import { createHeroPlayback, selectHeroSource } from '../src/hero-playback.js'

test('native HLS is selected when supported; otherwise the MP4 remains playable', () => {
  const sources = { heroVideo: '/film.mp4', heroVideoHls: '/film.m3u8' }
  assert.equal(selectHeroSource({ canPlayType: () => 'probably' }, sources), '/film.m3u8')
  assert.equal(selectHeroSource({ canPlayType: () => '' }, sources), '/film.mp4')
  assert.equal(selectHeroSource({ canPlayType: () => 'maybe' }, { heroVideo: '/film.mp4' }), '/film.mp4')
})

class Events {
  handlers = new Map()
  addEventListener(name, fn) { if (!this.handlers.has(name)) this.handlers.set(name, new Set()); this.handlers.get(name).add(fn) }
  removeEventListener(name, fn) { this.handlers.get(name)?.delete(fn) }
  emit(name, target = this) { this.handlers.get(name)?.forEach(fn => fn({ target })) }
}
function harness({ reduced = false, denied = false } = {}) {
  let now = 0, id = 0
  const jobs = new Map(), win = new Events(), doc = new Events(), motion = new Events(), video = new Events(), states = []
  win.setTimeout = (fn, delay) => { jobs.set(++id, { fn, at: now + delay }); return id }
  win.clearTimeout = key => jobs.delete(key)
  win.setInterval = (fn, delay) => { jobs.set(++id, { fn, at: now + delay, interval: delay }); return id }
  win.clearInterval = win.clearTimeout
  win.matchMedia = () => motion
  motion.matches = reduced
  doc.visibilityState = 'visible'
  Object.assign(video, { currentTime: 0, duration: 44.75, paused: true, error: null, playCalls: 0, loads: 0, denied })
  video.play = () => {
    video.playCalls++
    if (video.denied) return Promise.reject({ name: 'NotAllowedError' })
    video.paused = false; video.emit('playing'); return Promise.resolve()
  }
  video.pause = () => { video.paused = true; video.emit('pause') }
  video.load = () => { video.loads++; video.error = null; video.currentTime = 0; video.emit('loadedmetadata') }
  const playback = createHeroPlayback(video, { win, doc, onState: state => states.push(state) })
  return { video, win, doc, motion, playback, states, jobs,
    tick(ms) {
      const until = now + ms
      for (let steps = 0; steps < 1000; steps++) {
        const entry = [...jobs].filter(([, job]) => job.at <= until).sort((a, b) => a[1].at - b[1].at)[0]
        if (!entry) break
        const [key, job] = entry; now = job.at; jobs.delete(key)
        if (job.interval) jobs.set(key, { ...job, at: now + job.interval })
        job.fn()
      }
      now = until
    },
  }
}

test('starts muted inline and continues across repeated video endings', () => {
  const h = harness()
  assert.equal(h.video.muted, true); assert.equal(h.video.defaultMuted, true)
  assert.equal(h.video.playsInline, true); assert.equal(h.video.loop, true)
  for (let i = 0; i < 3; i++) {
    h.video.currentTime = h.video.duration; h.video.paused = true; h.video.emit('ended')
    assert.equal(h.video.currentTime, 0); assert.equal(h.video.paused, false)
  }
  assert.equal(h.video.playCalls, 4)
  h.playback.dispose()
})
test('a media error recovers automatically and preserves the playback position', () => {
  const h = harness()
  h.video.currentTime = 12.5; h.video.error = { code: 2 }; h.video.paused = true; h.video.emit('error')
  assert.equal(h.states.at(-1), 'loading')
  h.tick(1000)
  assert.equal(h.video.loads, 1); assert.equal(h.video.currentTime, 12.5)
  assert.equal(h.video.paused, false); assert.equal(h.states.at(-1), 'playing')
  h.playback.dispose()
})
test('brief buffering does not reload a healthy stream; a long stall recovers', () => {
  const h = harness()
  h.video.emit('waiting'); h.tick(1000); h.video.currentTime = 1; h.video.emit('timeupdate'); h.tick(10000)
  assert.equal(h.video.loads, 0)
  h.video.emit('stalled'); h.tick(10000)
  assert.equal(h.video.loads, 1); assert.equal(h.video.paused, false)
  h.playback.dispose()
})
test('online and returning to the tab resume playback without overriding an intentional pause', () => {
  const h = harness()
  h.doc.visibilityState = 'hidden'; h.doc.emit('visibilitychange'); h.video.pause(); h.tick(2000)
  assert.equal(h.video.playCalls, 1)
  h.doc.visibilityState = 'visible'; h.doc.emit('visibilitychange')
  assert.equal(h.video.paused, false)
  h.playback.toggle(); const before = h.video.playCalls
  h.win.emit('online'); h.win.emit('focus'); h.doc.emit('visibilitychange'); h.tick(30000)
  assert.equal(h.video.playCalls, before); assert.equal(h.video.paused, true)
  h.playback.dispose()
})
test('browser autoplay denial waits for a real gesture, without repeated reloads', async () => {
  const h = harness({ denied: true }); await Promise.resolve()
  assert.equal(h.states.at(-1), 'blocked'); h.tick(30000)
  assert.equal(h.video.playCalls, 1); assert.equal(h.video.loads, 0)
  h.video.denied = false; h.doc.emit('click', { closest: () => true })
  assert.equal(h.video.playCalls, 1)
  h.playback.toggle()
  assert.equal(h.video.paused, false); assert.equal(h.states.at(-1), 'playing')
  h.playback.dispose()
})
test('a completed touch unlocks blocked autoplay, but does not override an intentional pause', async () => {
  const h = harness({ denied: true }); await Promise.resolve()
  h.video.denied = false; h.doc.emit('touchend')
  assert.equal(h.video.paused, false)
  h.playback.toggle(); const before = h.video.playCalls
  h.doc.emit('touchend'); h.doc.emit('click')
  assert.equal(h.video.playCalls, before); assert.equal(h.video.paused, true)
  h.playback.dispose()
})
test('reduced motion is respected, with explicit playback still available', () => {
  const h = harness({ reduced: true })
  assert.equal(h.video.playCalls, 0); assert.equal(h.states.at(-1), 'paused')
  h.playback.toggle(); assert.equal(h.video.paused, false)
  h.motion.emit('change'); assert.equal(h.video.paused, true)
  h.playback.dispose()
})
test('leaving Home cancels pending recovery and removes media listeners', () => {
  const h = harness()
  h.video.error = { code: 2 }; h.video.emit('error'); h.playback.dispose(); h.tick(30000)
  h.win.emit('online'); h.video.emit('error')
  assert.equal(h.video.loads, 0); assert.equal(h.jobs.size, 0)
  assert.ok([...h.video.handlers.values()].every(handlers => handlers.size === 0))
})
