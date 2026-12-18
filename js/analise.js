// Do vídeo ao resultado guardado: rastreia (ou usa os pontos da câmera), roda o protocolo, guarda o vídeo,
// os pontos para o replay e as imagens da pior e da melhor repetição.
import { analisarPose, achar, seriesReplay } from "./motor/analisar.js";
import { NOME_LADO } from "./motor/pose.js";
import { UNID_REP } from "./motor/conteudo.js";
import { rastrearArquivo, rastrearMaoArquivo, abrirVideo, buscar } from "./rastreio.js";
import { capturarQuadro, COR_ROTULO, gonioPunho, desenharQuadroCiclo, recortesCorpo } from "./desenho.js";
import { analisarMao, quadroMao, nomeMao, legendaMao, MEDIDA_MAO, DEDO, juntasDo, grausJunta } from "./motor/mao.js";
import { analisarLivre, rotulosQuadro, ladoDe, valorTexto, goniometroQuadro, fraseMovimento, comparaReferencia } from "./motor/livre.js";
import * as db from "./db.js";
import { cap } from "./util.js";

// pontos suavizados em Int16 (décimos de pixel); ausente = -32768
export function compactar(xy) {
  const out = new Int16Array(xy.length);
  for (let i = 0; i < xy.length; i++) out[i] = Number.isFinite(xy[i]) ? Math.max(-32767, Math.min(32767, Math.round(xy[i] * 10))) : -32768;
  return out;
}
export function pontosNoQuadro(replay, i) {
  if (!replay?.xy || i < 0 || i >= replay.n) return null;
  const a = new Float64Array(66);
  let ok = false;
  for (let k = 0; k < 66; k++) { const v = replay.xy[i * 66 + k]; a[k] = v === -32768 ? NaN : v / 10; if (v !== -32768) ok = true; }
  return ok ? a : null;
}
export const quadroNoTempo = (replay, t) => Math.max(0, Math.min(replay.n - 1, Math.round((t - (replay.desloc || 0)) / replay.passo)));
export const tempoDoQuadro = (replay, i) => i * replay.passo + (replay.desloc || 0);

// pior e melhor repetição pela nota (ordem estável, como na skill)
export function repsChave(R) {
  const ordem = (R.reps || []).filter(r => r.nota !== null && r.nota !== undefined).map((r, i) => [r, i]).sort((a, b) => a[0].nota - b[0].nota || a[1] - b[1]).map(x => x[0]);
  // com todas as notas iguais não há pior nem melhor: guarda as duas imagens sem esse rótulo
  const empate = ordem.length > 1 && ordem[0].nota === ordem[ordem.length - 1].nota;
  const out = ordem.length ? [[ordem[0], "pior", empate ? "" : "pior"]] : [];
  if (ordem.length > 1) out.push([ordem[ordem.length - 1], "melhor", empate ? "" : "melhor"]);
  return out;
}
export const legendaRep = (R, r, rotulo) => `${cap((UNID_REP[R.unidade_rep] || ["repetição"])[0])} ${r.n}${rotulo ? ` (${rotulo})` : ""} · nota ${r.nota} · ${NOME_LADO[r.lado] || ""}`.replace(/ · $/, "");

