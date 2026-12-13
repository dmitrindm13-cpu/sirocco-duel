// Звук: записанные выстрелы и шаги (CC0, см. audio/CREDITS.txt),
// синтез для перезарядки, ножа, попаданий, сигналов и атмосферы порта.
// Общая реверберация и компрессор, стереопанорама по направлению.
const samples = new Map()
let ctx = null,
  master,
  comp,
  verb,
  verbIn,
  noise,
  volume = 0.6,
  amb = null

function impulse(sec = 1.6, decay = 3.2) {
  const n = Math.floor(ctx.sampleRate * sec),
    b = ctx.createBuffer(2, n, ctx.sampleRate)
  for (let c = 0; c < 2; c++) {
    const d = b.getChannelData(c)
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, decay) * (i < 300 ? i / 300 : 1)
  }
  return b
}

export const sound = {
  get ready() {
    return !!ctx
  },
  unlock() {
    if (!ctx) {
      try {
        if (navigator.audioSession) navigator.audioSession.type = "playback"
      } catch {}
      ctx = new (window.AudioContext || window.webkitAudioContext)()
      comp = ctx.createDynamicsCompressor()
      comp.threshold.value = -14
      comp.ratio.value = 4
      master = ctx.createGain()
      master.gain.value = volume
      master.connect(comp).connect(ctx.destination)
      verb = ctx.createConvolver()
      verb.buffer = impulse()
      verbIn = ctx.createGain()
      verbIn.gain.value = 0.5
      verbIn.connect(verb).connect(master)
      noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate)
      const d = noise.getChannelData(0)
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
      const list = []
      for (const kind of ["step", "mid", "big", "short"]) for (let i = 0; i < (kind === "step" ? 4 : 2); i++) list.push([kind + i, "wav"])
      for (const g of ["ak", "awp", "heavy", "pistol", "silent", "revolver", "smg"]) for (const i of [0, 1]) list.push(["gun_" + g + i, "m4a"])
      for (const n of ["reload_rifle", "reload_pistol", "knife2", "knife5", "knife9", "nade_flash0", "nade_flash1", "nade_pop", "nade_hiss", "nade_bounce", "nade_pin"]) list.push([n, "m4a"])
      for (const [name, ext] of list) {
          fetch("audio/" + name + "." + ext)
            .then((r) => r.arrayBuffer())
            .then((b) => new Promise((ok, no) => ctx.decodeAudioData(b, ok, no)))
            .then((b) => samples.set(name, b))
            .catch(console.warn)
        }
    }
    if (ctx.state !== "running") ctx.resume()
  },
  suspend() {
    ctx?.suspend()
  },
  debug() {
    return { state: ctx?.state, loaded: [...samples.keys()].sort() }
  },
  setVolume(v) {
    volume = v
    if (master) master.gain.value = v
  },
  // воспроизвести запись
  sample(kind, gain, pan = 0, rate = 1, wet = 0.2) {
    if (!ctx) return false
    const n = kind === "step" ? 4 : kind === "knife" ? 3 : 2,
      // для gun_* выбираем одну из двух записей
      buf = samples.get(kind === "knife" ? "knife" + [2, 5, 9][Math.floor(Math.random() * 3)] : samples.has(kind) ? kind : kind + Math.floor(Math.random() * n))
    if (!buf) return false
    const src = ctx.createBufferSource(),
      g = ctx.createGain(),
      p = ctx.createStereoPanner()
    src.buffer = buf
    src.playbackRate.value = rate * (0.96 + Math.random() * 0.08)
    p.pan.value = Math.max(-1, Math.min(1, pan))
    g.gain.value = gain
    src.connect(g).connect(p)
    p.connect(master)
    if (wet) {
      const w = ctx.createGain()
      w.gain.value = wet
      p.connect(w).connect(verbIn)
    }
    src.start()
    return true
  },
  // короткий синтезированный звук
  tone(freq, dur, gain, { pan = 0, type = "noise", delay = 0, to = 0.45, filter = "lowpass", q = 1, wet = 0 } = {}) {
    if (!ctx) return
    const t = ctx.currentTime + delay,
      g = ctx.createGain(),
      p = ctx.createStereoPanner()
    let src
    if (type === "noise") {
      src = ctx.createBufferSource()
      src.buffer = noise
      src.loopStart = Math.random() * 0.5
      const f = ctx.createBiquadFilter()
      f.type = filter
      f.frequency.setValueAtTime(freq, t)
      if (to !== 1) f.frequency.exponentialRampToValueAtTime(Math.max(40, freq * to), t + dur)
      f.Q.value = q
      src.connect(f).connect(g)
    } else {
      src = ctx.createOscillator()
      src.type = type
      src.frequency.setValueAtTime(freq, t)
      if (to !== 1) src.frequency.exponentialRampToValueAtTime(Math.max(20, freq * to), t + dur)
      src.connect(g)
    }
    p.pan.value = Math.max(-1, Math.min(1, pan))
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t + 0.004)
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    g.connect(p).connect(master)
    if (wet) {
      const w = ctx.createGain()
      w.gain.value = wet
      p.connect(w).connect(verbIn)
    }
    src.start(t, type === "noise" ? Math.random() * 0.4 : 0)
    src.stop(t + dur + 0.05)
  },
  shot(i, gain, pan = 0, dist = 0) {
    if (!ctx) return
    const wet = 0.18 + Math.min(0.6, dist * 0.02)
    if (i === 2 || i === 3) return this.knife(gain, pan)
    // настоящие записи оружия (The Free Firearm Sound Library, CC0)
    const real = "gun_" + ["ak", "awp", "", "", "heavy", "pistol", "heavy", "silent", "pistol", "revolver", "smg"][i],
      rr = i === 4 ? 0.94 : i === 5 ? 1.06 : i === 8 ? 0.97 : 1
    // только настоящая запись, без синтетических «ударов»
    if (this.sample(real, gain * (i === 7 ? 0.8 : 1.05), pan, rr, wet * (i === 1 ? 1.2 : 0.7))) return
    const kind = i === 1 || i === 9 ? "big" : i === 0 || i === 4 || i === 6 ? "mid" : "short",
      rate = i === 1 ? 0.78 : i === 4 ? 0.87 : i === 7 ? 1.25 : 1
    if (this.sample(kind, gain * (i === 7 ? 0.45 : 1), pan, rate, wet)) {
      this.tone(120, 0.16, gain * 0.35, { pan, type: "sine", to: 0.4 })
      return
    }
    this.tone(6100, 0.09, gain, { pan })
    this.tone(1050, i === 1 ? 0.88 : 0.4, gain * 1.6, { pan, wet })
    this.tone(150, 0.19, gain * 0.7, { pan, type: "sine" })
  },
  knife(gain, pan = 0) {
    if (this.sample("knife", gain * 0.9, pan, 0.9 + Math.random() * 0.2, 0.1)) return
    this.tone(2400, 0.22, gain * 0.5, { pan, filter: "bandpass", q: 2.5, to: 0.35 })
    this.tone(5200, 0.12, gain * 0.18, { pan, filter: "highpass", to: 1 })
  },
  step(gain, pan = 0) {
    if (!this.sample("step", gain, pan, 1, 0.08)) this.tone(600, 0.15, gain * 0.5, { pan })
  },
  // перезарядка: магазин вынут, вставлен, затвор
  reload(i, dur) {
    if (!ctx) return
    if (this.sample(i < 2 ? "reload_rifle" : "reload_pistol", 0.55, 0.15, i === 1 ? 0.85 : 1, 0.05)) return
    const big = i === 1
    this.tone(3200, 0.05, 0.22, { delay: 0.05, filter: "bandpass", q: 4, to: 1 })
    this.tone(700, 0.12, 0.18, { delay: dur * 0.25, filter: "bandpass", q: 2 })
    this.tone(2500, 0.06, 0.32, { delay: dur * 0.62, filter: "bandpass", q: 5, to: 1 })
    this.tone(180, 0.08, 0.3, { delay: dur * 0.62, type: "sine", to: 0.5 })
    this.tone(big ? 1800 : 3600, 0.05, 0.3, { delay: dur * 0.82, filter: "bandpass", q: 6, to: 1 })
    this.tone(big ? 1300 : 2800, 0.05, 0.28, { delay: dur * 0.9, filter: "bandpass", q: 6, to: 1 })
  },
  draw(knife) {
    this.tone(knife ? 4000 : 1400, 0.18, 0.12, { filter: "bandpass", q: 1.5, to: knife ? 1.8 : 0.7 })
    if (!knife) this.tone(3000, 0.04, 0.2, { delay: 0.14, filter: "bandpass", q: 6, to: 1 })
  },
  jump() {
    this.tone(260, 0.12, 0.12, { filter: "bandpass", q: 1.2, to: 1.6 })
  },
  land(g = 0.4) {
    if (!this.sample("step", g * 1.3, 0, 0.8, 0.1)) this.tone(140, 0.14, g, { type: "sine", to: 0.5 })
    this.tone(400, 0.1, g * 0.4, { to: 0.4 })
  },
  pin() {
    this.sample("nade_pin", 0.5, 0.2, 1.6, 0) || this.tone(3200, 0.05, 0.2, { filter: "bandpass", q: 6, to: 1 })
  },
  throwNade(gain = 0.6, pan = 0) {
    this.sample("knife", gain * 0.7, pan, 0.75, 0.05)
  },
  bounce(gain = 0.5, pan = 0) {
    this.sample("nade_bounce", gain, pan, 0.85 + Math.random() * 0.3, 0.15) || this.tone(2600, 0.09, gain * 0.5, { pan, filter: "bandpass", q: 9, to: 1 })
  },
  flashbang(gain = 1, pan = 0, ring = 0) {
    if (!this.sample("nade_flash", gain * 1.2, pan, 1, 0.5)) this.tone(200, 0.4, gain, { pan, type: "sine", to: 0.3 })
    this.tone(60, 0.35, gain * 0.6, { pan, type: "sine", to: 0.5 })
    // звон в ушах у ослеплённого
    if (ring > 0) this.tone(3700, 1 + ring * 3, 0.1 * ring, { type: "sine", to: 1, delay: 0.08 })
  },
  smokePop(gain = 0.8, pan = 0) {
    this.sample("nade_pop", gain * 0.7, pan, 0.8, 0.3)
    this.sample("nade_hiss", gain * 0.6, pan, 1, 0.3)
  },
  dry() {
    this.tone(4200, 0.03, 0.25, { filter: "bandpass", q: 8, to: 1 })
  },
  hitmark(head) {
    this.tone(head ? 1900 : 1400, 0.07, 0.25, { type: "triangle", to: 1 })
    if (head) this.tone(2850, 0.35, 0.18, { type: "sine", delay: 0.03, to: 1, wet: 0.4 })
  },
  hurt() {
    this.tone(90, 0.25, 0.5, { type: "sine", to: 0.5 })
    this.tone(600, 0.12, 0.25, { to: 0.3 })
  },
  beep(go) {
    this.tone(go ? 1180 : 760, go ? 0.45 : 0.14, 0.22, { type: "square", to: 1, wet: 0.3 })
    if (go) this.tone(1770, 0.45, 0.12, { type: "square", to: 1, wet: 0.3 })
  },
  sting(win) {
    const notes = win ? [523, 659, 784, 1047] : [392, 349, 311, 262]
    notes.forEach((f, k) => this.tone(f, 0.5, 0.16, { type: "triangle", delay: k * 0.13, to: 1, wet: 0.5 }))
  },
  // атмосфера: ветер и редкие чайки
  ambience(on) {
    if (!ctx) return
    if (on && !amb) {
      const src = ctx.createBufferSource(),
        f = ctx.createBiquadFilter(),
        g = ctx.createGain(),
        lfo = ctx.createOscillator(),
        lg = ctx.createGain()
      src.buffer = noise
      src.loop = true
      f.type = "bandpass"
      f.frequency.value = 420
      f.Q.value = 0.6
      lfo.frequency.value = 0.09
      lg.gain.value = 220
      lfo.connect(lg).connect(f.frequency)
      g.gain.value = 0.045
      src.connect(f).connect(g).connect(master)
      src.start()
      lfo.start()
      const gull = setInterval(() => {
        if (Math.random() < 0.55) return
        const pan = Math.random() * 1.6 - 0.8
        for (let k = 0; k < 2 + Math.floor(Math.random() * 3); k++) {
          const d = k * 0.32
          this.tone(1500, 0.24, 0.035, { type: "sawtooth", delay: d, to: 1.35, pan, wet: 0.6 })
          this.tone(2100, 0.18, 0.02, { type: "sine", delay: d + 0.05, to: 0.7, pan, wet: 0.6 })
        }
      }, 5000)
      amb = { src, lfo, gull }
    } else if (!on && amb) {
      amb.src.stop()
      amb.lfo.stop()
      clearInterval(amb.gull)
      amb = null
    }
  },
}
