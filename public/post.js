// Пост-обработка: HDR-рендер, двухуровневый bloom, ACES-тонмаппинг,
// цветокоррекция, виньетка и красные края экрана при ранении.
import * as T from "./three.js"

const VERT = "varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}"

export class Post {
  constructor(renderer) {
    this.r = renderer
    const gl = renderer.getContext(),
      hdr =
        renderer.capabilities.isWebGL2 &&
        (renderer.extensions.has("EXT_color_buffer_half_float") || renderer.extensions.has("EXT_color_buffer_float"))
    this.hdr = hdr
    const type = hdr ? T.HalfFloatType : T.UnsignedByteType
    this.main = new T.WebGLRenderTarget(1, 1, {
      type,
      samples: renderer.capabilities.isWebGL2 ? Math.min(4, gl.getParameter(gl.MAX_SAMPLES) || 0) : 0,
    })
    const small = () => new T.WebGLRenderTarget(1, 1, { type, depthBuffer: false })
    this.a = small()
    this.b = small()
    this.c = small()
    this.d = small()
    this.cam = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1)
    this.quad = new T.Mesh(new T.PlaneGeometry(2, 2))
    this.quad.frustumCulled = false
    this.scene = new T.Scene()
    this.scene.add(this.quad)
    this.bright = new T.ShaderMaterial({
      uniforms: { tex: { value: null }, texel: { value: new T.Vector2() }, threshold: { value: 0.85 } },
      vertexShader: VERT,
      fragmentShader: `uniform sampler2D tex;uniform vec2 texel;uniform float threshold;varying vec2 vUv;
void main(){vec3 c=texture2D(tex,vUv+texel*vec2(-1,-1)).rgb+texture2D(tex,vUv+texel*vec2(1,-1)).rgb+texture2D(tex,vUv+texel*vec2(-1,1)).rgb+texture2D(tex,vUv+texel*vec2(1,1)).rgb;
c*=.25;float l=max(c.r,max(c.g,c.b));c*=max(0.,l-threshold)/max(l,1e-4);gl_FragColor=vec4(min(c,vec3(12.)),1.);}`,
      depthTest: false,
      depthWrite: false,
    })
    this.blur = new T.ShaderMaterial({
      uniforms: { tex: { value: null }, dir: { value: new T.Vector2() } },
      vertexShader: VERT,
      fragmentShader: `uniform sampler2D tex;uniform vec2 dir;varying vec2 vUv;
void main(){vec3 c=texture2D(tex,vUv).rgb*.227;
c+=(texture2D(tex,vUv+dir*1.385).rgb+texture2D(tex,vUv-dir*1.385).rgb)*.316;
c+=(texture2D(tex,vUv+dir*3.231).rgb+texture2D(tex,vUv-dir*3.231).rgb)*.07;
gl_FragColor=vec4(c,1.);}`,
      depthTest: false,
      depthWrite: false,
    })
    this.final = new T.ShaderMaterial({
      uniforms: {
        tex: { value: null },
        bloomA: { value: null },
        bloomB: { value: null },
        bloom: { value: 1 },
        exposure: { value: 1 },
        hurt: { value: 0 },
        heal: { value: 0 },
        sat: { value: 1.12 },
        vig: { value: 0.9 },
        scope: { value: 0 },
        aspect: { value: 1 },
      },
      vertexShader: VERT,
      fragmentShader: `uniform sampler2D tex,bloomA,bloomB;uniform float bloom,exposure,hurt,heal,sat,vig,scope,aspect;varying vec2 vUv;
vec3 aces(vec3 x){return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.);}
vec3 srgb(vec3 c){return mix(c*12.92,1.055*pow(c,vec3(1./2.4))-.055,step(.0031308,c));}
void main(){
 vec3 c=texture2D(tex,vUv).rgb;
 c+=(texture2D(bloomA,vUv).rgb*.7+texture2D(bloomB,vUv).rgb*.9)*bloom;
 c=aces(c*exposure);
 float l=dot(c,vec3(.2126,.7152,.0722));
 c=mix(vec3(l),c,sat);
 c=mix(c,c*vec3(1.05,1.,.93),smoothstep(.2,.9,l));
 c=mix(c,c*vec3(.92,1.,1.08),smoothstep(.4,0.,l)*.6);
 vec2 q=vUv-.5;q.x*=aspect*.8;float r=length(q);
 c*=1.-r*r*vig;
 float e=smoothstep(.25,.75,r);
 c=mix(c,vec3(.55,.02,.0),e*hurt);
 c=mix(c,c+vec3(.0,.08,.0),e*heal);
 if(scope>0.){vec2 s=vUv-.5;s.x*=aspect;float d=length(s);
  float ring=smoothstep(.43,.425,d);c*=ring;
  float cross=(step(abs(s.x),.0012)+step(abs(s.y),.0012))*step(d,.42)*step(.012,d);
  c=mix(c,vec3(0.),min(1.,cross)*scope);
  c*=1.-smoothstep(.2,.43,d)*.35*scope;}
 c=srgb(c);
 c+=(fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453)-.5)/255.;
 gl_FragColor=vec4(c,1.);
}`,
      depthTest: false,
      depthWrite: false,
    })
  }
  // сглаживание: 4× на «Высокой», 2× на «Балансе»
  setSamples(n) {
    const max = this.r.capabilities.isWebGL2 ? this.r.getContext().getParameter(this.r.getContext().MAX_SAMPLES) || 0 : 0
    n = Math.min(n, max)
    if (this.main.samples === n) return
    this.main.samples = n
    this.main.dispose()
  }
  setSize(w, h) {
    this.w = w
    this.h = h
    this.main.setSize(w, h)
    const w4 = Math.max(1, w >> 2),
      h4 = Math.max(1, h >> 2),
      w8 = Math.max(1, w >> 3),
      h8 = Math.max(1, h >> 3)
    this.a.setSize(w4, h4)
    this.b.setSize(w4, h4)
    this.c.setSize(w8, h8)
    this.d.setSize(w8, h8)
    this.final.uniforms.aspect.value = w / h
  }
  begin() {
    this.r.setRenderTarget(this.main)
    this.r.clear()
  }
  pass(m, target) {
    this.quad.material = m
    this.r.setRenderTarget(target)
    this.r.render(this.scene, this.cam)
  }
  // свечение считаем по городу; оружие в руках рисуется после — оно не светится ореолом
  bloomPass() {
    this.bloomDone = true
    if (this.skipBloom) return
    const { a, b, c, d, bright, blur } = this
    bright.uniforms.tex.value = this.main.texture
    bright.uniforms.texel.value.set(1 / this.w, 1 / this.h)
    this.pass(bright, a)
    blur.uniforms.tex.value = a.texture
    blur.uniforms.dir.value.set(1 / a.width, 0)
    this.pass(blur, b)
    blur.uniforms.tex.value = b.texture
    blur.uniforms.dir.value.set(0, 1 / a.height)
    this.pass(blur, a)
    blur.uniforms.tex.value = a.texture
    blur.uniforms.dir.value.set(2 / c.width, 0)
    this.pass(blur, c)
    blur.uniforms.tex.value = c.texture
    blur.uniforms.dir.value.set(0, 2 / c.height)
    this.pass(blur, d)
    // дальше рисуем в тот же кадр (руки и оружие)
    this.r.setRenderTarget(this.main)
  }
  end() {
    const { a, b, c, d, bright, blur } = this
    if (this.bloomDone) {
      this.bloomDone = false
      const f = this.final.uniforms
      f.tex.value = this.main.texture
      f.bloomA.value = a.texture
      f.bloomB.value = d.texture
      if (this.skipBloom) f.bloom.value = 0
      this.pass(this.final, null)
      return
    }
    // слабое устройство: без свечения — только итоговый проход (цвет, виньетка, прицел)
    if (this.skipBloom) {
      const f = this.final.uniforms
      f.tex.value = this.main.texture
      f.bloomA.value = a.texture
      f.bloomB.value = d.texture
      f.bloom.value = 0
      this.pass(this.final, null)
      return
    }
    bright.uniforms.tex.value = this.main.texture
    bright.uniforms.texel.value.set(1 / this.w, 1 / this.h)
    this.pass(bright, a)
    blur.uniforms.tex.value = a.texture
    blur.uniforms.dir.value.set(1 / a.width, 0)
    this.pass(blur, b)
    blur.uniforms.tex.value = b.texture
    blur.uniforms.dir.value.set(0, 1 / a.height)
    this.pass(blur, a)
    blur.uniforms.tex.value = a.texture
    blur.uniforms.dir.value.set(2 / c.width, 0)
    this.pass(blur, c)
    blur.uniforms.tex.value = c.texture
    blur.uniforms.dir.value.set(0, 2 / c.height)
    this.pass(blur, d)
    const f = this.final.uniforms
    f.tex.value = this.main.texture
    f.bloomA.value = a.texture
    f.bloomB.value = d.texture
    this.pass(this.final, null)
  }
}
