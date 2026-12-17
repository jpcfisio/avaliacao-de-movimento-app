// Comparar dois vídeos lado a lado e sincronizados (antes e depois, lado direito e esquerdo, paciente e
// modelo). Cada lado é uma avaliação gravada (com esqueleto e ângulos) ou um vídeo do celular (só a imagem).
// O tempo do B segue o do A com uma diferença ajustável quadro a quadro, ou alinhada pelo pico do movimento.
import { esc, $, $$, avisar, f, dataBR, horaBR, baixar, nomeArquivo, hoje } from "../util.js";
import * as db from "../db.js";
import { abre, nomeRec } from "./comum.js";
import { esqueleto, rotulos, pxTela, borrarRosto } from "../desenho.js";
import { pontosNoQuadro, quadroNoTempo, tempoDoQuadro, rotulosCor } from "../analise.js";
import * as LV from "../motor/livre.js";
import { Relogio } from "../relogio.js";

const LADOS = ["A", "B"];
const vistaLivre = v => (v === "sagital" ? "sagital" : "frontal");
const PICO = ["joelho", "quadril", "tornozelo", "cotovelo", "ombro", "tronco"];   // ordem para alinhar pelo pico

function esperar(v, evs, ms) {
  return new Promise(ok => {
    const fim = () => { clearTimeout(tm); for (const e of evs) v.removeEventListener(e, fim); ok(); };
    const tm = setTimeout(fim, ms);
    for (const e of evs) v.addEventListener(e, fim);
  });
}
// espera a imagem do vídeo e acerta a duração dos webm gravados pelo navegador (vêm sem duração)
async function prepararVideo(v) {
  if (v.readyState < 1) await esperar(v, ["loadedmetadata", "error"], 20000);
  if (v.error) throw new Error("o navegador não conseguiu abrir este vídeo. Use MP4 (H.264).");
  if (!Number.isFinite(v.duration) || v.duration <= 0) {
    v.currentTime = 1e7;
    await esperar(v, ["durationchange", "seeked"], 8000);
    v.currentTime = 0;
    await esperar(v, ["seeked"], 5000);
  }
  if (v.readyState < 2) await esperar(v, ["loadeddata"], 15000);
}
const durDe = o => (o.v instanceof Relogio ? o.v.duration : (Number.isFinite(o.v?.duration) && o.v.duration > 0 ? o.v.duration : (o.R ? tempoDoQuadro(o.R, o.R.n - 1) + o.R.passo : 0)));
const passoDe = o => (o.R?.passo || 1 / 30);

