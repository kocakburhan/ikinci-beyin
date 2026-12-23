import type { Gecis } from '../kanca';
import type { MotorSecenekleri, Tema } from '../arayuz';
import type { Sahne } from '../veri';

export const SULUBOYA_SURE_MS = 780;
const AZAMI_KENAR = 960;

export interface SuluboyaDurumu {
  t: number;
  yikama: number;
  hayalet: number;
  bitti: boolean;
}

export function sinirla(deger: number, alt: number, ust: number): number {
  return Math.max(alt, Math.min(ust, deger));
}

export function suluboyaDurumu(gecenMs: number, sureMs = SULUBOYA_SURE_MS): SuluboyaDurumu {
  const t = sureMs > 0 ? sinirla(gecenMs / sureMs, 0, 1) : 1;
  const yikamaHam = sinirla(t / 0.84, 0, 1);
  const yikama =
    yikamaHam < 0.5
      ? 4 * yikamaHam * yikamaHam * yikamaHam
      : 1 - Math.pow(-2 * yikamaHam + 2, 3) / 2;
  const hayalet = t <= 0 || t >= 1 ? 0 : Math.sin(Math.PI * t) * Math.pow(1 - t, 0.45);
  return { t, yikama, hayalet, bitti: t >= 1 };
}

export function tuvalOlcegi(
  genislik: number,
  yukseklik: number,
  azamiKenar = AZAMI_KENAR,
): { genislik: number; yukseklik: number } {
  const w = Math.max(1, Math.round(genislik));
  const h = Math.max(1, Math.round(yukseklik));
  const buyuk = Math.max(w, h);
  if (buyuk <= azamiKenar) return { genislik: w, yukseklik: h };
  const oran = azamiKenar / buyuk;
  return {
    genislik: Math.max(1, Math.round(w * oran)),
    yukseklik: Math.max(1, Math.round(h * oran)),
  };
}

const VERTEX_KAYNAK = `
attribute vec2 a_konum;
varying vec2 v_uv;
void main() {
  v_uv = vec2(a_konum.x * 0.5 + 0.5, 0.5 - a_konum.y * 0.5);
  gl_Position = vec4(a_konum, 0.0, 1.0);
}
`;

const FRAGMENT_KAYNAK = `
precision mediump float;
uniform sampler2D u_eski;
uniform vec2 u_piksel;
uniform float u_oran;
uniform float u_yikama;
uniform float u_hayalet;
uniform float u_tohum;
uniform vec3 u_murekkep;
uniform vec3 u_pigment;
varying vec2 v_uv;

float karma(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}

float gurultu(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = karma(i);
  float b = karma(i + vec2(1.0, 0.0));
  float c = karma(i + vec2(0.0, 1.0));
  float d = karma(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

float fbm(vec2 p) {
  float toplam = 0.0;
  float genlik = 0.5;
  for (int i = 0; i < 4; i++) {
    toplam += genlik * gurultu(p);
    p = p * 2.03 + vec2(17.1, 31.7);
    genlik *= 0.5;
  }
  return toplam;
}

float kenarSiddeti(vec2 uv) {
  vec2 dx = vec2(u_piksel.x, 0.0);
  vec2 dy = vec2(0.0, u_piksel.y);
  vec3 tl = texture2D(u_eski, uv - dx - dy).rgb;
  vec3 t  = texture2D(u_eski, uv - dy).rgb;
  vec3 tr = texture2D(u_eski, uv + dx - dy).rgb;
  vec3 l  = texture2D(u_eski, uv - dx).rgb;
  vec3 r  = texture2D(u_eski, uv + dx).rgb;
  vec3 bl = texture2D(u_eski, uv - dx + dy).rgb;
  vec3 b  = texture2D(u_eski, uv + dy).rgb;
  vec3 br = texture2D(u_eski, uv + dx + dy).rgb;
  vec3 gx = -tl - 2.0 * l - bl + tr + 2.0 * r + br;
  vec3 gy = -tl - 2.0 * t - tr + bl + 2.0 * b + br;
  return length(gx) + length(gy);
}

void main() {
  vec4 eski = texture2D(u_eski, v_uv);

  // Kenarlardan merkeze dogru mesafe (kenarda 0, merkezde 1)
  float kenarMesafe = min(min(v_uv.x, 1.0 - v_uv.x), min(v_uv.y, 1.0 - v_uv.y)) * 2.0;
  vec2 merkezFark = (v_uv - 0.5) * vec2(u_oran, 1.0);
  float radyal = clamp(1.0 - length(merkezFark) / (0.65 * max(1.0, u_oran)), 0.0, 1.0);
  float taban = mix(kenarMesafe, radyal, 0.45);

  float doku = fbm(v_uv * vec2(u_oran, 1.0) * 5.2 + vec2(u_tohum, u_tohum * 0.73));
  float maske = clamp(taban * 0.78 + doku * 0.42 - 0.10, 0.0, 1.0);

  float cephe = mix(-0.18, 1.22, u_yikama);
  float eskiOpak = smoothstep(cephe - 0.14, cephe + 0.08, maske);

  // Islak suluboya kenari: gecis cephesinde hafif pigment birikmesi
  float islakKenar = smoothstep(0.15, 0.0, abs(maske - cephe)) * (1.0 - smoothstep(0.86, 1.0, u_yikama));

  // Eski sinirlarin hayalet cizgisi
  float egim = kenarSiddeti(v_uv);
  float cizgi = smoothstep(0.16, 0.46, egim);
  float hayaletOpak = cizgi * u_hayalet * (1.0 - eskiOpak * 0.72) * 0.72;

  float pigmentOpak = islakKenar * 0.24;
  float toplamOpak = clamp(eskiOpak + pigmentOpak + hayaletOpak, 0.0, 1.0);

  vec3 renk = eski.rgb;
  if (toplamOpak > 0.001) {
    float pPay = pigmentOpak / (eskiOpak + pigmentOpak + 0.0001);
    renk = mix(renk, u_pigment, pPay * 0.65);
    float hPay = hayaletOpak / (toplamOpak + 0.0001);
    renk = mix(renk, u_murekkep, hPay);
  }

  gl_FragColor = vec4(renk * toplamOpak, toplamOpak);
}
`;