// marcha e corrida: imagens do ciclo, quadradas e recortadas em volta do corpo. A primeira mostra os marcadores
// reconhecidos com os nomes (no apoio médio); as outras, os quadros-chave com os ângulos e o centro de massa.
// [chave em rec.quadros, quadro-chave, opções do desenho]
export function imagensCiclo(C) {
  if (!C?.quadros?.length) return [];
  const base = C.quadros.find(q => q.id === "apoio_medio") || C.quadros[0];
  return [["ciclo_marcadores", base, { nomes: true, angulos: false }], ...C.quadros.map(q => [`ciclo_${q.id}`, q, { nomes: false, angulos: true }])];
}
const grauTxt = v => (Number.isFinite(v) ? `${Math.round(v) === 0 ? 0 : Math.round(v)}°` : "—");
const LADO_ADJ = { D: "direito", E: "esquerdo" };
export function legendaCiclo(C, q, chave) {
  if (chave === "ciclo_marcadores") return C.vista === "frontal" ? "Marcadores reconhecidos nos dois lados e o centro de massa"
    : `Marcadores reconhecidos do lado ${LADO_ADJ[q.lado]} (perto da câmera) e o centro de massa`;
  if (C.vista === "frontal") {
    const V = q.valores || {};
    const p = [V.cpd && `queda da pelve ${grauTxt(V.cpd.valor)}`, V.valgo && `valgo ${grauTxt(V.valgo.valor)}`, V.tronco_lateral && `tronco ${grauTxt(V.tronco_lateral.valor)}`].filter(Boolean);
    return `${q.nome}${p.length ? ` · ${p.join(" · ")} (maiores valores do apoio)` : ""}`;
  }
  const A = q.angulos || {};
  let t = `${q.nome} · ${Math.round(q.pct ?? 0)}% do ciclo · lado ${LADO_ADJ[q.lado]} · joelho ${grauTxt(A.joelho)} · quadril ${grauTxt(A.quadril)} · tornozelo ${grauTxt(A.tornozelo)}`;
  if (C.modo === "corrida" && q.id === "contato") {
    t += ` · canela ${grauTxt(A.perna)}`;
    if (Number.isFinite(q.calc_cm)) t += ` · calcanhar ${Math.round(Math.abs(q.calc_cm))}${C.unid === "cm" ? " cm" : "% da perna"} ${q.calc_cm >= 0 ? "à frente do" : "atrás do"} centro de massa`;
  }
  return t;
}

// op: {vista, perna, altura, massa, variante, teste_pedido, velocidade_esteira, ...}
export async function analisarVideo({ blob, cod, op = {}, paciente, data, origem = "arquivo", dadosPose = null, precisao = "normal",
  camLenta = null, aoProgresso = () => {}, sinal = null, desfocar = true, nomeArquivo = null }) {
  const mod = achar(cod);
  if (!mod) throw new Error(`teste desconhecido: ${cod}`);
  let dados = dadosPose;
  if (!dados) dados = await rastrearArquivo(blob, { precisao, fpsMax: mod.FPS_MAX ?? 60, quadrosMax: mod.QUADROS_MAX ?? 1800, camLenta, aoProgresso, sinal });
  aoProgresso({ fase: "analisando" });
  await new Promise(r => setTimeout(r, 0));
  const opc = { ...op, paciente: paciente.nome, data };
  // marcha e corrida: o centro de massa usa a tabela de de Leva do sexo do cadastro (sem ele, a média das duas)
  if (["marcha", "corrida"].includes(mod.CODIGO) && ["feminino", "masculino"].includes(paciente.sexo) && !opc.sexo) opc.sexo = paciente.sexo;
  if (precisao) opc.precisao = precisao;
  if (camLenta) opc.camera_lenta = camLenta;
  opc.desfocar_rosto = !!desfocar;
  const { resultado, R, P } = analisarPose(dados, cod, opc);
  const desloc = dados.info?.fps_arquivo ? 0.25 / dados.info.fps_arquivo : 0;
  const replay = { fps: P.fps, passo: dados.passoArquivo || 1 / P.fps, desloc, n: P.n, w: P.w, h: P.h,
    xy: compactar(P.xy), series: seriesReplay(R), info: dados.info };
  aoProgresso({ fase: "guardando" });
  const videoId = blob ? await db.guardarArquivo(blob, blob.type || "video/mp4") : null;
  // imagens: pior e melhor repetição (como na skill)
  const quadros = {}, legendas = {};
  const escolhidas = repsChave(R);
  if (blob && escolhidas.length) {
    let V = null;
    try {
      V = await abrirVideo(blob);
      for (const [r, tipo, rotulo] of escolhidas) {
        const i = Math.max(0, Math.min(P.n - 1, r.quadro_chave ?? r.fundo ?? r.ini));
        await buscar(V.v, Math.min(tempoDoQuadro(replay, i), Math.max(0, V.dur - 0.001)));
        const pts = pontosNoQuadro(replay, i);
        const img = await capturarQuadro(V.v, pts, { wPts: P.w, rosto: desfocar });
        if (img) {
          quadros[tipo] = await db.guardarArquivo(img, "image/jpeg");
          legendas[tipo] = legendaRep(R, r, rotulo);
        }
      }
    } catch (e) { console.warn("não consegui capturar os quadros-chave", e); }
    finally { V?.fechar(); }
  }
  // marcha e corrida: marcadores reconhecidos e quadros-chave do ciclo com ângulos e centro de massa
  const ciclo = imagensCiclo(resultado.ciclo);
  if (blob && ciclo.length) {
    let V = null;
    try {
      V = await abrirVideo(blob);
      const cortes = recortesCorpo(ciclo.map(([, q]) => pontosNoQuadro(replay, q.i)));
      for (const [k, [chave, q, o]] of ciclo.entries()) {
        await buscar(V.v, Math.min(tempoDoQuadro(replay, q.i), Math.max(0, V.dur - 0.001)));
        const pts = pontosNoQuadro(replay, q.i);
        const img = await capturarQuadro(V.v, pts, { wPts: P.w, rosto: desfocar, largura: 720, esqueletoAlfa: 0.3, qualidade: 0.8, recorte: cortes[k],
          extra: (ctx, e, dx, dy) => desenharQuadroCiclo(ctx, pts, resultado.ciclo, q, { esc: e, dx, dy, ...o }) });
        if (img) { quadros[chave] = await db.guardarArquivo(img, "image/jpeg"); legendas[chave] = legendaCiclo(resultado.ciclo, q, chave); }
      }
    } catch (e) { console.warn("não consegui capturar os quadros do ciclo", e); }
    finally { V?.fechar(); }
  }
  const rec = await db.salvarAvaliacao({ paciente: paciente.id, data, tipo: "video", teste: R.teste, nome: R.nome, origem,
    resultado, video: videoId, videoNome: nomeArquivo, replay, quadros, legendas, quadrosDesfocados: !!desfocar });
  return rec;
}

