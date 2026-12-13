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

// сколько записей у звука (имя + номер)
const VARIANTS = { foot: 6, kn_slash: 3, bf_flip: 4, bf_lock: 3 }
// длинные стволы (винтовки, ПП, снайперки, ружьё, пулемёт) — у них затвор, а не затвор-рама пистолета
const LONG = new Set([0, 1, 11, 12, 13, 14, 15, 16, 17])
// у каждого ствола одна запись — звук не «скачет» от выстрела к выстрелу
const GUNS = ["gun_ak", "gun_awp", "gun_deagle", "gun_glock", "gun_p250", "gun_silent", "gun_fiveseven", "gun_revolver", "gun_cz75", "gun_m4", "gun_mp5", "gun_p90", "gun_uzi", "gun_shotgun", "gun_scout", "gun_m249"]
// [запись, громкость, доля эха] по номеру ствола: у каждого — своя настоящая запись (см. audio/CREDITS.txt)
const SHOT = [["ak", 1.05, 0.7], ["awp", 1.15, 1.1], null, null, ["deagle", 1.05, 0.7], ["glock", 1.05, 0.7], ["p250", 1.4, 0.75], ["silent", 0.7, 0.7], ["fiveseven", 1.05, 0.8], ["revolver", 1.05, 0.7], ["cz75", 1.05, 0.7], ["m4", 1.05, 0.7], ["mp5", 1.3, 0.7], ["p90", 1.05, 0.7], ["uzi", 1.0, 0.7], ["shotgun", 1.05, 0.75], ["scout", 1.1, 0.9], ["m249", 1.1, 0.75]]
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
      for (const [k, n] of Object.entries(VARIANTS)) for (let i = 0; i < n; i++) list.push([k + i, "m4a"])
      for (const n of GUNS) list.push([n, "m4a"])
      for (const n of ["rl_ak_out", "rl_ak_in", "rl_ak_bolt", "rl_awp_back", "rl_awp_fwd", "rl_p_out", "rl_p_in", "rl_p_slide", "rl_pump", "kn_draw", "kn_hit", "nade_flash0", "nade_flash1", "nade_pop", "nade_hiss", "nade_bounce", "nade_pin"]) list.push([n, "m4a"])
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
  sample(kind, gain, pan = 0, rate = 1, wet = 0.2, delay = 0, jitter = 0.04) {
    if (!ctx) return false
    // несколько записей одного звука — берём случайную
    const n = VARIANTS[kind] || 2,
      buf = samples.get(samples.has(kind) ? kind : kind + Math.floor(Math.random() * n))
    if (!buf) return false
    const src = ctx.createBufferSource(),
      g = ctx.createGain(),
      p = ctx.createStereoPanner()
    src.buffer = buf
    src.playbackRate.value = rate * (1 - jitter + Math.random() * jitter * 2)
    p.pan.value = Math.max(-1, Math.min(1, pan))
    g.gain.value = gain
    src.connect(g).connect(p)
    p.connect(master)
    if (wet) {
      const w = ctx.createGain()
      w.gain.value = wet
      p.connect(w).connect(verbIn)
    }
    src.start(ctx.currentTime + delay)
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
    const wet = 0.16 + Math.min(0.6, dist * 0.02)
    if (i === 2 || i === 3) return this.knife(gain, pan)
    // настоящие записи (Freesound, CC0), у каждого ствола своя, без подмены высоты тона
    const [nm, k, w] = SHOT[i] || SHOT[0]
    if (!this.sample("gun_" + nm, gain * k, pan, 1, wet * w, 0, 0.012)) this.tone(1050, 0.3, gain, { pan, wet })
    // AWP и Scout: после выстрела слышно затвор; Remington — помпа
    if (i === 1 || i === 16) {
      const f = i === 16 ? 0.82 : 1
      this.sample("rl_awp_back", gain * 0.55, pan, 1, 0.04, 0.42 * f)
      this.sample("rl_awp_fwd", gain * 0.55, pan, 1, 0.04, 0.7 * f)
    } else if (i === 15) {
      // настоящая помпа Remington 870 после выстрела
      if (!this.sample("rl_pump", gain * 0.6, pan, 1, 0.04, 0.3)) {
        this.sample("rl_awp_back", gain * 0.5, pan, 1.25, 0.04, 0.32)
        this.sample("rl_awp_fwd", gain * 0.5, pan, 1.25, 0.04, 0.5)
      }
    }
  },
  knife(gain, pan = 0) {
    if (this.sample("kn_slash", gain * 0.9, pan, 0.95 + Math.random() * 0.15, 0.06)) return
    this.tone(2400, 0.22, gain * 0.5, { pan, filter: "bandpass", q: 2.5, to: 0.35 })
  },
  knifeHit(gain = 0.8, pan = 0) {
    this.sample("kn_hit", gain, pan, 0.95 + Math.random() * 0.1, 0.05)
  },
  // трюки ножа: перевороты бабочки, щелчок замка, прокрутка
  knifeTrick(n) {
    if (n === "flip") this.sample("bf_flip", 0.4, 0.15, 0.95 + Math.random() * 0.1, 0.03)
    else if (n === "lock") this.sample("bf_lock", 0.5, 0.15, 1, 0.03)
    else this.sample("kn_slash", 0.14, 0.1, 1.5, 0)
  },
  // шаг по камню: настоящие записи, без повтора одной и той же подряд
  step(gain, pan = 0, rate = 1) {
    if (!ctx) return
    let k
    do k = Math.floor(Math.random() * 6)
    while (k === this.lastFoot && samples.has("foot" + ((k + 1) % 6)))
    this.lastFoot = k
    if (!this.sample("foot" + k, gain, pan, rate, 0.06)) this.tone(600, 0.12, gain * 0.3, { pan })
  },
  // перезарядка из настоящих записей: магазин вынуть — вставить — затвор
  reload(i, dur) {
    if (!ctx) return
    const g = 0.55,
      p = 0.15
    if (i === 15) {
      // ружьё: патроны по одному в трубчатый магазин, в конце — помпа
      for (let k = 0; k < 5; k++) this.sample("rl_ak_in", g * 0.7, p, 1.5, 0.04, dur * (0.12 + k * 0.14))
      this.sample("rl_pump", g, p, 1, 0.04, dur * 0.82)
    } else if (LONG.has(i) && i !== 1 && i !== 16) {
      const r = i === 17 ? 0.85 : i === 0 ? 1 : 1.08
      this.sample("rl_ak_out", g, p, r, 0.04, dur * 0.1)
      this.sample("rl_ak_in", g, p, r, 0.04, dur * 0.52)
      this.sample("rl_ak_bolt", g, p, r, 0.04, dur * 0.8)
    } else if (i === 1 || i === 16) {
      this.sample("rl_awp_back", g, p, 1, 0.04, dur * 0.08)
      this.sample("rl_ak_out", g, p, 0.9, 0.04, dur * 0.28)
      this.sample("rl_ak_in", g, p, 0.9, 0.04, dur * 0.58)
      this.sample("rl_awp_fwd", g, p, 1, 0.04, dur * 0.84)
    } else {
      this.sample("rl_p_out", g, p, 1, 0.04, dur * 0.08)
      this.sample("rl_p_in", g, p, 1, 0.04, dur * 0.45)
      this.sample("rl_p_slide", g, p, 1, 0.04, dur * 0.76)
    }
  },
  draw(knife, w = 0) {
    if (knife) return this.sample("kn_draw", 0.45, 0.1, 1, 0.03) || this.tone(4000, 0.18, 0.12, { filter: "bandpass", q: 1.5, to: 1.8 })
    if (LONG.has(w)) this.sample("rl_ak_bolt", 0.28, 0.1, 1.05, 0.03, 0.12)
    else this.sample("rl_p_slide", 0.32, 0.1, 1, 0.03, 0.1)
  },
  jump() {
    this.tone(260, 0.12, 0.12, { filter: "bandpass", q: 1.2, to: 1.6 })
  },
  land(g = 0.4) {
    // приземление: два шага почти одновременно, ниже тоном
    if (this.sample("foot0", g * 1.2, -0.15, 0.82, 0.08)) this.sample("foot3", g, 0.15, 0.78, 0.08)
    else this.tone(140, 0.14, g, { type: "sine", to: 0.5 })
    this.tone(400, 0.1, g * 0.4, { to: 0.4 })
  },
  pin() {
    this.sample("nade_pin", 0.5, 0.2, 1.6, 0) || this.tone(3200, 0.05, 0.2, { filter: "bandpass", q: 6, to: 1 })
  },
  throwNade(gain = 0.6, pan = 0) {
    this.sample("kn_slash", gain * 0.6, pan, 0.75, 0.05)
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