export async function comparar(el, p, q) {
  const ps = await db.pacientes();
  const aj = await db.ajustes();
  const recA0 = q.a ? await db.avaliacao(q.a) : null;
  let pac = ps.find(x => x.id === (q.p || recA0?.paciente)) || null;
  const volta = recA0 ? [`#/resultado/${recA0.id}`, nomeRec(recA0)] : [`#/livre${pac ? `?p=${encodeURIComponent(pac.id)}` : ""}`, "Avaliação livre"];
  const ladoHTML = L => `<div class="comp-lado" id="lado${L}">
    <div class="comp-topo"><span class="comp-letra" aria-hidden="true">${L}</span>
      <select id="rec${L}" aria-label="Avaliação gravada no lado ${L}"><option value="">Avaliação gravada…</option></select>
      <label class="botao pequeno comp-arq">Vídeo do celular<input type="file" id="arq${L}" accept="video/*" class="arq-oculto"></label></div>
    <div class="tela-video comp-tela" id="tv${L}"><p class="comp-vazio">Escolha uma avaliação gravada ou um vídeo do celular.</p></div>
    <div class="comp-info"><span class="comp-nome" id="nome${L}"></span><span class="nota" id="t${L}"></span></div>
    <div class="controles comp-ajuste" id="aj${L}" hidden><button class="pequeno" type="button" data-ajuste="${L}" data-k="-1" aria-label="Voltar um quadro só no ${L}">◀ só ${L}</button><button class="pequeno" type="button" data-ajuste="${L}" data-k="1" aria-label="Avançar um quadro só no ${L}">só ${L} ▶</button><button class="pequeno" type="button" data-espelho="${L}" aria-pressed="false">Espelhar</button></div>
    <div class="comp-vals" id="vals${L}"></div>
  </div>`;
  el.innerHTML = `${abre({ titulo: "Comparar dois vídeos", sub: "Lado a lado e sincronizados, com o esqueleto e os ângulos das avaliações gravadas.", volta })}
  <section class="band"><div class="miolo">
    <div class="grade2">
      <div class="campo"><label for="pac">Paciente</label><select id="pac"><option value="">Sem paciente (só vídeos do celular)</option>${ps.map(x => `<option value="${esc(x.id)}" ${x.id === pac?.id ? "selected" : ""}>${esc(x.nome)}</option>`).join("")}</select><small>As avaliações gravadas do paciente aparecem em cada lado.</small></div>
      <div class="campo"><label for="conj">Ângulos no vídeo</label><select id="conj">${Object.entries(LV.CONJUNTOS).map(([k, c]) => `<option value="${k}">${esc(c.nome)}</option>`).join("")}</select></div>
    </div>
    <div class="comp-grade" id="grade">${LADOS.map(ladoHTML).join("")}</div>
    <div id="ctl" hidden>
      <div class="controles"><button class="prim pequeno" id="tocar" type="button">Tocar os dois</button>
        <input type="range" id="tempo" min="0" max="1" step="0.001" value="0" aria-label="Momento (tempo do vídeo A)" style="flex:1 1 200px">
        <div class="seg" role="group" aria-label="Velocidade">${[0.25, 0.5, 1].map(s => `<button type="button" data-vel="${s}" aria-pressed="${s === 0.5}">${f(s, 2)}×</button>`).join("")}</div>
        <button class="pequeno" id="volta1" type="button" aria-label="Os dois um quadro para trás">◀ quadro</button><button class="pequeno" id="vai1" type="button" aria-label="Os dois um quadro para a frente">quadro ▶</button></div>
      <div class="controles"><button class="pequeno" id="alinhar" type="button">Alinhar pelo pico do movimento</button><button class="pequeno" id="zerar" type="button">Começar juntos</button>
        <button class="pequeno" id="trocar" type="button">Trocar A e B</button><button class="pequeno" id="empilhar" type="button" aria-pressed="false">Um sobre o outro</button>
        <label class="check" style="margin:0"><input type="checkbox" id="esq" checked><span>Esqueleto e ângulos</span></label></div>
      <p class="nota" id="sinc" aria-live="polite"></p>
      <div class="botoes"><button id="baixar-img" type="button">Baixar a imagem lado a lado</button><button class="prim" id="guardar" type="button">Guardar no laudo</button></div>
      <p class="nota" id="guardar-nota"></p>
    </div>
    <details class="como"><summary>Como comparar</summary><ol class="lista nota">
      <li>Escolha o que vai em cada lado: uma avaliação gravada do paciente (com esqueleto e ângulos) ou um vídeo do celular.</li>
      <li>“Alinhar pelo pico” acerta os dois no momento de maior flexão do joelho (ou da articulação que mais se move). Para acertar à mão, pause e use “◀ só B” e “só B ▶” até os dois ficarem no mesmo instante do movimento.</li>
      <li>“Espelhar” vira a imagem: útil para comparar o lado direito filmado de um lado com o esquerdo filmado do outro.</li>
      <li>“Guardar no laudo” salva a imagem lado a lado do instante atual na avaliação do lado A.</li></ol></details>
  </div></section>`;

  const lados = Object.fromEntries(LADOS.map(L => [L, { L, fonte: null, rec: null, R: null, vista: null, postura: null, S: null, ctxS: null, v: null, cv: null, cx: null, url: null, espelho: false, nome: "" }]));
  let off = 0, vel = 0.5, mostrar = true, vivo = true, ultimoTexto = 0, recs = [];
  const conj = () => $("#conj", el).value;
  const idsDe = o => (o.R ? LV.conjunto(conj(), o.vista, o.postura) : []);
  // valores do quadro i a partir das séries (os mesmos números do painel e do resultado)
  const valsDe = (o, i) => Object.fromEntries(Object.entries(o.S || {}).map(([id, ls]) => [id, Object.fromEntries(Object.entries(ls).map(([l, y]) => [l, y[i]]))]));
  const pronto = () => !!(lados.A.v && lados.B.v);

  // ------- lista de avaliações com esqueleto do paciente
  async function listar() {
    recs = pac ? (await db.avaliacoes(pac.id)).filter(r => r.replay?.xy && r.replay.n && !r.replay.mao).sort((a, b) => (b.data + b.criado).localeCompare(a.data + a.criado)) : [];
    for (const L of LADOS) {
      const s = $(`#rec${L}`, el), atual = lados[L].rec?.id || "";
      s.innerHTML = `<option value="">${recs.length ? "Avaliação gravada…" : (pac ? "Sem avaliações gravadas" : "Escolha o paciente")}</option>${recs.map(r => `<option value="${esc(r.id)}" ${r.id === atual ? "selected" : ""}>${esc(`${nomeRec(r)} · ${dataBR(r.data)} ${horaBR(r.criado)}`)}</option>`).join("")}`;
      s.disabled = !recs.length;
    }
  }

  // ------- carregar um lado
  function limpar(o) {
    o.v?.pause?.();
    if (o.url) URL.revokeObjectURL(o.url);
    Object.assign(o, { fonte: null, rec: null, R: null, vista: null, postura: null, S: null, ctxS: null, v: null, cv: null, cx: null, url: null, nome: "" });
  }
  async function carregar(L, fonte) {
    const o = lados[L], tv = $(`#tv${L}`, el);
    limpar(o);
    o.fonte = fonte;
    tv.innerHTML = `<p class="comp-vazio">Abrindo…</p>`;
    try {
      let blob = null;
      if (fonte.rec) {
        const rec = fonte.rec;
        o.rec = rec; o.R = rec.replay; o.vista = vistaLivre(rec.resultado?.vista); o.postura = rec.resultado?.postura || null;
        const xy = LV.descompactarXY(o.R.xy);
        o.ctxS = LV.contextoSerie(xy, o.R.n, o.R.fps);
        o.S = {};
        for (const s of LV.seriesLivre(xy, o.R.n, o.R.fps, o.vista, o.ctxS, o.postura)) (o.S[s.id] ||= {})[s.lado] = s.serie;
        o.nome = `${nomeRec(rec)} · ${dataBR(rec.data)}`;
        blob = rec.video ? await db.arquivo(rec.video) : null;
      } else { blob = fonte.arquivo; o.nome = fonte.arquivo.name; }
      if (blob) {
        o.url = URL.createObjectURL(blob);
        tv.classList.remove("so-esqueleto");
        tv.innerHTML = `<video playsinline muted preload="auto" src="${o.url}"></video><canvas width="16" height="9"></canvas>`;
        o.v = $("video", tv);
        await prepararVideo(o.v);
      } else {
        o.v = new Relogio(o.R);
        tv.classList.add("so-esqueleto");
        tv.innerHTML = `<canvas width="${o.R.w}" height="${o.R.h}"></canvas>`;
      }
      o.cv = $("canvas", tv); o.cx = o.cv.getContext("2d");
      tv.classList.toggle("espelho", o.espelho);
      o.v.playbackRate = vel;
      o.v.addEventListener?.("seeked", () => { ultimoTexto = 0; });
      if (L === "A") {
        o.v.addEventListener("play", () => { $("#tocar", el).textContent = "Pausar"; });
        o.v.addEventListener("pause", () => { $("#tocar", el).textContent = "Tocar os dois"; lados.B.v?.pause(); });
      }
      $(`#nome${L}`, el).textContent = o.nome + (o.rec && !o.rec.video ? " · só esqueleto" : "") + (!o.R ? " · sem esqueleto" : "");
      $(`#nome${L}`, el).title = o.rec && !o.rec.video ? "O vídeo desta avaliação ficou no aparelho onde foi gravado: aparece só o esqueleto." : "";
      $(`#aj${L}`, el).hidden = false;
      $(`#rec${L}`, el).value = o.rec?.id || "";
    } catch (e) {
      console.error(e);
      limpar(o);
      tv.innerHTML = `<p class="comp-vazio erro">Não consegui abrir: ${esc(e.message)}</p>`;
      $(`#aj${L}`, el).hidden = true;
      $(`#nome${L}`, el).textContent = "";
    }
    $("#ctl", el).hidden = !pronto();
    if (pronto()) {
      $("#tempo", el).max = String(Math.max(0.001, durDe(lados.A) - 0.001));
      ir(lados.A.v.currentTime || 0);
    }
    atualizarBotoes();
  }

  // ------- sincronia: tB = tA + off
  function seguirB(forcar = false) {
    const a = lados.A.v, b = lados.B.v;
    if (!a || !b) return;
    const t = a.currentTime + off, d = durDe(lados.B);
    if (t < 0 || t > d - 0.02) {   // fora do vídeo B: B espera parado na ponta
      if (!b.paused) b.pause();
      const tt = Math.max(0, Math.min(d - 0.001, t));
      if (Math.abs(b.currentTime - tt) > 0.03) b.currentTime = tt;
      return;
    }
    if (a.paused || forcar) { if (Math.abs(b.currentTime - t) > 0.004) b.currentTime = t; return; }
    if (b.paused) { b.currentTime = t; b.playbackRate = vel; b.play().catch(() => {}); return; }
    const dif = t - b.currentTime;   // deriva: corrige pela velocidade; salto só se grande
    if (Math.abs(dif) > 0.3) b.currentTime = t;
    else b.playbackRate = vel * (1 + Math.max(-0.2, Math.min(0.2, dif * 1.5)));
  }
  function ir(tA) {
    const a = lados.A.v;
    if (!a) return;
    a.pause(); lados.B.v?.pause();
    a.currentTime = Math.max(0, Math.min(durDe(lados.A) - 0.001, tA));
    seguirB(true);
    textoSinc();
  }
  function textoSinc() {
    $("#sinc", el).textContent = pronto() ? (Math.abs(off) < 0.0005 ? "Sincronia: os dois no mesmo tempo de vídeo." : `Sincronia: B = A ${off > 0 ? "+" : "−"} ${f(Math.abs(off), 2)} s.`) : "";
  }

  // ------- desenho
  function pintar(o) {
    if (!o.v || !o.cv) return;
    const v = o.v, cv = o.cv, cx = o.cx;
    const w = v.videoWidth || o.R?.w || 16, h = v.videoHeight || o.R?.h || 9;
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    if (v instanceof Relogio) { cx.fillStyle = "#1c261b"; cx.fillRect(0, 0, w, h); } else cx.clearRect(0, 0, w, h);
    if (!mostrar || !o.R) return;
    const i = quadroNoTempo(o.R, v.currentTime), pts = pontosNoQuadro(o.R, i);
    if (!pts) return;
    const e = w / o.R.w, k = pxTela(cv);
    esqueleto(cx, pts, { esc: e, espessura: Math.max(2, 3 * k) });
    rotulos(cx, pts, rotulosCor(LV.rotulosQuadro(pts, o.vista, { d: o.ctxS.d[i], r: o.ctxS.r[i] }, idsDe(o), { postura: o.postura, valores: valsDe(o, i) })), { esc: e, fonte: Math.round(14 * k), espelhado: o.espelho });
  }
  const grau = v => (Number.isFinite(v) ? `${Math.round(v)}°` : "—");
  function valores(o) {
    const box = $(`#vals${o.L}`, el);
    if (!o.R) { box.innerHTML = o.v ? `<p class="nota">Vídeo do celular: sem esqueleto. Para ver os ângulos, analise o vídeo na avaliação livre.</p>` : ""; return; }
    const i = quadroNoTempo(o.R, o.v.currentTime);
    const fams = idsDe(o).map(id => LV.FAMILIA[id]).filter(Boolean);
    const lados2 = fams.some(F => F.lados);
    box.innerHTML = `${lados2 ? `<div class="comp-linha cab"><span></span><span class="lado-d">dir.</span><span class="lado-e">esq.</span></div>` : ""}${fams.map(F => {
      const d = LV.def(F, o.vista, o.postura), s = o.S[F.id] || {};
      return `<div class="comp-linha"><span>${esc(d.nome)} <small>${esc(d.medida)}</small></span>${F.lados ? `<b>${grau(s.D?.[i])}</b><b>${grau(s.E?.[i])}</b>` : `<b class="corpo">${grau(s.G?.[i])}</b>`}</div>`;
    }).join("")}`;
  }
  function laco() {
    if (!vivo) return;
    if (pronto() && !lados.A.v.paused) seguirB();
    for (const L of LADOS) pintar(lados[L]);
    const agora = performance.now();
    if (agora - ultimoTexto > 120) {
      ultimoTexto = agora;
      for (const L of LADOS) {
        const o = lados[L];
        if (!o.v) continue;
        $(`#t${L}`, el).textContent = `${f(o.v.currentTime, 2)} s`;
        valores(o);
      }
      const rng = $("#tempo", el);
      if (lados.A.v && document.activeElement !== rng) rng.value = String(lados.A.v.currentTime);
    }
    requestAnimationFrame(laco);
  }
  requestAnimationFrame(laco);

  // ------- alinhar pelo pico
  function pico(o, id) {
    const s = o.S?.[id];
    if (!s) return null;
    let melhor = null;
    for (const [lado, y] of Object.entries(s)) {
      const r = LV.resumoSerie(y, o.R.fps);
      if (r.amplitude !== null && r.amplitude >= 5 && (!melhor || r.amplitude > melhor.r.amplitude)) melhor = { lado, r };
    }
    return melhor;
  }
  function alinhar() {
    const A = lados.A, B = lados.B;
    if (!A.R || !B.R) { avisar("Para alinhar pelo pico, os dois lados precisam ser avaliações gravadas (com esqueleto).", "erro"); return; }
    for (const id of PICO) {
      if (!LV.def(LV.FAMILIA[id], A.vista, A.postura) || !LV.def(LV.FAMILIA[id], B.vista, B.postura)) continue;
      const pa = pico(A, id), pb = pico(B, id);
      if (!pa || !pb) continue;
      const tA = tempoDoQuadro(A.R, pa.r.i_max), tB = tempoDoQuadro(B.R, pb.r.i_max);
      off = tB - tA;
      ir(tA);
      const d = LV.def(LV.FAMILIA[id], A.vista, A.postura);
      avisar(`Alinhados pelo maior valor de ${d.nome.toLowerCase()} (${d.medida}).`);
      return;
    }
    avisar("Não achei um movimento claro nos dois vídeos para alinhar. Ajuste à mão com “◀ só B” e “só B ▶”.", "erro");
  }

  // ------- imagem lado a lado do instante atual
  function quadroDe(o, H0, desfocar) {
    const v = o.v, w = v.videoWidth || o.R?.w, h = v.videoHeight || o.R?.h;
    const e = H0 / h, W0 = Math.round(w * e);
    const c = document.createElement("canvas"); c.width = W0; c.height = H0;
    const x = c.getContext("2d");
    x.save();
    if (o.espelho) { x.translate(W0, 0); x.scale(-1, 1); }
    if (v instanceof Relogio) { x.fillStyle = "#1c261b"; x.fillRect(0, 0, W0, H0); } else x.drawImage(v, 0, 0, W0, H0);
    x.restore();
    if (o.R) {
      const i = quadroNoTempo(o.R, v.currentTime), pts0 = pontosNoQuadro(o.R, i);
      if (pts0) {
        const es = W0 / o.R.w;
        const pts = o.espelho ? pts0.map((val, j) => (j % 2 ? val : o.R.w - val)) : pts0;
        if (desfocar) borrarRosto(x, pts, { esc: es });
        if (mostrar) {
          esqueleto(x, pts, { esc: es, espessura: Math.max(3, Math.round(W0 / 130)) });
          let itens = rotulosCor(LV.rotulosQuadro(pts0, o.vista, { d: o.ctxS.d[i], r: o.ctxS.r[i] }, idsDe(o), { postura: o.postura, valores: valsDe(o, i) }));
          if (o.espelho) itens = itens.map(it => ({ ...it, x: o.R.w - it.x, lado: it.lado === "D" ? "E" : (it.lado === "E" ? "D" : it.lado) }));
          rotulos(x, pts, itens, { esc: es, fonte: Math.max(14, Math.round(H0 / 40)) });
        }
      }
    }
    return c;
  }
  async function imagemLadoALado() {
    const H0 = 720, faixa = 46, gap = 8, desf = aj.desfocar !== false;
    const cs = LADOS.map(L => quadroDe(lados[L], H0, desf && (lados[L].rec ? lados[L].rec.quadrosDesfocados !== false : true)));
    const c = document.createElement("canvas");
    c.width = cs[0].width + cs[1].width + gap; c.height = H0 + faixa;
    const x = c.getContext("2d");
    x.fillStyle = "#1c261b"; x.fillRect(0, 0, c.width, c.height);
    let px = 0;
    LADOS.forEach((L, k) => {
      const o = lados[L];
      x.drawImage(cs[k], px, faixa);
      x.fillStyle = "#F4F0E6"; x.font = "700 18px Archivo, sans-serif"; x.textBaseline = "middle";
      const txt = `${L} · ${o.nome} · ${f(o.v.currentTime, 2)} s`;
      let t = txt; while (x.measureText(t).width > cs[k].width - 20 && t.length > 8) t = `${t.slice(0, -2)}…`;
      x.fillText(t, px + 10, faixa / 2);
      px += cs[k].width + gap;
    });
    return new Promise(ok => c.toBlob(b => ok(b), "image/jpeg", 0.88));
  }
  const semRostoArquivo = () => LADOS.some(L => lados[L].v && !lados[L].R) && aj.desfocar !== false;
  function atualizarBotoes() {
    const alvo = lados.A.rec || lados.B.rec;
    $("#guardar", el).disabled = !pronto() || !alvo;
    $("#guardar-nota", el).textContent = !pronto() ? "" : (!alvo ? "Para guardar no laudo, um dos lados precisa ser uma avaliação gravada." : (semRostoArquivo() ? "Vídeos do celular entram sem desfoque do rosto (sem esqueleto para achar o rosto)." : ""));
    $("#alinhar", el).disabled = !(lados.A.R && lados.B.R);
  }

  // ------- ligações
  $("#pac", el).onchange = async () => { pac = ps.find(x => x.id === $("#pac", el).value) || null; await listar(); };
  for (const L of LADOS) {
    $(`#rec${L}`, el).onchange = ev => { const r = recs.find(x => x.id === ev.target.value); if (r) carregar(L, { rec: r }); };
    $(`#arq${L}`, el).onchange = ev => { const file = ev.target.files?.[0]; if (file) carregar(L, { arquivo: file }); ev.target.value = ""; };
  }
  $("#conj", el).onchange = () => { ultimoTexto = 0; };
  $("#tocar", el).onclick = async () => {
    const a = lados.A.v;
    if (!a) return;
    if (!a.paused) { a.pause(); return; }
    if (a.currentTime >= durDe(lados.A) - 0.05) a.currentTime = 0;
    for (const L of LADOS) if (lados[L].v) lados[L].v.playbackRate = vel;
    seguirB(true);
    await a.play().catch(e => avisar(`Não consegui tocar: ${e.message}`, "erro"));
    seguirB();
  };
  $("#tempo", el).oninput = ev => ir(Number(ev.target.value));
  for (const b of $$("[data-vel]", el)) b.onclick = () => {
    vel = Number(b.dataset.vel);
    for (const L of LADOS) if (lados[L].v) lados[L].v.playbackRate = vel;
    for (const o of $$("[data-vel]", el)) o.setAttribute("aria-pressed", String(o === b));
  };
  $("#volta1", el).onclick = () => ir(lados.A.v.currentTime - passoDe(lados.A));
  $("#vai1", el).onclick = () => ir(lados.A.v.currentTime + passoDe(lados.A));
  for (const b of $$("[data-ajuste]", el)) b.onclick = () => {
    const L = b.dataset.ajuste, o = lados[L];
    if (!pronto()) { if (o.v) { o.v.pause(); o.v.currentTime = Math.max(0, o.v.currentTime + Number(b.dataset.k) * passoDe(o)); } return; }
    lados.A.v.pause(); lados.B.v.pause();
    if (L === "B") {
      const t = Math.max(0, Math.min(durDe(lados.B) - 0.001, lados.B.v.currentTime + Number(b.dataset.k) * passoDe(lados.B)));
      lados.B.v.currentTime = t;
      off = t - lados.A.v.currentTime;
    } else {
      const t = Math.max(0, Math.min(durDe(lados.A) - 0.001, lados.A.v.currentTime + Number(b.dataset.k) * passoDe(lados.A)));
      off = lados.B.v.currentTime - t;   // B fica parado; muda só o A
      lados.A.v.currentTime = t;
    }
    textoSinc();
  };
  for (const b of $$("[data-espelho]", el)) b.onclick = () => {
    const o = lados[b.dataset.espelho];
    o.espelho = !o.espelho;
    $(`#tv${o.L}`, el).classList.toggle("espelho", o.espelho);
    b.setAttribute("aria-pressed", String(o.espelho));
  };
  $("#alinhar", el).onclick = alinhar;
  $("#zerar", el).onclick = () => { off = 0; ir(0); };
  $("#trocar", el).onclick = async () => {
    const fa = lados.A.fonte, fb = lados.B.fonte, ea = lados.A.espelho, eb = lados.B.espelho;
    if (!fa || !fb) return;
    const tB = lados.B.v.currentTime;
    lados.A.espelho = eb; lados.B.espelho = ea;
    for (const L of LADOS) $(`[data-espelho="${L}"]`, el).setAttribute("aria-pressed", String(lados[L].espelho));
    off = -off;
    await carregar("A", fb); await carregar("B", fa);
    ir(tB);
  };
  $("#empilhar", el).onclick = ev => {
    const on = !$("#grade", el).classList.contains("empilhado");
    $("#grade", el).classList.toggle("empilhado", on);
    ev.target.setAttribute("aria-pressed", String(on));
  };
  $("#esq", el).onchange = ev => { mostrar = ev.target.checked; };
  $("#baixar-img", el).onclick = async () => {
    if (!pronto()) return;
    ir(lados.A.v.currentTime);
    await new Promise(r => setTimeout(r, 250));
    baixar(await imagemLadoALado(), nomeArquivo(`comparacao ${pac?.nome || ""} ${hoje()}.jpg`));
  };
  $("#guardar", el).onclick = async () => {
    const alvo = lados.A.rec || lados.B.rec;
    if (!pronto() || !alvo) return;
    const bt = $("#guardar", el); bt.disabled = true;
    try {
      ir(lados.A.v.currentTime);
      await new Promise(r => setTimeout(r, 250));
      const imagem = await db.guardarArquivo(await imagemLadoALado(), "image/jpeg");
      const legenda = LADOS.map(L => `${L}: ${lados[L].nome} (${f(lados[L].v.currentTime, 2)} s)`).join(" · ");
      const atual = await db.avaliacao(alvo.id) || alvo;   // relê para não perder mudanças feitas em outra tela
      atual.comparacoes = [...(atual.comparacoes || []), { imagem, legenda, a: lados.A.rec?.id || null, b: lados.B.rec?.id || null, tA: lados.A.v.currentTime, tB: lados.B.v.currentTime }];
      await db.salvarAvaliacao(atual);
      avisar(`Imagem guardada em “${nomeRec(atual)}”. Ela entra no laudo.`);
    } catch (e) { console.error(e); avisar(`Não consegui guardar: ${e.message}`, "erro"); }
    finally { bt.disabled = false; }
  };

  // ------- começo: A da rota; B do mesmo teste em outra data, se houver
  await listar();
  if (recA0?.replay?.xy && !recA0.replay.mao) {
    await carregar("A", { rec: recs.find(r => r.id === recA0.id) || recA0 });
    const recB = q.b ? recs.find(r => r.id === q.b) : recs.find(r => r.id !== recA0.id && r.teste === recA0.teste && r.tipo === recA0.tipo && r.data !== recA0.data);
    if (recB) { await carregar("B", { rec: recB }); alinhar(); }
  }
  return () => {
    vivo = false;
    for (const L of LADOS) limpar(lados[L]);
  };
}