// ------------------------------------------------------------------ avaliação livre
// rótulos com a cor de cada lado (azul = direito, laranja = esquerdo, verde = corpo todo)
export const rotulosCor = itens => itens.map(it => ({ ...it, cor: COR_ROTULO[it.lado] || COR_ROTULO.C }));

// momento principal: o pico do movimento reconhecido (com o goniômetro nele) ou, sem movimento reconhecido, o
// maior valor (em módulo) do ângulo que mais se moveu entre os escolhidos
export function momentoPrincipal(resultado) {
  const mv = (resultado.movimentos || [])[0];
  if (mv && mv.i_pico !== null && mv.i_pico !== undefined) {
    const a = (resultado.angulos || []).find(x => x.id === mv.id && x.lado === mv.lado) || { id: mv.id, lado: mv.lado, nome: mv.nome, medida: mv.medida, pos: mv.pos, neg: mv.neg };
    return { a, i: mv.i_pico, valor: mv.pico, mv };
  }
  const ids = resultado.selecionados || [];
  let melhor = null;
  for (const id of ids) {
    for (const a of resultado.angulos.filter(a => a.id === id && a.amplitude !== null && a.confiavel !== false)) {
      if (!melhor || a.amplitude > melhor.amplitude) melhor = a;
    }
    if (melhor) break;
  }
  if (!melhor) return null;
  const usarMax = Math.abs(melhor.max) >= Math.abs(melhor.min);
  return { a: melhor, i: usarMax ? melhor.i_max : melhor.i_min, valor: usarMax ? melhor.max : melhor.min };
}
const segs = t => `${(Math.round(t * 100) / 100).toFixed(2).replace(".", ",")} s`;
export const legendaMomento = (m, t) => {
  if (m.mv) {
    const ref = comparaReferencia(m.mv).texto;
    return `${fraseMovimento(m.mv, { posicao: true })}: ${valorTexto(m.mv, m.mv.pico)}${ref ? ` (${ref})` : ""} · ${segs(t)}`;
  }
  return `${m.a.pos ? m.a.nome : `${m.a.nome} (${m.a.medida})`}${m.a.lado !== "G" ? ` ${ladoDe(m.a.id, m.a.lado)}` : ""}: ${valorTexto(m.a, m.valor)} · ${segs(t)}`;
};
// goniômetro do movimento principal num quadro (para as imagens do laudo)
export function gonioDoMomento(resultado, pts, c, mv, valor = null) {
  if (!mv || !pts) return null;
  const g = goniometroQuadro(pts, resultado.vista, c, mv.id, mv.lado, resultado.postura || null);
  if (g && Number.isFinite(valor)) g.valor = valor;
  return g;
}

