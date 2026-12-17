// Rastreamento da pose no navegador com o MediaPipe (arquivos locais, nada sai do aparelho).
// Segue as regras do rastreamento da skill (nucleo.rastrear): modo vídeo, até 2 pessoas com confiança 0,5,
// escolhe no 1º quadro a pessoa mais alta na imagem e depois a mais próxima da anterior; reduz os quadros
// por segundo pela metade enquanto passar do limite do teste; lado maior até 1280 px (1600 se deitado).
import { PoseLandmarker } from "../vendor/mediapipe/vision_bundle.mjs";
import { evento } from "./util.js";

const RAIZ = new URL("../", import.meta.url);
const WASM = {
  wasmLoaderPath: new URL("vendor/mediapipe/wasm/vision_wasm_internal.js", RAIZ).href,
  wasmBinaryPath: new URL("vendor/mediapipe/wasm/vision_wasm_internal.wasm", RAIZ).href,
};
export const MODELO = { rapida: "modelos/pose_landmarker_lite.task", normal: "modelos/pose_landmarker_full.task" };

// um detector novo por análise (o modo vídeo exige tempos crescentes e guarda o rastreio anterior)
export async function criarDetector(precisao = "normal", { gpu = true } = {}) {
  const op = delegate => ({
    baseOptions: { modelAssetPath: new URL(MODELO[precisao] || MODELO.normal, RAIZ).href, delegate },
    runningMode: "VIDEO", numPoses: 2,
    minPoseDetectionConfidence: 0.5, minPosePresenceConfidence: 0.5, minTrackingConfidence: 0.5,
  });
  if (gpu) {
    try { return await PoseLandmarker.createFromOptions(WASM, op("GPU")); }
    catch (e) { console.warn("GPU indisponível para o MediaPipe; usando CPU.", e); }
  }
  return PoseLandmarker.createFromOptions(WASM, op("CPU"));
}

export function dimsProcesso(w, h, ladoMax) {
  const esc = Math.min(1.0, ladoMax / Math.max(w, h));
  return [Math.round(w * esc / 2) * 2, Math.round(h * esc / 2) * 2];
}

// escolha da pessoa: no 1º quadro a de maior altura na imagem; depois a de centro (ombros e quadris)
// mais próximo do anterior
export class Seletor {
  constructor(w, h) { this.w = w; this.h = h; this.centro = null; }
  escolher(poses) {
    if (!poses || !poses.length) return null;
    let melhor = null, chave = null;
    for (let k = 0; k < poses.length; k++) {
      const lm = poses[k], a = new Float64Array(66);
      let mn = Infinity, mx = -Infinity;
      for (let j = 0; j < 33; j++) {
        a[2 * j] = lm[j].x * this.w; a[2 * j + 1] = lm[j].y * this.h;
        if (a[2 * j + 1] < mn) mn = a[2 * j + 1];
        if (a[2 * j + 1] > mx) mx = a[2 * j + 1];
      }
      const c = [(a[22] + a[24] + a[46] + a[48]) / 4, (a[23] + a[25] + a[47] + a[49]) / 4];
      const v = this.centro === null ? -(mx - mn) : Math.hypot(c[0] - this.centro[0], c[1] - this.centro[1]);
      if (chave === null || v < chave) { chave = v; melhor = { k, a, c, lm }; }
    }
    this.centro = melhor.c;
    return melhor;
  }
}
// visibilidade como na skill: min(visibility or 0, presence or 1)
const visDe = p => Math.min(p.visibility || 0, p.presence || 1);

