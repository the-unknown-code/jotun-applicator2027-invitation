import { settings } from './settings'

// The sound of the gold dust, made live with Web Audio.
// - Background: a very low hum with a breath of drifting dust and a rare, distant chime.
// - Touch: a soft rush of grains with small glass chimes along the way. Speed sets the
//   loudness, height the pitch, and left to right follows the finger.
// - Opening: everything swells and falls on the same curve as the burst of particles.

const SCALE = [0, 2, 4, 7, 9] // major pentatonic: any two notes sound good together
const LOWEST = 880 // A5
const NOTES = 12
const CHIME_EVERY = 0.045 // distance between chimes, in screens
const CHIME_GAP = 0.03 // seconds, at least
const FULL_SPEED = 3 // screens per second that count as the fastest movement

// The background chord: frequency and level. Same key as the chimes.
const HUM = [
  [110, 0.5],
  [164.8, 0.4],
  [220, 0.5],
  [329.6, 0.32],
  [440, 0.14],
  [493.9, 0.08],
]

const clamp = (x: number) => Math.min(1, Math.max(0, x))

function createEngine() {
  const context = new AudioContext({ latencyHint: 'interactive' })
  const noise = (seconds: number, channels: number, shape: (t: number) => number) => {
    const length = Math.round(seconds * context.sampleRate)
    const buffer = context.createBuffer(channels, length, context.sampleRate)
    for (let channel = 0; channel < channels; channel++) {
      const data = buffer.getChannelData(channel)
      for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * shape(i / length)
    }
    return buffer
  }

  const master = context.createGain()
  const limiter = context.createDynamicsCompressor()
  limiter.threshold.value = -12
  limiter.ratio.value = 8
  master.connect(limiter).connect(context.destination)

  // A short, airy room
  const echo = context.createGain()
  const room = context.createConvolver()
  room.buffer = noise(2, 2, (t) => (1 - t) ** 3.5)
  echo.connect(room).connect(master)

  // Dust: filtered noise that is always running, silent until something moves
  const source = context.createBufferSource()
  source.buffer = noise(3, 1, () => 1)
  source.loop = true
  const filter = context.createBiquadFilter()
  filter.type = 'bandpass'
  filter.Q.value = 0.9
  const dust = context.createGain()
  dust.gain.value = 0
  const dustPan = context.createStereoPanner()
  source.connect(filter).connect(dust).connect(dustPan)
  dustPan.connect(master)
  dustPan.connect(echo)
  source.start()

  // Background: soft paired tones, each breathing at its own pace. They feed a dark,
  // always-on path and a bright path that only opens with the burst.
  const start = context.currentTime
  const breathe = (seconds: number, depth: number, target: AudioParam) => {
    const wave = context.createOscillator()
    const amount = context.createGain()
    wave.frequency.value = 1 / seconds
    amount.gain.value = depth
    wave.connect(amount).connect(target)
    wave.start()
  }
  const lowpass = (frequency: number) => {
    const node = context.createBiquadFilter()
    node.type = 'lowpass'
    node.frequency.value = frequency
    return node
  }
  const fadeIn = context.createGain()
  fadeIn.gain.setValueAtTime(0, start)
  fadeIn.gain.linearRampToValueAtTime(1, start + 3)
  const background = context.createGain()
  const dark = lowpass(700)
  dark.connect(fadeIn).connect(background)
  background.connect(master)
  background.connect(echo)

  const swell = context.createGain()
  swell.gain.value = 0
  const burst = context.createGain()
  const bright = lowpass(2600)
  bright.connect(swell).connect(burst)
  burst.connect(master)
  burst.connect(echo)

  const tones = HUM.flatMap(([frequency, level], index) =>
    [-1, 1].map((side) => {
      const tone = context.createOscillator()
      const gain = context.createGain()
      const pan = context.createStereoPanner()
      tone.type = 'triangle'
      tone.detune.value = side * 4
      gain.gain.value = level * 0.02
      pan.pan.value = side * 0.6
      breathe(7 + index * 2.3 + side, level * 0.009, gain.gain)
      tone.connect(gain).connect(pan)
      pan.connect(dark)
      pan.connect(bright)
      tone.start()
      return { tone, frequency }
    }),
  )

  // The dust in the air, and the rush of it during the burst
  const air = context.createBiquadFilter()
  air.type = 'bandpass'
  air.frequency.value = 1800
  air.Q.value = 0.6
  const airLevel = context.createGain()
  airLevel.gain.value = 0.006
  breathe(11, 0.003, airLevel.gain)
  source.connect(air).connect(airLevel).connect(fadeIn)
  const rush = context.createBiquadFilter()
  rush.type = 'bandpass'
  rush.Q.value = 0.7
  rush.frequency.value = 500
  const rushLevel = context.createGain()
  rushLevel.gain.value = 0.32
  source.connect(rush).connect(rushLevel).connect(swell)

  const apply = () => {
    const now = context.currentTime
    const { sound } = settings
    master.gain.setTargetAtTime(sound.volume, now, 0.03)
    echo.gain.setTargetAtTime(sound.echo, now, 0.03)
    background.gain.setTargetAtTime(sound.background, now, 0.03)
    burst.gain.setTargetAtTime(sound.burst, now, 0.03)
    for (const { tone, frequency } of tones) tone.frequency.setTargetAtTime(frequency * sound.pitch, now, 0.03)
  }
  apply()

  const ring = (now: number, x: number, y: number, loudness: number) => {
    const step = Math.min(NOTES - 1, Math.floor(clamp(y + (Math.random() - 0.5) * 0.35) * NOTES))
    const semitones = SCALE[step % SCALE.length] + 12 * Math.floor(step / SCALE.length)
    const frequency = LOWEST * settings.sound.pitch * 2 ** (semitones / 12) * (1 + (Math.random() - 0.5) * 0.006)

    const pan = context.createStereoPanner()
    pan.pan.value = clamp(x) * 1.6 - 0.8
    pan.connect(master)
    pan.connect(echo)
    // A bell is a clear tone plus a brighter overtone that dies away sooner.
    const partials = [
      [1, 1, 0.35 + 0.5 * Math.random()],
      [2.76, 0.22, 0.12],
    ]
    partials.forEach(([ratio, level, decay], index) => {
      if (frequency * ratio > context.sampleRate * 0.45) return
      const tone = context.createOscillator()
      const envelope = context.createGain()
      tone.frequency.value = frequency * ratio
      envelope.gain.setValueAtTime(0, now)
      envelope.gain.linearRampToValueAtTime(loudness * level, now + 0.004)
      envelope.gain.setTargetAtTime(0, now + 0.004, decay / 4)
      tone.connect(envelope).connect(pan)
      tone.start(now)
      tone.stop(now + decay * 2)
      if (index === 0) tone.onended = () => pan.disconnect()
    })
  }

  let lastChime = 0
  const chime = (x: number, y: number, energy: number) => {
    const now = context.currentTime
    if (now - lastChime < CHIME_GAP) return
    lastChime = now
    ring(now, x, y, settings.sound.chimes * (0.12 + 0.24 * energy) * (0.4 + 0.6 * Math.random()))
  }

  // Now and then, a chime far away
  const drift = () => {
    if (context.state === 'running') {
      ring(context.currentTime, Math.random(), Math.random(), settings.sound.background * 0.012)
    }
    setTimeout(drift, 2500 + Math.random() * 4500)
  }
  setTimeout(drift, 4000)

  return {
    context,
    apply,
    // Swells with the burst of particles: silent, full halfway, silent again.
    open() {
      const now = context.currentTime + 0.02
      const { seconds } = settings.opening
      const shape = Array.from({ length: 65 }, (_, i) => Math.sin((i / 64) * Math.PI) ** 2)
      for (const [param, from, to] of [
        [swell.gain, 0, 1],
        [rush.frequency, 500, 4200],
        [bright.frequency, 900, 5200],
      ] as const) {
        param.cancelScheduledValues(now)
        param.setValueCurveAtTime(shape.map((level) => from + (to - from) * level), now, seconds)
      }
      // Chimes scatter most where the burst is strongest, climbing as they go
      for (let i = 0; i < 90; i++) {
        const at = Math.random()
        const level = Math.sin(at * Math.PI) ** 2
        if (Math.random() > level * 0.55) continue
        ring(now + at * seconds, Math.random(), at * 0.8 + 0.1, settings.sound.burst * 0.13 * level * Math.random())
      }
    },
    // One soft, clear note, higher and further right as position goes from 0 to 1
    note(position: number) {
      ring(context.currentTime, position, 0.15 + position * 0.6, settings.sound.chimes * 0.16)
    },
    move(x: number, y: number, energy: number, chimes: number) {
      const now = context.currentTime
      const { dust: dustLevel, pitch } = settings.sound
      filter.frequency.setTargetAtTime((1300 + 2700 * clamp(y) + 1000 * energy) * pitch, now, 0.05)
      dustPan.pan.setTargetAtTime(clamp(x) * 1.2 - 0.6, now, 0.05)
      // Swell with the movement, then settle by itself
      dust.gain.cancelScheduledValues(now)
      dust.gain.setTargetAtTime(dustLevel * 0.6 * energy ** 1.2, now, 0.04)
      dust.gain.setTargetAtTime(0, now + 0.07, 0.18)
      for (let i = 0; i < chimes; i++) chime(x, y, energy)
    },
  }
}

