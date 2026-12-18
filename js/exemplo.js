// Paciente de exemplo: poses sintéticas (as mesmas dos testes de paridade com a skill) passam pelo motor
// de verdade, junto com medidas de fita e dinamômetro e uma bateria de retorno ao esporte. Serve para
// conhecer o laudo, a devolutiva, a evolução e o caso clínico sem filmar ninguém.
import * as db from "./db.js";
import { analisarPose, seriesReplay } from "./motor/analisar.js";
import { calcular } from "./motor/calculadora.js";
import * as B from "./motor/bateria.js";
import { compactar, repsChave, legendaRep, pontosNoQuadro, imagensCiclo, legendaCiclo } from "./analise.js";
import { esqueleto, desenharQuadroCiclo, recortesCorpo } from "./desenho.js";
import { FORM, limparDados } from "./catalogo.js";
import { prep } from "./laudo.js";
import { isoLocal, hoje, dataBR } from "./util.js";

const diasAtras = n => { const d = new Date(); d.setDate(d.getDate() - n); return isoLocal(d); };
const anosAtras = n => { const d = new Date(); d.setFullYear(d.getFullYear() - n); d.setMonth(2, 14); return isoLocal(d); };

// ------------------------------------------------------------------ poses guardadas em exemplos/
export async function lerPoses() {
  const base = new URL("../exemplos/", import.meta.url);
  const [ind, bin] = await Promise.all([
    fetch(new URL("poses.json", base)).then(r => { if (!r.ok) throw new Error("exemplos/poses.json"); return r.json(); }),
    fetch(new URL("poses.bin.gz", base)).then(r => { if (!r.ok) throw new Error("exemplos/poses.bin.gz"); return r; }),
  ]);
  if (!globalThis.DecompressionStream) throw new Error("este navegador não descompacta gzip (atualize o navegador)");
  // o servidor pode já ter tirado o gzip (Content-Encoding); confere a assinatura antes de descompactar
  const bruto = new Uint8Array(await bin.arrayBuffer());
  const buf = bruto[0] === 0x1f && bruto[1] === 0x8b
    ? await new Response(new Blob([bruto]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer()
    : bruto.buffer;
  const dv = new DataView(buf);
  const casos = {};
  for (const c of ind) {
    const { n } = c, [oxy] = c.blocos.xy, [oz] = c.blocos.z, [ov] = c.blocos.vis;
    const xy = new Float32Array(n * 66), z = new Float32Array(n * 33), vis = new Float32Array(n * 33);
    for (let i = 0; i < n * 66; i++) { const v = dv.getInt16(oxy + 2 * i, true); xy[i] = v === -32768 ? NaN : v / 10; }
    for (let i = 0; i < n * 33; i++) { const v = dv.getInt16(oz + 2 * i, true); z[i] = v === -32768 ? NaN : v / 10000; }
    for (let i = 0; i < n * 33; i++) vis[i] = dv.getUint8(ov + i) / 255;
    casos[c.caso] = { n, fps: c.fps, w: c.w, h: c.h, xy, z, vis, info: { w: c.w, h: c.h, fps: c.fps, dur: n / c.fps, fonte: "exemplo (poses sintéticas)" } };
  }
  return casos;
}

// quadro-chave desenhado só com o esqueleto (não há vídeo de verdade); extra(ctx, escala, dx, dy) desenha por cima;
// recorte: {x, y, w, h} nas unidades dos pontos (sem ele, o quadro inteiro)
export async function quadroSintetico(replay, i, { extra = null, esqueletoAlfa = 1, recorte = null } = {}) {
  const pts = pontosNoQuadro(replay, i);
  if (!pts) return null;
  const R = recorte || { x: 0, y: 0, w: replay.w, h: replay.h };
  const e = 720 / Math.max(R.w, R.h), dx = -R.x * e, dy = -R.y * e;
  const c = document.createElement("canvas");
  c.width = Math.round(R.w * e); c.height = Math.round(R.h * e);
  const ctx = c.getContext("2d");
  const g = ctx.createLinearGradient(0, 0, 0, c.height);
  g.addColorStop(0, "#33452f"); g.addColorStop(1, "#1c261b");
  ctx.fillStyle = g; ctx.fillRect(0, 0, c.width, c.height);
  // chão na altura dos tornozelos mais baixos
  const ys = [27, 28, 29, 30, 31, 32].map(k => pts[2 * k + 1]).filter(Number.isFinite);
  if (ys.length) {
    const y = Math.max(...ys) * e + dy + 6;
    ctx.strokeStyle = "rgba(244,240,230,.25)"; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(c.width, y); ctx.stroke();
  }
  esqueleto(ctx, pts, { esc: e, dx, dy, espessura: Math.max(3, Math.round(c.width / 130)), alfa: esqueletoAlfa });
  if (extra) extra(ctx, e, dx, dy);
  const fs = Math.round(Math.max(c.width, c.height) / 40);
  ctx.font = `600 ${fs}px Archivo, system-ui, sans-serif`;
  ctx.fillStyle = "rgba(244,240,230,.75)"; ctx.textAlign = "right";
  ctx.fillText("exemplo · poses sintéticas", c.width - fs * 0.8, c.height - fs * 0.8);
  return new Promise(ok => c.toBlob(b => ok(b), "image/jpeg", 0.85));
}

async function videoExemplo(x, data, casos, caso, cod, op) {
  const dados = casos[caso];
  const opc = { ...op, paciente: x.nome, data, precisao: "normal", desfocar_rosto: true };
  const { resultado, R, P } = analisarPose(dados, cod, opc);
  const replay = { fps: P.fps, passo: 1 / P.fps, desloc: 0, n: P.n, w: P.w, h: P.h, xy: compactar(P.xy), series: seriesReplay(R), info: dados.info };
  const quadros = {}, legendas = {};
  for (const [r, tipo, rotulo] of repsChave(R)) {
    const i = Math.max(0, Math.min(P.n - 1, r.quadro_chave ?? r.fundo ?? r.ini));
    const img = await quadroSintetico(replay, i);
    if (img) { quadros[tipo] = await db.guardarArquivo(img, "image/jpeg"); legendas[tipo] = legendaRep(R, r, rotulo); }
  }
  // marcha e corrida: marcadores e quadros-chave do ciclo, como na análise de um vídeo
  const ciclo = imagensCiclo(resultado.ciclo);
  const cortes = recortesCorpo(ciclo.map(([, q]) => pontosNoQuadro(replay, q.i)));
  for (const [k, [chave, q, o]] of ciclo.entries()) {
    const pts = pontosNoQuadro(replay, q.i);
    const img = await quadroSintetico(replay, q.i, { esqueletoAlfa: 0.3, recorte: cortes[k],
      extra: (ctx, e, dx, dy) => desenharQuadroCiclo(ctx, pts, resultado.ciclo, q, { esc: e, dx, dy, ...o }) });
    if (img) { quadros[chave] = await db.guardarArquivo(img, "image/jpeg"); legendas[chave] = legendaCiclo(resultado.ciclo, q, chave); }
  }
  return db.salvarAvaliacao({ paciente: x.id, data, tipo: "video", teste: R.teste, nome: R.nome, origem: "exemplo", exemplo: true,
    resultado, video: null, videoNome: null, replay, quadros, legendas, quadrosDesfocados: true });
}

// mesmo caminho do formulário de medidas (FORM -> calculadora)
async function medidaExemplo(x, data, chave, v) {
  const dados = limparDados(FORM[chave].dados(v));
  const R = calcular(chave, dados);
  return db.salvarAvaliacao({ paciente: x.id, data, tipo: "calculo", teste: chave, nome: R.nome, origem: "medidas", exemplo: true, formulario: v,
    resultado: { teste: chave, dados, ...R, opcoes: { paciente: x.nome, data } } });
}
const tent = (D, E) => ({ D, E });
const par = (D, E) => ({ D, E });
const vazioPar = { D: null, E: null };

export async function carregarExemplo() {
  const casos = await lerPoses();
  const s1 = diasAtras(56), s2 = hoje();
  const x = await db.salvarPaciente({
    nome: "Paciente exemplo", exemplo: true, nascimento: anosAtras(28), sexo: "feminino", altura: 170, massa: 68, esporte: "Futebol",
    dominante: "direita", acometido: "esquerda",
    queixa: "Pós-operatório de reconstrução do LCA à esquerda (9 meses). Quer voltar ao futebol.",
    obs: "Dados sintéticos para conhecer o app: os movimentos foram gerados por computador, não são de uma pessoa real.",
    consentimento: { video: true, imagens: true, data: s1 },
  });
  // ---------------- sessão 1: cerca de 7 meses de cirurgia
  await videoExemplo(x, s1, casos, "sd_s1D", "step_down", { perna: "D", altura: 170 });
  await videoExemplo(x, s1, casos, "sd_s1E", "step_down", { perna: "E", altura: 170 });
  // corrida na esteira (de lado, lado esquerdo perto da câmera): joelho operado mais esticado no contato e passo à frente
  await videoExemplo(x, s1, casos, "co_ex1", "corrida", { vista: "sagital", altura: 170, sexo: "feminino", velocidade_esteira: 10 });
  await medidaExemplo(x, s1, "saltos", { single: tent([150, 155, 158], [118, 122, 123]), triple: tent([480, 492, 495], [380, 390, 388]),
    crossover: tent([430, 445, 440], [335, 350, 345]), "6m": tent([1.85, 1.8, 1.82], [2.3, 2.25, 2.28]), acometido: "esquerda" });
  await medidaExemplo(x, s1, "y_balance", { comp: par(88, 88), anterior: tent([66, 67, 68], [60, 61, 62]),
    posteromedial: tent([100, 102, 103], [94, 96, 95]), posterolateral: tent([98, 99, 100], [92, 93, 94]), acometido: "esquerda" });
  await medidaExemplo(x, s1, "forca", { quadriceps: par(210, 158), isquiotibiais: par(120, 104), abducao_quadril: vazioPar, flexores_plantares: vazioPar,
    rotacao_externa: vazioPar, rotacao_interna: vazioPar, preensao: vazioPar, unidade: "Nm a 60°/s (isocinético)", acometido: "esquerda" });
  // ---------------- sessão 2: hoje, cerca de 9 meses
  const v2 = [];
  v2.push(await videoExemplo(x, s2, casos, "sd_s2E", "step_down", { perna: "E", altura: 170 }));
  v2.push(await videoExemplo(x, s2, casos, "sv_drop", "salto_vertical", { variante: "drop jump", teste_pedido: "drop jump", altura: 170 }));
  await videoExemplo(x, s2, casos, "co_ex2", "corrida", { vista: "sagital", altura: 170, sexo: "feminino", velocidade_esteira: 10 });
  v2.push(await medidaExemplo(x, s2, "saltos", { single: tent([156, 160, 158], [142, 146, 147]), triple: tent([495, 500, 498], [450, 458, 462]),
    crossover: tent([445, 450, 452], [410, 418, 415]), "6m": tent([1.78, 1.75, 1.8], [1.9, 1.88, 1.92]), acometido: "esquerda" }));
  v2.push(await medidaExemplo(x, s2, "y_balance", { comp: par(88, 88), anterior: tent([67, 68, 68], [65, 66, 66]),
    posteromedial: tent([103, 104, 104], [100, 101, 102]), posterolateral: tent([100, 101, 100], [97, 98, 98]), acometido: "esquerda" }));
  v2.push(await medidaExemplo(x, s2, "forca", { quadriceps: par(215, 188), isquiotibiais: par(124, 117), abducao_quadril: vazioPar, flexores_plantares: vazioPar,
    rotacao_externa: vazioPar, rotacao_interna: vazioPar, preensao: vazioPar, unidade: "Nm a 60°/s (isocinético)", acometido: "esquerda" }));
  // bateria de retorno com os testes de hoje (como na tela da bateria)
  const dados = { acometido: "esquerda", meses_cirurgia: "9", dor: "1", derrame: "não", acl_rsi: "68" };
  const res = B.avaliar("lca_retorno", v2.map(prep), dados, { paciente: x.nome, data: dataBR(s2) });
  await db.salvarAvaliacao({ paciente: x.id, data: s2, tipo: "bateria", teste: "lca_retorno", nome: res.nome || "Joelho e LCA: retorno ao esporte",
    origem: "bateria", exemplo: true, resultado: res, base: v2.map(r => r.id) });
  return x.id;
}