// ------------------------------------------------------------------ quadros por segundo do arquivo
// MP4/MOV: lê a tabela de tempos (stts) da trilha de vídeo; é o "avg_frame_rate" do ffprobe
async function caixasBlob(blob, ini, fim, max = 4000) {
  const out = [];
  let pos = ini;
  while (pos + 8 <= fim && out.length < max) {
    const dv = new DataView(await blob.slice(pos, Math.min(pos + 16, fim)).arrayBuffer());
    let tam = dv.getUint32(0), h = 8;
    const tipo = String.fromCharCode(dv.getUint8(4), dv.getUint8(5), dv.getUint8(6), dv.getUint8(7));
    if (tam === 1 && dv.byteLength >= 16) { tam = Number(dv.getBigUint64(8)); h = 16; }
    else if (tam === 0) tam = fim - pos;
    if (tam < h) break;
    out.push({ tipo, ini: pos, h, fim: pos + tam });
    pos += tam;
  }
  return out;
}
function caixas(dv, ini, fim) {
  const out = [];
  let pos = ini;
  while (pos + 8 <= fim) {
    let tam = dv.getUint32(pos), h = 8;
    const tipo = String.fromCharCode(dv.getUint8(pos + 4), dv.getUint8(pos + 5), dv.getUint8(pos + 6), dv.getUint8(pos + 7));
    if (tam === 1) { tam = Number(dv.getBigUint64(pos + 8)); h = 16; } else if (tam === 0) tam = fim - pos;
    if (tam < h || pos + tam > fim) break;
    out.push({ tipo, ini: pos, h, fim: pos + tam });
    pos += tam;
  }
  return out;
}
const filho = (dv, c, tipo) => (c ? caixas(dv, c.ini + c.h, c.fim).find(x => x.tipo === tipo) : null);

export async function fpsDoArquivo(blob) {
  try {
    const moov = (await caixasBlob(blob, 0, blob.size)).find(c => c.tipo === "moov");
    if (!moov || moov.fim - moov.ini > 64e6) return null;
    const dv = new DataView(await blob.slice(moov.ini, moov.fim).arrayBuffer());
    const raiz = { ini: 0, h: moov.h, fim: dv.byteLength };
    for (const trak of caixas(dv, raiz.h, raiz.fim).filter(c => c.tipo === "trak")) {
      const mdia = filho(dv, trak, "mdia"), hdlr = filho(dv, mdia, "hdlr");
      if (!hdlr) continue;
      const p = hdlr.ini + hdlr.h + 8;
      if (String.fromCharCode(dv.getUint8(p), dv.getUint8(p + 1), dv.getUint8(p + 2), dv.getUint8(p + 3)) !== "vide") continue;
      const mdhd = filho(dv, mdia, "mdhd");
      const ver = dv.getUint8(mdhd.ini + mdhd.h);
      const escala = dv.getUint32(mdhd.ini + mdhd.h + (ver === 1 ? 20 : 12));
      const stts = filho(dv, filho(dv, filho(dv, mdia, "minf"), "stbl"), "stts");
      if (!stts) continue;
      const b = stts.ini + stts.h, ne = dv.getUint32(b + 4);
      let amostras = 0, soma = 0;
      for (let k = 0; k < ne; k++) { const c = dv.getUint32(b + 8 + 8 * k), d = dv.getUint32(b + 12 + 8 * k); amostras += c; soma += c * d; }
      if (amostras > 1 && soma > 0 && escala > 0) {
        const fps = amostras * escala / soma;
        if (fps > 5 && fps < 260) return fps;
      }
    }
  } catch (e) { console.warn("não consegui ler a taxa de quadros do arquivo", e); }
  return null;
}

// outros formatos: mede pelo tempo de mídia de cada quadro apresentado (requestVideoFrameCallback)
const TAXAS = [23.976, 24, 25, 29.97, 30, 48, 50, 59.94, 60, 90, 100, 119.88, 120, 240];
export async function medirFps(v) {
  if (!("requestVideoFrameCallback" in HTMLVideoElement.prototype)) return null;
  const tempos = [];
  const fim = performance.now() + 2500;
  v.playbackRate = 0.25;
  try { await v.play(); } catch { return null; }
  await new Promise(ok => {
    const cb = (_, meta) => {
      tempos.push(meta.mediaTime);
      if (tempos.length >= 24 || performance.now() > fim || v.ended) ok(); else v.requestVideoFrameCallback(cb);
    };
    v.requestVideoFrameCallback(cb);
    setTimeout(ok, 2600);
  });
  v.pause(); v.playbackRate = 1;
  const d = [];
  for (let i = 1; i < tempos.length; i++) { const x = tempos[i] - tempos[i - 1]; if (x > 1e-4) d.push(x); }
  if (d.length < 3) return null;
  d.sort((a, b) => a - b);
  const base = d[Math.floor(d.length * 0.25)];   // o passo mais comum entre os menores
  const fps = 1 / base;
  const perto = TAXAS.find(t => Math.abs(t - fps) / t < 0.03);
  return perto || (fps > 5 && fps < 260 ? fps : null);
}

