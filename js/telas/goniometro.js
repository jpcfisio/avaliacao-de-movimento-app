// Goniômetro na tela: numa foto, num quadro de um vídeo do celular ou num quadro de uma avaliação gravada,
// toque nos pontos e meça ângulos (três pontos, com a vertical ou com a horizontal). Arraste para ajustar,
// com lupa sob o dedo. O esqueleto sugere os pontos de cada articulação. A imagem marcada e as medidas vão
// para o laudo: na própria avaliação (quadro do vídeo) ou numa avaliação livre nova (foto).
import { esc, $, $$, avisar, f, hoje, dataBR, baixar, nomeArquivo } from "../util.js";
import * as db from "../db.js";
import { abre } from "./comum.js";
import { abrirVideo, buscar, criarDetector, Seletor } from "../rastreio.js";
import { pontosNoQuadro, quadroNoTempo, tempoDoQuadro } from "../analise.js";
import { borrarRosto, esqueleto, esqueletoMao } from "../desenho.js";
import { quadroMao, JUNTAS, nomeJunta } from "../motor/mao.js";

const MODOS = { "3p": "Três pontos", vert: "Com a vertical", horiz: "Com a horizontal" };
const PASSOS = {
  "3p": ["Toque no 1º ponto (ex.: quadril)", "Agora o centro da articulação (ex.: joelho)", "Agora o 3º ponto (ex.: tornozelo)"],
  vert: ["Toque no 1º ponto do segmento", "Agora o 2º ponto do segmento"],
  horiz: ["Toque no 1º ponto da linha", "Agora o 2º ponto da linha"],
};
const NPTS = { "3p": 3, vert: 2, horiz: 2 };
// cores fixas por ordem de medida (mesma ordem sempre), com contorno escuro para ler em qualquer fundo
const CORES = ["#EC5A2B", "#257de0", "#2e9e5b", "#b04ad6", "#c98a00", "#d23b6e"];
const LADO_MAX = 1600;   // lado maior da imagem de trabalho (e da imagem guardada, até 1280)

// articulações que o esqueleto sabe marcar: [nome, modo, índices dos pontos do MediaPipe]
const SUGESTOES = [
  ["Joelho direito", "3p", [24, 26, 28]], ["Joelho esquerdo", "3p", [23, 25, 27]],
  ["Quadril direito", "3p", [12, 24, 26]], ["Quadril esquerdo", "3p", [11, 23, 25]],
  ["Tornozelo direito", "3p", [26, 28, 32]], ["Tornozelo esquerdo", "3p", [25, 27, 31]],
  ["Ombro direito", "3p", [24, 12, 14]], ["Ombro esquerdo", "3p", [23, 11, 13]],
  ["Cotovelo direito", "3p", [12, 14, 16]], ["Cotovelo esquerdo", "3p", [11, 13, 15]],
  ["Tronco com a vertical", "vert", ["quadris", "ombros"]],
  ["Pelve com a horizontal", "horiz", [24, 23]], ["Ombros com a horizontal", "horiz", [12, 11]],
];
// na avaliação da mão: cada articulação dos dedos (os pontos do modelo da mão; na MCF dos dedos, do punho à MCF e à IFP)
const SUGESTOES_MAO = JUNTAS.map(j => [nomeJunta(j).replace(/^./, c => c.toUpperCase()), "3p", j.pts]);

// ------------------------------------------------------------------ contas
const G = 180 / Math.PI;
export function anguloMedida(modo, p) {
  if (!p || p.length < NPTS[modo]) return null;
  if (modo === "3p") {
    const [a, v, b] = p, u = [a[0] - v[0], a[1] - v[1]], w = [b[0] - v[0], b[1] - v[1]];
    const nu = Math.hypot(...u), nw = Math.hypot(...w);
    if (!(nu > 0 && nw > 0)) return null;
    return Math.acos(Math.max(-1, Math.min(1, (u[0] * w[0] + u[1] * w[1]) / (nu * nw)))) * G;
  }
  const dx = Math.abs(p[1][0] - p[0][0]), dy = Math.abs(p[1][1] - p[0][1]);
  if (!(dx > 0 || dy > 0)) return null;
  return modo === "vert" ? Math.atan2(dx, dy) * G : Math.atan2(dy, dx) * G;   // ângulo agudo, 0 a 90°
}
const grau = v => (Number.isFinite(v) ? `${f(v, 1)}°` : "—");