interface WebGLKaynak {
  tuval: HTMLCanvasElement;
  gl: WebGLRenderingContext;
  program: WebGLProgram;
  tampon: WebGLBuffer;
  doku: WebGLTexture;
  uEski: WebGLUniformLocation | null;
  uPiksel: WebGLUniformLocation | null;
  uOran: WebGLUniformLocation | null;
  uYikama: WebGLUniformLocation | null;
  uHayalet: WebGLUniformLocation | null;
  uTohum: WebGLUniformLocation | null;
  uMurekkep: WebGLUniformLocation | null;
  uPigment: WebGLUniformLocation | null;
}

function derle(gl: WebGLRenderingContext, tur: number, kaynak: string): WebGLShader | null {
  const s = gl.createShader(tur);
  if (!s) return null;
  gl.shaderSource(s, kaynak);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
    gl.deleteShader(s);
    return null;
  }
  return s;
}

function webglKur(): WebGLKaynak | null {
  const tuval = document.createElement('canvas');
  tuval.className = 'atlas-suluboya';
  const gl = tuval.getContext('webgl', {
    alpha: true,
    antialias: false,
    depth: false,
    stencil: false,
    premultipliedAlpha: true,
    preserveDrawingBuffer: false,
  });
  if (!gl) return null;
  const vs = derle(gl, gl.VERTEX_SHADER, VERTEX_KAYNAK);
  const fs = derle(gl, gl.FRAGMENT_SHADER, FRAGMENT_KAYNAK);
  if (!vs || !fs) {
    if (vs) gl.deleteShader(vs);
    if (fs) gl.deleteShader(fs);
    return null;
  }
  const program = gl.createProgram();
  if (!program) {
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    return null;
  }
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program);
    return null;
  }
  const tampon = gl.createBuffer();
  const doku = gl.createTexture();
  if (!tampon || !doku) {
    if (tampon) gl.deleteBuffer(tampon);
    if (doku) gl.deleteTexture(doku);
    gl.deleteProgram(program);
    return null;
  }
  gl.bindBuffer(gl.ARRAY_BUFFER, tampon);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const aKonum = gl.getAttribLocation(program, 'a_konum');
  gl.enableVertexAttribArray(aKonum);
  gl.vertexAttribPointer(aKonum, 2, gl.FLOAT, false, 0, 0);

  gl.bindTexture(gl.TEXTURE_2D, doku);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

  return {
    tuval,
    gl,
    program,
    tampon,
    doku,
    uEski: gl.getUniformLocation(program, 'u_eski'),
    uPiksel: gl.getUniformLocation(program, 'u_piksel'),
    uOran: gl.getUniformLocation(program, 'u_oran'),
    uYikama: gl.getUniformLocation(program, 'u_yikama'),
    uHayalet: gl.getUniformLocation(program, 'u_hayalet'),
    uTohum: gl.getUniformLocation(program, 'u_tohum'),
    uMurekkep: gl.getUniformLocation(program, 'u_murekkep'),
    uPigment: gl.getUniformLocation(program, 'u_pigment'),
  };
}