// ------------------------------------------------------------------ abrir e percorrer um vídeo
export async function abrirVideo(fonte) {
  const v = document.createElement("video");
  v.muted = true; v.playsInline = true; v.preload = "auto";
  v.setAttribute("aria-hidden", "true");
  v.style.cssText = "position:fixed;left:0;top:0;width:4px;height:4px;opacity:0.01;pointer-events:none;z-index:-1";
  document.body.append(v);
  const url = typeof fonte === "string" ? fonte : URL.createObjectURL(fonte);
  const fechar = () => { v.pause(); v.removeAttribute("src"); v.load(); v.remove(); if (url !== fonte) URL.revokeObjectURL(url); };
  v.src = url;
  try {
    await Promise.race([evento(v, "loadedmetadata", 30000),
      evento(v, "error", 30000).then(() => { throw new Error("o navegador não conseguiu abrir este vídeo. Use MP4 (H.264) ou grave pelo próprio app."); })]);
    let dur = v.duration;
    if (!Number.isFinite(dur) || dur <= 0) {   // webm gravado pelo navegador não traz a duração
      v.currentTime = 1e7;
      await Promise.race([evento(v, "durationchange", 8000), evento(v, "seeked", 8000)]).catch(() => {});
      dur = v.duration;
      if (!Number.isFinite(dur) || dur <= 0) dur = v.currentTime || 0;
    }
    await buscar(v, 0);
    if (v.readyState < 2) await evento(v, "loadeddata", 15000).catch(() => {});
    if (!v.videoWidth) throw new Error("o arquivo não tem imagem de vídeo.");
    return { v, url, dur, w: v.videoWidth, h: v.videoHeight, fechar };
  } catch (e) { fechar(); throw e; }
}

export function buscar(v, t, prazo = 10000) {
  return new Promise(ok => {
    if (v.readyState >= 2 && Math.abs(v.currentTime - t) < 1e-6) { ok(); return; }
    let feito = false;
    const fim = () => { if (feito) return; feito = true; clearTimeout(tm); v.removeEventListener("seeked", fim); ok(); };
    const tm = setTimeout(fim, prazo);
    v.addEventListener("seeked", fim);
    v.currentTime = t;
  });
}