// ------------------------------------------------------------------ desenho das medidas
// k: px da imagem por px de tela (na tela) ou escala pelo tamanho da imagem (na imagem guardada)
function desenharMedidas(ctx, medidas, { k = 1, ativa = -1, alcas = true } = {}) {
  const lw = 3 * k, r = 9 * k, fonte = Math.round(16 * k);
  medidas.forEach((m, idx) => {
    const cor = CORES[idx % CORES.length], p = m.pts;
    if (!p.length) return;
    ctx.save();
    ctx.lineCap = "round"; ctx.lineJoin = "round";
    const traco = (pts, tracejado = false) => {
      ctx.setLineDash(tracejado ? [8 * k, 6 * k] : []);
      for (const [cl, wd] of [["rgba(0,0,0,.55)", lw + 3 * k], [cor, lw]]) {
        ctx.strokeStyle = cl; ctx.lineWidth = wd;
        ctx.beginPath(); pts.forEach((q, j) => (j ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]))); ctx.stroke();
      }
    };
    const ang = anguloMedida(m.modo, p);
    let rot = null;   // onde vai o número
    if (m.modo === "3p") {
      if (p.length >= 2) traco([p[0], p[1]]);
      if (p.length >= 3) {
        traco([p[1], p[2]]);
        const v = p[1], a1 = Math.atan2(p[0][1] - v[1], p[0][0] - v[0]), a2 = Math.atan2(p[2][1] - v[1], p[2][0] - v[0]);
        const la = Math.min(Math.hypot(p[0][0] - v[0], p[0][1] - v[1]), Math.hypot(p[2][0] - v[0], p[2][1] - v[1]));
        const ra = Math.max(14 * k, Math.min(42 * k, la * 0.4));
        let d = a2 - a1; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI;
        ctx.setLineDash([]);
        for (const [cl, wd] of [["rgba(0,0,0,.55)", 2 * k + 3 * k], [cor, 2 * k]]) {
          ctx.strokeStyle = cl; ctx.lineWidth = wd;
          ctx.beginPath(); ctx.arc(v[0], v[1], ra, a1, a1 + d, d < 0); ctx.stroke();
        }
        const meio = a1 + d / 2;
        rot = [v[0] + Math.cos(meio) * (ra + 26 * k), v[1] + Math.sin(meio) * (ra + 26 * k)];
      }
    } else if (p.length >= 2) {
      traco([p[0], p[1]]);
      const L = Math.hypot(p[1][0] - p[0][0], p[1][1] - p[0][1]);
      // referência (vertical ou horizontal) a partir do 1º ponto, no sentido do 2º
      const ref = m.modo === "vert" ? [p[0][0], p[0][1] + Math.sign(p[1][1] - p[0][1] || -1) * L] : [p[0][0] + Math.sign(p[1][0] - p[0][0] || 1) * L, p[0][1]];
      traco([p[0], ref], true);
      rot = [(p[0][0] + p[1][0] + ref[0]) / 3 + 18 * k, (p[0][1] + p[1][1] + ref[1]) / 3];
    }
    if (rot && Number.isFinite(ang)) {
      const txt = `${medidas.length > 1 ? `${idx + 1} · ` : ""}${f(ang, 1)}°`;
      ctx.font = `700 ${fonte}px Archivo, sans-serif`;
      const w = ctx.measureText(txt).width + 12 * k, h = fonte + 10 * k;
      const x = Math.max(2, Math.min(ctx.canvas.width - w - 2, rot[0] - w / 2)), y = Math.max(2, Math.min(ctx.canvas.height - h - 2, rot[1] - h / 2));
      ctx.setLineDash([]);
      ctx.fillStyle = "rgba(20,24,20,.82)"; ctx.strokeStyle = cor; ctx.lineWidth = 2 * k;
      ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x, y, w, h, 6 * k) : ctx.rect(x, y, w, h); ctx.fill(); ctx.stroke();
      ctx.fillStyle = "#fff"; ctx.textBaseline = "middle";
      ctx.fillText(txt, x + 6 * k, y + h / 2 + k);
    }
    if (alcas) for (const q of p) {
      ctx.setLineDash([]);
      ctx.beginPath(); ctx.arc(q[0], q[1], idx === ativa ? r * 1.15 : r, 0, 2 * Math.PI);
      ctx.fillStyle = "rgba(255,255,255,.35)"; ctx.fill();
      ctx.lineWidth = 2.5 * k; ctx.strokeStyle = cor; ctx.stroke();
      ctx.beginPath(); ctx.arc(q[0], q[1], 1.8 * k, 0, 2 * Math.PI); ctx.fillStyle = cor; ctx.fill();
    } else for (const q of p) {
      ctx.beginPath(); ctx.arc(q[0], q[1], 4 * k, 0, 2 * Math.PI); ctx.fillStyle = cor; ctx.fill();
      ctx.lineWidth = 1.5 * k; ctx.strokeStyle = "rgba(0,0,0,.6)"; ctx.stroke();
    }
    ctx.restore();
  });
}