// nome da avaliação livre: o que a pessoa escreveu ou, sem nome, o movimento reconhecido
export function nomeLivre(resultado) {
  if (resultado.movimento) return `Avaliação livre · ${resultado.movimento}`;
  const mv = (resultado.movimentos || [])[0];
  return mv ? `Avaliação livre · ${fraseMovimento(mv).toLowerCase()}` : "Avaliação livre";
}

// vídeo -> pontos -> ângulos de todas as articulações -> avaliação guardada (tipo "livre")
export async function analisarLivreVideo({ blob, op = {}, paciente, data, origem = "arquivo", dadosPose = null, precisao = "normal",
  camLenta = null, aoProgresso = () => {}, sinal = null, desfocar = true, nomeArquivo = null }) {
  let dados = dadosPose;
  if (!dados) dados = await rastrearArquivo(blob, { precisao, fpsMax: 60, quadrosMax: 3600, camLenta, aoProgresso, sinal });
  aoProgresso({ fase: "analisando" });
  await new Promise(r => setTimeout(r, 0));
  const { resultado, xyC, P, ctx } = analisarLivre(dados, op);
  resultado.opcoes = Object.fromEntries(Object.entries({ ...op, precisao, camera_lenta: camLenta || undefined, desfocar_rosto: !!desfocar }).filter(([, v]) => v !== undefined && v !== null && v !== ""));
  const desloc = dados.info?.fps_arquivo ? 0.25 / dados.info.fps_arquivo : 0;
  const replay = { fps: P.fps, passo: dados.passoArquivo || 1 / P.fps, desloc, n: P.n, w: P.w, h: P.h, xy: xyC, info: dados.info };
  aoProgresso({ fase: "guardando" });
  const videoId = blob ? await db.guardarArquivo(blob, blob.type || "video/mp4") : null;
  const quadros = {}, legendas = {};
  const mp = momentoPrincipal(resultado);
  if (blob && mp && mp.i !== null) {
    let V = null;
    try {
      V = await abrirVideo(blob);
      const t = tempoDoQuadro(replay, mp.i);
      await buscar(V.v, Math.min(t, Math.max(0, V.dur - 0.001)));
      const pts = pontosNoQuadro(replay, mp.i);
      const c = { d: ctx.d[mp.i], r: ctx.r[mp.i] };
      const gonio = gonioDoMomento(resultado, pts, c, mp.mv, mp.valor);
      const itens = rotulosCor(rotulosQuadro(pts, resultado.vista, c, resultado.selecionados, { postura: resultado.postura || null, exceto: mp.mv ? `${mp.mv.id}:${mp.mv.lado}` : null }));
      const img = await capturarQuadro(V.v, pts, { wPts: P.w, rosto: desfocar, rotulosItens: itens, gonio });
      if (img) { quadros.extremo = await db.guardarArquivo(img, "image/jpeg"); legendas.extremo = legendaMomento(mp, mp.i / P.fps); }
    } catch (e) { console.warn("não consegui capturar o quadro principal", e); }
    finally { V?.fechar(); }
  }
  return db.salvarAvaliacao({ paciente: paciente.id, data, tipo: "livre", teste: "livre", nome: nomeLivre(resultado), origem, resultado, video: videoId,
    videoNome: nomeArquivo, replay, quadros, legendas, momentos: [], goniometria: [], quadrosDesfocados: !!desfocar });
}