export type Sound = ReturnType<typeof initSound>

export function initSound() {
  // With reduced motion the particles stand still, so there is nothing to hear.
  if (!('AudioContext' in window) || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return

  // Build everything now, before the first frame of the animation, so the first tap only
  // has to switch it on.
  let engine = settings.sound.volume > 0 ? createEngine() : undefined

  // Browsers only allow sound after a tap, click or key press. Keep listening, because
  // phones can pause the sound again after a call or a trip to another app.
  const unlock = () => {
    if (settings.sound.volume <= 0) return
    engine ??= createEngine()
    if (engine.context.state !== 'running') engine.context.resume().catch(() => {})
  }
  for (const type of ['pointerup', 'touchend', 'mousedown', 'keydown']) {
    window.addEventListener(type, unlock, { passive: true })
  }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) engine?.context.suspend().catch(() => {})
    else engine?.context.resume().catch(() => {})
  })

  let last: { x: number; y: number; time: number } | undefined
  let travelled = 0
  const place = (event: PointerEvent) => ({ x: event.clientX, y: event.clientY, time: event.timeStamp })

  // A new touch starts where it lands, rather than jumping from the previous one.
  window.addEventListener('pointerdown', (event) => (last = place(event)))
  window.addEventListener('pointermove', (event) => {
    const from = last
    last = place(event)
    if (!from || engine?.context.state !== 'running') return
    const screen = Math.min(window.innerWidth, window.innerHeight)
    const distance = Math.hypot(last.x - from.x, last.y - from.y) / screen
    const seconds = Math.max(last.time - from.time, 4) / 1000
    if (!distance) return
    travelled += distance
    const chimes = Math.min(2, Math.floor(travelled / CHIME_EVERY))
    travelled %= CHIME_EVERY
    const energy = clamp(distance / seconds / FULL_SPEED)
    engine.move(last.x / window.innerWidth, 1 - last.y / window.innerHeight, energy, chimes)
  })

  return {
    // Call after changing settings.
    apply: () => engine?.apply(),
    open: () => engine?.open(),
    note(position: number) {
      if (engine?.context.state === 'running') engine.note(position)
    },
  }
}