// ------------------------------------------------------------------ tela
export async function goniometro(el, p, q) {
  const rec = q.a ? await db.avaliacao(q.a) : null;
  const gEdit = rec && q.g !== undefined && q.g !== "" ? Number(q.g) : null;
  const entrada = gEdit !== null ? rec?.goniometria?.[gEdit] : null;
  const ps = await db.pacientes();
  const aj = await db.ajustes();
  let pac = ps.find(x => x.id === (rec?.paciente || q.p)) || null;
  const volta = rec ? [`#/resultado/${rec.id}`, rec.nome || "Avaliação"] : [`#/livre${pac ? `?p=${encodeURIComponent(pac.id)}` : ""}`, "Avaliação livre"];
  const R = rec?.replay || null;
  const temReplay = !!(R?.xy && R.n);
  const maoRec = temReplay && !!R.mao;   // avaliação da mão: os pontos são os da mão e não há rosto para desfocar
  const SUG = maoRec ? SUGESTOES_MAO : SUGESTOES;
  const fotoRec = rec && rec.foto && !temReplay;   // avaliação feita de uma foto: mede de novo na foto original
  el.innerHTML = `${abre({ titulo: "Goniômetro", sub: rec ? `${esc(pac?.nome || "")} · ${esc(rec.nome || "")} · ${dataBR(rec.data)}` : "Toque nos pontos de uma foto ou de um quadro de vídeo para medir ângulos.", volta })}
  <section class="band"><div class="miolo">
    <div id="fonte">${rec ? "" : `<div class="grade2">
      <div class="campo"><label for="arq">Foto ou vídeo</label><input id="arq" type="file" accept="image/*,video/*"><small>Do celular ou do computador. A imagem é analisada aqui no aparelho.</small></div>
      <div class="campo"><label for="pac">Paciente</label><select id="pac"><option value="">Sem paciente (só medir, sem guardar)</option>${ps.map(x => `<option value="${esc(x.id)}" ${x.id === pac?.id ? "selected" : ""}>${esc(x.nome)}</option>`).join("")}</select></div>
      <div class="campo"><label for="mov">Movimento ou postura (opcional)</label><input id="mov" autocomplete="off" placeholder="Ex.: agachamento, postura em pé"></div>
      <div class="campo"><label for="data">Data</label><input id="data" type="date" value="${hoje()}"></div></div>`}</div>
    <div id="vazio" class="info-caixa" ${rec ? "hidden" : ""}>Escolha uma foto ou um vídeo para começar.</div>
    <div id="area" hidden>
      <div id="tempo-box" class="controles" hidden><input type="range" id="tq" min="0" max="1" step="0.001" value="0" aria-label="Momento do vídeo" style="flex:1 1 220px">
        <button class="pequeno" id="tq-v" type="button" aria-label="Quadro anterior">◀ quadro</button><button class="pequeno" id="tq-a" type="button" aria-label="Próximo quadro">quadro ▶</button><span class="nota" id="tq-txt"></span></div>
      <div class="gonio-palco"><canvas id="gc" width="16" height="9" aria-label="Imagem para medir: toque para marcar os pontos"></canvas><canvas id="lupa" class="lupa" width="240" height="240" hidden aria-hidden="true"></canvas></div>
      <p class="gonio-passo" id="passo" aria-live="polite"></p>
      <div class="controles">
        <div class="seg" role="group" aria-label="Tipo de medida">${Object.entries(MODOS).map(([k, n]) => `<button type="button" data-modo="${k}" aria-pressed="${k === "3p"}">${n}</button>`).join("")}</div>
        <button class="pequeno" id="nova" type="button">Nova medida</button>
        <button class="pequeno" id="desfazer" type="button">Desfazer ponto</button>
      </div>
      <div class="controles"><label for="sug" class="nota" style="margin:0">Sugerir pelo esqueleto:</label>
        <select id="sug" style="max-width:260px"><option value="">Escolha a articulação…</option>${SUG.map(([n], i) => `<option value="${i}">${esc(n)}</option>`).join("")}</select>
        <span class="nota" id="pose-txt"></span></div>
      <label class="check"${maoRec ? " hidden" : ""}><input type="checkbox" id="desf" ${!maoRec && (rec ? rec.quadrosDesfocados !== false : aj.desfocar !== false) ? "checked" : ""}><span>Desfocar o rosto na imagem guardada</span></label>
      <div id="lista"></div>
      <div class="botoes" style="margin-top:14px"><button class="prim" id="guardar" type="button">Guardar no laudo</button><button id="baixar" type="button">Baixar a imagem</button></div>
      <p class="nota" id="guardar-nota"></p>
    </div>
  </div></section>`;

  const cv = $("#gc", el), ctx = cv.getContext("2d"), lupa = $("#lupa", el), lctx = lupa.getContext("2d");
  const base = document.createElement("canvas"), bctx = base.getContext("2d");   // imagem sem marcações (com o rosto desfocado, se pedido)
  const cru = document.createElement("canvas"), cctx = cru.getContext("2d");      // imagem original
  let W = 0, H = 0, medidas = [], ativa = -1, modo = "3p", arrasto = null, V = null, det = null, urlFoto = null;
  let pose = null;            // {pts (px da imagem), vis} do quadro atual
  // tempo no vídeo; a medida guardada traz o tempo da análise (quadro / fps)
  let tAtual = q.t !== undefined && q.t !== "" ? Number(q.t) || 0 : 0, dur = 0, arquivoFonte = null, vivo = true;
  if (entrada && temReplay && Number.isFinite(entrada.t)) tAtual = tempoDoQuadro(R, Math.round(entrada.t * R.fps));
  const k = () => W / Math.max(1, cv.getBoundingClientRect().width || W);

  // --------- imagem de trabalho
  function definirImagem(fonte, w0, h0) {
    const e = Math.min(1, LADO_MAX / Math.max(w0, h0));
    const w = Math.round(w0 * e), h = Math.round(h0 * e);
    if (w !== W || h !== H) {
      // mudou o tamanho (outro arquivo): reescala as medidas
      if (W && H) for (const m of medidas) m.pts = m.pts.map(([x, y]) => [x * w / W, y * h / H]);
      W = w; H = h;
      for (const c of [cv, base, cru]) { c.width = W; c.height = H; }
    }
    cctx.drawImage(fonte, 0, 0, W, H);
    $("#area", el).hidden = false; $("#vazio", el).hidden = true;
  }
  function montarBase() {
    bctx.drawImage(cru, 0, 0);
    if ($("#desf", el).checked && pose?.pts && !maoRec) borrarRosto(bctx, pose.pts);
    if (!pose?.pts && $("#desf", el).checked && !temReplay) $("#pose-txt", el).textContent = pose === false ? "Corpo não encontrado: o rosto não será desfocado." : $("#pose-txt", el).textContent;
  }

  // --------- pose do quadro atual (do replay ou do detector)
  async function acharPose() {
    if (temReplay) {
      const i = quadroNoTempo(R, tAtual), pts = maoRec ? quadroMao(R, i)?.xy : pontosNoQuadro(R, i);
      if (!pts) { pose = false; return; }
      const e = W / R.w;
      pose = { pts: pts.map(v => v * e) };
      return;
    }
    $("#pose-txt", el).textContent = "Procurando o corpo na imagem…";
    try {
      det ||= await criarDetector("normal");
      if (!vivo) return;
      const res = det.detectForVideo(cru, Math.round(performance.now()));
      const s = new Seletor(W, H).escolher(res.landmarks);
      pose = s ? { pts: Float64Array.from(s.a), vis: s.lm.map(l => Math.min(l.visibility || 0, l.presence || 1)) } : false;
      $("#pose-txt", el).textContent = pose ? "" : "Corpo não encontrado nesta imagem: marque os pontos à mão.";
    } catch (e) {
      console.warn(e); pose = false;
      $("#pose-txt", el).textContent = "Não consegui rodar o detector de pose aqui: marque os pontos à mão.";
    }
  }

  // --------- desenho na tela e lupa
  function pintar() {
    if (!W) return;
    ctx.drawImage(base, 0, 0);
    desenharMedidas(ctx, medidas, { k: k(), ativa });
    atualizarPasso();
  }
  function mostrarLupa(x, y, cx, cy) {
    const box = cv.getBoundingClientRect(), pal = $(".gonio-palco", el).getBoundingClientRect();
    const tam = 120, zoom = 2.5, kk = k();
    const raio = (tam / 2 / zoom) * kk;
    lctx.clearRect(0, 0, lupa.width, lupa.height);
    lctx.save();
    lctx.beginPath(); lctx.arc(lupa.width / 2, lupa.height / 2, lupa.width / 2, 0, 2 * Math.PI); lctx.clip();
    lctx.fillStyle = "#111"; lctx.fillRect(0, 0, lupa.width, lupa.height);
    lctx.drawImage(cv, x - raio, y - raio, 2 * raio, 2 * raio, 0, 0, lupa.width, lupa.height);
    lctx.strokeStyle = "rgba(255,255,255,.9)"; lctx.lineWidth = 2;
    lctx.beginPath(); lctx.moveTo(lupa.width / 2, lupa.height / 2 - 22); lctx.lineTo(lupa.width / 2, lupa.height / 2 + 22);
    lctx.moveTo(lupa.width / 2 - 22, lupa.height / 2); lctx.lineTo(lupa.width / 2 + 22, lupa.height / 2); lctx.stroke();
    lctx.restore();
    lupa.hidden = false;
    // acima do dedo; perto do topo, ao lado
    let lx = cx - box.left - tam / 2 + (box.left - pal.left), ly = cy - box.top - tam - 40 + (box.top - pal.top);
    if (ly < 0) { ly = cy - box.top - tam / 2 + (box.top - pal.top); lx += cx - box.left < box.width / 2 ? tam * 0.9 : -tam * 0.9; }
    lupa.style.left = `${Math.max(0, Math.min(pal.width - tam, lx))}px`; lupa.style.top = `${Math.max(0, ly)}px`;
  }
  function atualizarPasso() {
    const m = medidas[ativa];
    const t = !m ? "Toque em “Nova medida” ou escolha uma articulação para o esqueleto sugerir os pontos."
      : (m.pts.length < NPTS[m.modo] ? PASSOS[m.modo][m.pts.length] : "Arraste os pontos para ajustar. Para medir outro ângulo, toque em “Nova medida”.");
    $("#passo", el).textContent = t;
  }

  // --------- lista de medidas
  function lista() {
    const L = $("#lista", el);
    if (!medidas.length) { L.innerHTML = ""; return; }
    L.innerHTML = `<h2>Medidas</h2><div class="gonio-lista">${medidas.map((m, i) => {
      const a = anguloMedida(m.modo, m.pts);
      return `<div class="gonio-item ${i === ativa ? "ativa" : ""}" data-i="${i}"><span class="pt" style="--c:${CORES[i % CORES.length]}"></span>
        <input class="gonio-nome" data-i="${i}" value="${esc(m.nome)}" aria-label="Nome da medida ${i + 1}">
        <span class="gonio-val"><b>${grau(a)}</b>${m.modo === "3p" && Number.isFinite(a) ? `<small>complemento ${grau(180 - a)}</small>` : `<small>${esc(MODOS[m.modo].toLowerCase())}</small>`}</span>
        <button class="pequeno" data-sel="${i}" type="button" aria-pressed="${i === ativa}">Selecionar</button><button class="pequeno perigo" data-tirar="${i}" type="button" aria-label="Tirar a medida ${i + 1}">Tirar</button></div>`;
    }).join("")}</div><p class="nota">Três pontos: o ângulo entre os dois braços (0 a 180°); o complemento (180° − ângulo) é a flexão quando o segmento reto vale 180°. Com a vertical ou a horizontal: o ângulo agudo do segmento com a referência (0 a 90°).</p>`;
    for (const i of $$("input.gonio-nome", L)) i.oninput = () => { medidas[Number(i.dataset.i)].nome = i.value; };
    for (const b of $$("[data-sel]", L)) b.onclick = () => { ativa = Number(b.dataset.sel); modo = medidas[ativa].modo; marcarModo(); pintar(); lista(); };
    for (const b of $$("[data-tirar]", L)) b.onclick = () => { medidas.splice(Number(b.dataset.tirar), 1); ativa = Math.min(ativa, medidas.length - 1); pintar(); lista(); };
  }
  const marcarModo = () => { for (const b of $$("[data-modo]", el)) b.setAttribute("aria-pressed", String(b.dataset.modo === modo)); };
  const nomePadrao = () => `Ângulo ${medidas.length + 1}`;
  function novaMedida(m = null) {
    medidas.push(m || { nome: nomePadrao(), modo, pts: [] });
    ativa = medidas.length - 1;
    pintar(); lista();
  }

  // --------- toque: marcar e arrastar
  const pontoDe = ev => { const b = cv.getBoundingClientRect(); return [(ev.clientX - b.left) * W / b.width, (ev.clientY - b.top) * H / b.height]; };
  cv.addEventListener("pointerdown", ev => {
    if (!W) return;
    ev.preventDefault();
    const [x, y] = pontoDe(ev), alcance = 26 * k();
    let melhor = null;
    medidas.forEach((m, i) => m.pts.forEach((pt, j) => { const d = Math.hypot(pt[0] - x, pt[1] - y); if (d < alcance && (!melhor || d < melhor.d)) melhor = { i, j, d }; }));
    if (melhor) { arrasto = { i: melhor.i, j: melhor.j }; ativa = melhor.i; }
    else {
      if (ativa < 0 || medidas[ativa].pts.length >= NPTS[medidas[ativa].modo]) {
        if (ativa >= 0) { pintar(); return; }   // medida completa: para outra, "Nova medida"
        novaMedida();
      }
      const m = medidas[ativa];
      m.pts.push([x, y]);
      arrasto = { i: ativa, j: m.pts.length - 1 };
    }
    cv.setPointerCapture(ev.pointerId);
    pintar(); mostrarLupa(x, y, ev.clientX, ev.clientY);
  });
  cv.addEventListener("pointermove", ev => {
    if (!arrasto) return;
    ev.preventDefault();
    let [x, y] = pontoDe(ev);
    x = Math.max(0, Math.min(W, x)); y = Math.max(0, Math.min(H, y));
    medidas[arrasto.i].pts[arrasto.j] = [x, y];
    pintar(); mostrarLupa(x, y, ev.clientX, ev.clientY);
  });
  const soltar = () => { if (!arrasto) return; arrasto = null; lupa.hidden = true; pintar(); lista(); };
  cv.addEventListener("pointerup", soltar);
  cv.addEventListener("pointercancel", soltar);

  for (const b of $$("[data-modo]", el)) b.onclick = () => {
    modo = b.dataset.modo; marcarModo();
    const m = medidas[ativa];
    if (m && m.modo !== modo) {
      if (!m.pts.length || m.pts.length < NPTS[m.modo]) { m.modo = modo; m.pts = m.pts.slice(0, NPTS[modo]); }
      else novaMedida();   // a medida pronta fica como está; a nova usa o tipo escolhido
    }
    pintar(); lista();
  };
  $("#nova", el).onclick = () => { const m = medidas[ativa]; if (m && !m.pts.length) { m.modo = modo; pintar(); return; } novaMedida(); };
  $("#desfazer", el).onclick = () => {
    const m = medidas[ativa];
    if (!m) return;
    if (m.pts.length) m.pts.pop();
    else { medidas.splice(ativa, 1); ativa = medidas.length - 1; }
    pintar(); lista();
  };
  $("#sug", el).onchange = async ev => {
    const s = SUG[Number(ev.target.value)];
    ev.target.value = "";
    if (!s) return;
    if (pose === null) await acharPose();
    if (!pose?.pts) { avisar(`Não encontrei ${maoRec ? "a mão" : "o corpo"} nesta imagem: marque os pontos à mão.`, "erro"); return; }
    const P = pose.pts, pt = i => [P[2 * i], P[2 * i + 1]];
    const meio = (a, b) => [(P[2 * a] + P[2 * b]) / 2, (P[2 * a + 1] + P[2 * b + 1]) / 2];
    const pts = s[2][0] === "quadris" ? [meio(23, 24), meio(11, 12)] : s[2].map(pt);
    if (pts.some(([x, y]) => !Number.isFinite(x) || !Number.isFinite(y))) { avisar("Esses pontos não aparecem nesta imagem.", "erro"); return; }
    const vazia = medidas[ativa] && !medidas[ativa].pts.length;
    const m = { nome: s[0], modo: s[1], pts };
    if (vazia) medidas[ativa] = m; else novaMedida(m);
    modo = s[1]; marcarModo();
    pintar(); lista();
    avisar("Pontos sugeridos pelo esqueleto: confira e arraste para ajustar.");
  };
  $("#desf", el).onchange = async () => { if ($("#desf", el).checked && pose === null) await acharPose(); montarBase(); pintar(); };

  // --------- fontes: quadro de avaliação, foto ou vídeo
  async function irAoTempo(t) {
    if (!V) return;
    tAtual = Math.max(0, Math.min(dur - 0.001, t));
    await buscar(V.v, tAtual);
    if (!vivo) return;
    definirImagem(V.v, V.w, V.h);
    pose = null;
    if (temReplay || $("#desf", el).checked) await acharPose();
    montarBase(); pintar();
    $("#tq", el).value = String(tAtual);
    $("#tq-txt", el).textContent = `${f(temReplay ? quadroNoTempo(R, tAtual) / R.fps : tAtual, 2)} s`;
  }
  function ligarTempo() {
    $("#tempo-box", el).hidden = false;
    const tq = $("#tq", el);
    tq.max = String(Math.max(0.001, dur - 0.001));
    let pend = null;
    tq.oninput = () => { clearTimeout(pend); pend = setTimeout(() => irAoTempo(Number(tq.value)), 60); };
    const passo = temReplay ? R.passo : 1 / 30;
    $("#tq-v", el).onclick = () => irAoTempo(tAtual - passo);
    $("#tq-a", el).onclick = () => irAoTempo(tAtual + passo);
  }
  async function carregarImagem(blob) {
    urlFoto && URL.revokeObjectURL(urlFoto);
    urlFoto = URL.createObjectURL(blob);
    const img = new Image();
    img.src = urlFoto;
    await img.decode();
    definirImagem(img, img.naturalWidth, img.naturalHeight);
    pose = null;
    if ($("#desf", el).checked) await acharPose();
    montarBase(); pintar();
  }
  // quadro de uma avaliação sem vídeo guardado: só o esqueleto
  function quadroSoEsqueleto() {
    const i = quadroNoTempo(R, tAtual), pts = maoRec ? quadroMao(R, i)?.xy : pontosNoQuadro(R, i);
    const c = document.createElement("canvas"); c.width = R.w; c.height = R.h;
    const x = c.getContext("2d");
    x.fillStyle = "#1c261b"; x.fillRect(0, 0, c.width, c.height);
    if (pts && maoRec) esqueletoMao(x, pts, { lado: rec.resultado?.lado || "D", espessura: Math.max(2, Math.round(c.width / 200)) });
    else if (pts) esqueleto(x, pts, { espessura: Math.max(3, Math.round(c.width / 130)) });
    definirImagem(c, c.width, c.height);
    $("#tq-txt", el).textContent = `${f(i / R.fps, 2)} s`;
    pose = null; acharPose().then(() => { montarBase(); pintar(); });
  }

  try {
    if (rec) {
      if (fotoRec) await carregarImagem(await db.arquivo(rec.foto));
      else if (temReplay) {
        const blob = rec.video ? await db.arquivo(rec.video) : null;
        if (blob) {
          V = await abrirVideo(blob); dur = V.dur;
          ligarTempo();
          await irAoTempo(tAtual);
        } else {
          dur = tempoDoQuadro(R, R.n - 1) + R.passo;
          $("#tempo-box", el).hidden = false;
          const tq = $("#tq", el); tq.max = String(dur);
          tq.oninput = () => { tAtual = Number(tq.value); quadroSoEsqueleto(); };
          $("#tq-v", el).onclick = () => { tAtual = Math.max(0, tAtual - R.passo); tq.value = String(tAtual); quadroSoEsqueleto(); };
          $("#tq-a", el).onclick = () => { tAtual = Math.min(dur, tAtual + R.passo); tq.value = String(tAtual); quadroSoEsqueleto(); };
          quadroSoEsqueleto();
          $("#guardar-nota", el).textContent = "O vídeo desta avaliação ficou no aparelho onde foi gravado: a medida é feita sobre o esqueleto.";
        }
      } else throw new Error("esta avaliação não tem vídeo nem foto para medir.");
    } else {
      $("#arq", el).onchange = async ev => {
        const file = ev.target.files?.[0];
        if (!file) return;
        arquivoFonte = file;
        V?.fechar(); V = null;
        try {
          if (file.type.startsWith("video/") || /\.(mov|mp4|m4v|webm)$/i.test(file.name)) {
            V = await abrirVideo(file); dur = V.dur; tAtual = Math.min(dur / 2, Math.max(0, dur - 0.001));
            ligarTempo();
            await irAoTempo(tAtual);
          } else {
            $("#tempo-box", el).hidden = true;
            await carregarImagem(file);
          }
          if (!medidas.length) novaMedida();
        } catch (e) { console.error(e); avisar(`Não consegui abrir: ${e.message}`, "erro"); }
      };
      $("#pac", el).onchange = () => { pac = ps.find(x => x.id === $("#pac", el).value) || null; atualizarGuardar(); };
    }
    if (entrada) {   // editar uma medida guardada
      const ew = entrada.w || W, eh = entrada.h || H;
      medidas = (entrada.medidas || []).filter(m => m.pts?.length).map(m => ({ nome: m.nome, modo: m.modo, pts: m.pts.map(([x, y]) => [x * W / ew, y * H / eh]) }));
      ativa = medidas.length - 1;
      pintar(); lista();
    } else if (rec) novaMedida();
  } catch (e) {
    console.error(e);
    $("#vazio", el).hidden = false;
    $("#vazio", el).className = "erro-caixa";
    $("#vazio", el).textContent = `Não consegui abrir a imagem: ${e.message}`;
  }

  // --------- guardar e baixar
  function atualizarGuardar() {
    const pode = !!rec || !!pac;
    $("#guardar", el).disabled = !pode;
    $("#guardar-nota", el).textContent = pode ? ($("#guardar-nota", el).textContent || "") : "Escolha o paciente para guardar no laudo.";
  }
  atualizarGuardar();
  async function imagemFinal() {
    const e = Math.min(1, 1280 / Math.max(W, H));
    const c = document.createElement("canvas"); c.width = Math.round(W * e); c.height = Math.round(H * e);
    const x = c.getContext("2d");
    x.drawImage(base, 0, 0, c.width, c.height);
    x.save(); x.scale(e, e);
    desenharMedidas(x, medidas, { k: Math.max(1, Math.max(W, H) / 900), alcas: false });
    x.restore();
    return new Promise(ok => c.toBlob(b => ok(b), "image/jpeg", 0.88));
  }
  const prontas = () => medidas.filter(m => Number.isFinite(anguloMedida(m.modo, m.pts)));
  const legenda = () => {
    const ms = prontas().map(m => `${m.nome.trim() || "Ângulo"} ${grau(anguloMedida(m.modo, m.pts))}`);
    const t = temReplay ? ` · ${f(quadroNoTempo(R, tAtual) / R.fps, 2)} s` : "";
    return `${ms.join(" · ")}${t}`;
  };
  $("#baixar", el).onclick = async () => {
    if (!W) return;
    const b = await imagemFinal();
    baixar(b, nomeArquivo(`goniometro ${pac?.nome || ""} ${hoje()}.jpg`));
  };
  $("#guardar", el).onclick = async () => {
    const ms = prontas();
    if (!ms.length) { avisar("Marque pelo menos uma medida completa.", "erro"); return; }
    const bt = $("#guardar", el); bt.disabled = true;
    try {
      const imagem = await db.guardarArquivo(await imagemFinal(), "image/jpeg");
      const item = { imagem, legenda: legenda(), t: temReplay ? quadroNoTempo(R, tAtual) / R.fps : null, w: W, h: H,
        medidas: ms.map(m => ({ nome: m.nome.trim() || "Ângulo", angulo: Math.round(anguloMedida(m.modo, m.pts) * 10) / 10, modo: m.modo, pts: m.pts.map(([x, y]) => [Math.round(x * 10) / 10, Math.round(y * 10) / 10]) })) };
      if (rec) {
        rec.goniometria = [...(rec.goniometria || [])];
        if (gEdit !== null && rec.goniometria[gEdit]) { await db.apagarArquivo(rec.goniometria[gEdit].imagem); rec.goniometria[gEdit] = item; }
        else rec.goniometria.push(item);
        if (!temReplay && !fotoRec) delete item.t;
        rec.quadrosDesfocados = rec.quadrosDesfocados ?? $("#desf", el).checked;
        await db.salvarAvaliacao(rec);
        avisar("Medidas guardadas. Elas entram no laudo.");
        location.hash = `#/resultado/${rec.id}`;
        return;
      }
      // foto ou quadro de vídeo do celular: avaliação livre nova, com a imagem original para medir de novo depois
      const orig = await new Promise(ok => cru.toBlob(b => ok(b), "image/jpeg", 0.9));
      const mov = $("#mov", el).value.trim();
      const novo = await db.salvarAvaliacao({ paciente: pac.id, data: $("#data", el).value || hoje(), tipo: "livre", teste: "livre", origem: "foto",
        nome: mov ? `Goniômetro · ${mov}` : "Goniômetro em foto", foto: await db.guardarArquivo(orig, "image/jpeg"),
        resultado: { livre: true, nome: "Goniômetro", movimento: mov, fonte: arquivoFonte?.type?.startsWith("video/") ? "quadro de vídeo" : "foto" },
        goniometria: [item], momentos: [], quadrosDesfocados: $("#desf", el).checked });
      avisar("Medidas guardadas. Elas entram no laudo.");
      location.hash = `#/resultado/${novo.id}`;
    } catch (e) { console.error(e); avisar(`Não consegui guardar: ${e.message}`, "erro"); bt.disabled = false; }
  };

  const ro = new ResizeObserver(() => pintar());
  ro.observe(cv);
  return () => {
    vivo = false;
    ro.disconnect();
    V?.fechar();
    try { det?.close(); } catch { /* nada */ }
    urlFoto && URL.revokeObjectURL(urlFoto);
  };
}