// ------------------------------------------------------------------ punho e dedos (modelo da mão)
// imagem de um quadro com a mão (do vídeo ou, com v nulo, só o esqueleto): o goniômetro do punho e os valores das
// articulações do dedo escolhido (no polegar, o polegar). S: as séries da medida (analisarMao ou medirDoReplay)
export async function imagemMao(v, rec, S, i, { largura = 720, dedo = undefined, gonio = true } = {}) {
  const R = rec.replay, d = rec.resultado, q = quadroMao(R, i);
  if (!q) return null;
  const op = { wPts: R.w, hPts: R.h, largura, mao: { lado: d.lado } };
  const M = MEDIDA_MAO[d.alvo], m = (d.movimentos || [])[0];
  if (M?.tipo === "punho" && gonio) {
    const valor = S?.punho?.[M.eixo]?.[i];
    op.gonio = gonioPunho(q.xy, d.punho?.zero_img, Number.isFinite(valor) ? valor : m?.pico, M.eixo);
  }
  const dd = dedo === undefined ? (M?.tipo === "polegar" ? "polegar" : null) : dedo;
  if (dd && DEDO[dd]) {
    op.mao.destaque = DEDO[dd].pts;
    op.rotulosItens = juntasDo(dd).map(j => {
      const val = S?.J?.[j.id]?.[i];
      return Number.isFinite(val) ? { ponto: j.pts[1], texto: `${j.sigla} ${grausJunta(val)}`, lado: "E", cor: COR_ROTULO[d.lado] || COR_ROTULO.C } : null;
    }).filter(Boolean);
  }
  return capturarQuadro(v, q.xy, op);
}

// vídeo -> pontos da mão -> ângulos do punho e dos dedos -> avaliação guardada (tipo "mao")
export async function analisarMaoVideo({ blob, op = {}, paciente, data, origem = "arquivo", dadosMao = null, camLenta = null,
  aoProgresso = () => {}, sinal = null, nomeArquivo = null }) {
  let dados = dadosMao;
  if (!dados) dados = await rastrearMaoArquivo(blob, { fpsMax: 60, quadrosMax: 1800, camLenta, aoProgresso, sinal, lado: op.lado });
  aoProgresso({ fase: "analisando" });
  await new Promise(r => setTimeout(r, 0));
  const { resultado, xyC, wlC, S } = analisarMao(dados, op);
  resultado.opcoes = Object.fromEntries(Object.entries({ ...op, camera_lenta: camLenta || undefined }).filter(([, v]) => v !== undefined && v !== null && v !== ""));
  const desloc = dados.info?.fps_arquivo ? 0.25 / dados.info.fps_arquivo : 0;
  const replay = { fps: dados.fps, passo: dados.passoArquivo || 1 / dados.fps, desloc, n: dados.n, w: dados.w, h: dados.h, xy: xyC, wl: wlC, mao: true, info: dados.info };
  aoProgresso({ fase: "guardando" });
  const videoId = blob ? await db.guardarArquivo(blob, blob.type || "video/mp4") : null;
  const quadros = {}, legendas = {};
  const mo = resultado.momento;
  if (blob && mo && Number.isInteger(mo.i)) {
    let V = null;
    try {
      V = await abrirVideo(blob);
      await buscar(V.v, Math.min(tempoDoQuadro(replay, mo.i), Math.max(0, V.dur - 0.001)));
      const img = await imagemMao(V.v, { replay, resultado }, S, mo.i);
      if (img) { quadros.extremo = await db.guardarArquivo(img, "image/jpeg"); legendas.extremo = legendaMao(resultado, mo.i / dados.fps); }
    } catch (e) { console.warn("não consegui capturar o quadro principal", e); }
    finally { V?.fechar(); }
  }
  return db.salvarAvaliacao({ paciente: paciente.id, data, tipo: "mao", teste: "mao", nome: nomeMao(resultado), origem, resultado, video: videoId,
    videoNome: nomeArquivo, replay, quadros, legendas, momentos: [], goniometria: [], quadrosDesfocados: false });
}