// Rastreia um arquivo de vídeo quadro a quadro. camLenta: qps em que foi gravado um vídeo já desacelerado
// (ex.: 240), para os tempos saírem em tempo real.
export async function rastrearArquivo(fonte, op = {}) {
  const { precisao = "normal", fpsMax = 60, quadrosMax = 1800, ladoMax = 1280, camLenta = null,
    aoProgresso = () => {}, sinal = null, fpsConhecido = null } = op;
  const V = await abrirVideo(fonte);
  let det = null;
  try {
    const { v, dur, w, h } = V;
    let fpsArq = fpsConhecido || (typeof fonte !== "string" ? await fpsDoArquivo(fonte) : null);
    let medido = false;
    if (!fpsArq) { fpsArq = await medirFps(v); medido = !!fpsArq; await buscar(v, 0); }
    const fpsPadrao = !fpsArq;
    fpsArq = fpsArq || 30;
    const fator = camLenta && camLenta > fpsArq * 1.2 ? camLenta / fpsArq : 1;
    let fps = fpsArq * fator;
    const durReal = dur / fator;
    while (fps > fpsMax + 0.5 || (durReal * fps > quadrosMax && fps > 31)) fps /= 2.0;
    const passo = fator / fps;   // segundos de arquivo entre quadros analisados
    const lado = w > h ? Math.max(ladoMax, 1600) : ladoMax;
    const [W, H] = dimsProcesso(w, h, lado);
    const n = Math.max(1, Math.floor(dur / passo + 0.5));
    aoProgresso({ fase: "modelo", i: 0, n });
    det = await criarDetector(precisao);
    const tela = document.createElement("canvas");
    tela.width = W; tela.height = H;
    const ctx = tela.getContext("2d", { alpha: false });
    const xy = new Float32Array(n * 66).fill(NaN), z = new Float32Array(n * 33).fill(NaN), vis = new Float32Array(n * 33);
    const sel = new Seletor(W, H);
    const dentro = 0.25 / fpsArq;   // cai no meio do quadro, não na borda
    let ultimo = -1, achados = 0, t0 = performance.now();
    for (let i = 0; i < n; i++) {
      if (sinal?.aborted) throw new DOMException("análise cancelada", "AbortError");
      await buscar(v, Math.min(i * passo + dentro, Math.max(0, dur - 0.001)));
      ctx.drawImage(v, 0, 0, W, H);
      let ts = Math.round(i * 1000 / fps);
      if (ts <= ultimo) ts = ultimo + 1;
      ultimo = ts;
      const res = det.detectForVideo(tela, ts);
      const e = sel.escolher(res.landmarks);
      if (e) {
        achados++;
        for (let j = 0; j < 33; j++) {
          xy[(i * 33 + j) * 2] = e.a[2 * j]; xy[(i * 33 + j) * 2 + 1] = e.a[2 * j + 1];
          z[i * 33 + j] = e.lm[j].z; vis[i * 33 + j] = visDe(e.lm[j]);
        }
      }
      if (i % 4 === 0 || i === n - 1) {
        const dt = (performance.now() - t0) / 1000;
        aoProgresso({ fase: "rastreando", i: i + 1, n, achados, resta: i > 8 ? dt / (i + 1) * (n - i - 1) : null });
        await new Promise(r => setTimeout(r, 0));
      }
    }
    return {
      n, fps, w: W, h: H, xy, z, vis,
      info: { w, h, fps: fpsArq * fator, dur: durReal, rot: 0, codec: "", trc: "", fonte: "navegador",
        fps_arquivo: fpsArq, camera_lenta: fator > 1 ? camLenta : null, fps_estimado: medido || fpsPadrao, fps_padrao: fpsPadrao },
      passoArquivo: passo, durArquivo: dur,
    };
  } finally {
    try { det?.close(); } catch { /* nada */ }
    V.fechar();
  }
}

// ------------------------------------------------------------------ câmera ao vivo
// Roda o modelo em cada quadro novo da câmera; enquanto grava, guarda os pontos com o tempo de cada quadro.
export class RastreioAoVivo {
  constructor(video, { precisao = "rapida", aoQuadro = () => {} } = {}) {
    this.video = video; this.precisao = precisao; this.aoQuadro = aoQuadro;
    this.rodando = false; this.gravando = false; this.amostras = []; this.ultimoTs = 0; this.sel = null;
    this.qps = 0; this._marcas = [];
  }
  async iniciar() {
    this.det = await criarDetector(this.precisao);
    this.rodando = true;
    const passo = () => {
      if (!this.rodando) return;
      try { this._quadro(); } catch (e) { console.warn(e); }
      this._agendar(passo);
    };
    this._agendar(passo);
  }
  _agendar(fn) {
    if (this.video.requestVideoFrameCallback) this.video.requestVideoFrameCallback(fn);
    else requestAnimationFrame(fn);
  }
  _quadro() {
    const v = this.video;
    if (v.readyState < 2 || !v.videoWidth) return;
    if (!this.sel || this.sel.w !== v.videoWidth || this.sel.h !== v.videoHeight) this.sel = new Seletor(v.videoWidth, v.videoHeight);
    const agora = performance.now();
    let ts = Math.round(agora);
    if (ts <= this.ultimoTs) ts = this.ultimoTs + 1;
    this.ultimoTs = ts;
    const res = this.det.detectForVideo(v, ts);
    const e = this.sel.escolher(res.landmarks);
    const a = { t: agora / 1000, xy: null, z: null, vis: null, w: v.videoWidth, h: v.videoHeight };
    if (e) {
      a.xy = e.a;
      a.z = Float64Array.from(e.lm, p => p.z);
      a.vis = Float64Array.from(e.lm, visDe);
    }
    this._marcas.push(agora);
    while (this._marcas.length && agora - this._marcas[0] > 1000) this._marcas.shift();
    this.qps = this._marcas.length;
    if (this.gravando) this.amostras.push(a);
    this.aoQuadro(a);
  }
  comecarGravacao(t0 = performance.now() / 1000) { this.amostras = []; this.t0 = t0; this.gravando = true; }
  pararGravacao(t1 = performance.now() / 1000) { this.gravando = false; this.t1 = t1; return this.amostras; }
  parar() { this.rodando = false; this.gravando = false; try { this.det?.close(); } catch { /* nada */ } this.det = null; }
}