function temaRenkleri(tema: Tema): { murekkep: [number, number, number]; pigment: [number, number, number] } {
  if (tema === 'koyu') {
    return {
      murekkep: [0.94, 0.78, 0.59],
      pigment: [0.58, 0.36, 0.24],
    };
  }
  return {
    murekkep: [0.44, 0.26, 0.16],
    pigment: [0.58, 0.24, 0.28],
  };
}

export function suluboyaKur(secenek: MotorSecenekleri, sahne: () => Readonly<Sahne>) {
  let kaynak: WebGLKaynak | null | undefined;
  let aktifKare = 0;
  let aktifBitir: (() => void) | undefined;

  function durdur() {
    if (aktifKare) {
      cancelAnimationFrame(aktifKare);
      aktifKare = 0;
    }
    if (aktifBitir) {
      const b = aktifBitir;
      aktifBitir = undefined;
      b();
    }
  }

  function suluboya(gecis: Gecis): Promise<void> {
    if (secenek.azaltilmisHareket || gecis.sinyal.aborted) {
      return Promise.resolve();
    }
    const { onceki, eskiYil, yeniYil, sinyal } = gecis;
    if (!onceki.width || !onceki.height) return Promise.resolve();

    durdur();

    if (kaynak === undefined) {
      kaynak = webglKur();
    }

    return new Promise<void>((resolve) => {
      let bitti = false;
      const ebeveyn = onceki.parentElement;

      const kapat = () => {
        if (bitti) return;
        bitti = true;
        if (aktifKare) {
          cancelAnimationFrame(aktifKare);
          aktifKare = 0;
        }
        aktifBitir = undefined;
        sinyal.removeEventListener('abort', kapat);
        onceki.style.visibility = '';
        onceki.style.opacity = '';
        if (kaynak?.tuval.parentElement) {
          kaynak.tuval.remove();
        }
        resolve();
      };

      aktifBitir = kapat;
      sinyal.addEventListener('abort', kapat, { once: true });

      const baslangic = performance.now();

      // WebGL yoksa 2D/CSS solma yedegi
      if (!kaynak || !ebeveyn) {
        const adimYedek = (simdi: number) => {
          if (bitti || sinyal.aborted) return;
          const d = suluboyaDurumu(simdi - baslangic);
          onceki.style.opacity = String(1 - d.yikama);
          if (d.bitti) {
            kapat();
            return;
          }
          aktifKare = requestAnimationFrame(adimYedek);
        };
        aktifKare = requestAnimationFrame(adimYedek);
        return;
      }

      const k = kaynak;
      const { genislik, yukseklik } = tuvalOlcegi(onceki.width, onceki.height);
      if (k.tuval.width !== genislik || k.tuval.height !== yukseklik) {
        k.tuval.width = genislik;
        k.tuval.height = yukseklik;
      }

      onceki.style.visibility = 'hidden';
      ebeveyn.append(k.tuval);

      const { gl } = k;
      gl.viewport(0, 0, genislik, yukseklik);
      gl.useProgram(k.program);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, k.doku);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, onceki);

      const renkler = temaRenkleri(sahne().tema);
      const tohum = Math.abs((eskiYil * 37 + yeniYil * 17) % 1000) * 0.13 + 1.7;
      gl.uniform1i(k.uEski, 0);
      gl.uniform2f(k.uPiksel, 1.35 / genislik, 1.35 / yukseklik);
      gl.uniform1f(k.uOran, genislik / yukseklik);
      gl.uniform1f(k.uTohum, tohum);
      gl.uniform3f(k.uMurekkep, ...renkler.murekkep);
      gl.uniform3f(k.uPigment, ...renkler.pigment);

      const adim = (simdi: number) => {
        if (bitti || sinyal.aborted) return;
        const d = suluboyaDurumu(simdi - baslangic);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.uniform1f(k.uYikama, d.yikama);
        gl.uniform1f(k.uHayalet, d.hayalet);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        if (d.bitti) {
          kapat();
          return;
        }
        aktifKare = requestAnimationFrame(adim);
      };
      aktifKare = requestAnimationFrame(adim);
    });
  }

  function yokEt() {
    durdur();
    if (kaynak) {
      const { gl, program, tampon, doku, tuval } = kaynak;
      gl.deleteTexture(doku);
      gl.deleteBuffer(tampon);
      gl.deleteProgram(program);
      tuval.remove();
      kaynak = null;
    }
  }

  return { suluboya, yokEt };
}