// Amostras da câmera (tempos irregulares) -> quadros com tempo fixo, no formato da análise.
// Interpola entre dois quadros com pessoa encontrada; lacunas maiores ficam vazias (NaN).
export function reamostrar(amostras, t0, t1, { fpsMax = 60, quadrosMax = 1800, ladoMax = 1280 } = {}) {
  const ok = amostras.filter(a => a.t >= t0 - 0.2 && a.t <= t1 + 0.2).sort((a, b) => a.t - b.t);
  if (ok.length < 2) throw new Error("a gravação ficou curta demais para analisar.");
  const dts = [];
  for (let i = 1; i < ok.length; i++) dts.push(ok[i].t - ok[i - 1].t);
  dts.sort((a, b) => a - b);
  const med = dts[Math.floor(dts.length / 2)] || 1 / 30;
  let fps = Math.max(10, Math.min(60, Math.round(1 / med)));
  const T = t1 - t0;
  while (fps > fpsMax + 0.5 || (T * fps > quadrosMax && fps > 31)) fps /= 2.0;
  const w0 = ok[0].w, h0 = ok[0].h;
  const lado = w0 > h0 ? Math.max(ladoMax, 1600) : ladoMax;
  const [W, H] = dimsProcesso(w0, h0, lado);
  const ex = W / w0, ey = H / h0;
  const n = Math.max(1, Math.floor(T * fps));
  const xy = new Float32Array(n * 66).fill(NaN), z = new Float32Array(n * 33).fill(NaN), vis = new Float32Array(n * 33);
  let j = 0;
  for (let k = 0; k < n; k++) {
    const tau = t0 + k / fps;
    while (j < ok.length - 2 && ok[j + 1].t <= tau) j++;
    const a = ok[j], b = ok[j + 1];
    let fonte = null, peso = 0;
    if (a.xy && b.xy && b.t - a.t < 0.25 && tau >= a.t && tau <= b.t) { fonte = "interp"; peso = (tau - a.t) / Math.max(1e-6, b.t - a.t); }
    else {
      const perto = Math.abs(tau - a.t) <= Math.abs(b.t - tau) ? a : b;
      if (perto.xy && Math.abs(perto.t - tau) <= 1.5 / fps) fonte = perto;
    }
    if (!fonte) continue;
    for (let q = 0; q < 33; q++) {
      if (fonte === "interp") {
        xy[(k * 33 + q) * 2] = (a.xy[2 * q] + (b.xy[2 * q] - a.xy[2 * q]) * peso) * ex;
        xy[(k * 33 + q) * 2 + 1] = (a.xy[2 * q + 1] + (b.xy[2 * q + 1] - a.xy[2 * q + 1]) * peso) * ey;
        z[k * 33 + q] = a.z[q] + (b.z[q] - a.z[q]) * peso;
        vis[k * 33 + q] = Math.min(a.vis[q], b.vis[q]);
      } else {
        xy[(k * 33 + q) * 2] = fonte.xy[2 * q] * ex; xy[(k * 33 + q) * 2 + 1] = fonte.xy[2 * q + 1] * ey;
        z[k * 33 + q] = fonte.z[q]; vis[k * 33 + q] = fonte.vis[q];
      }
    }
  }
  return { n, fps, w: W, h: H, xy, z, vis,
    info: { w: w0, h: h0, fps: 1 / med, dur: T, rot: 0, codec: "", trc: "", fonte: "camera" }, passoArquivo: 1 / fps, durArquivo: T };
}
