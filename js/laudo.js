// Documentos gerados a partir dos resultados: laudo da sessão (profissional), devolutiva (paciente,
// atleta ou treinador), relatório da bateria, evolução, aula do teste e caso clínico. Mesma estrutura
// do relatório da skill; todo texto vindo do banco é escapado.
import * as C from "./motor/conteudo.js";
import * as B from "./motor/bateria.js";
import { evolucao } from "./motor/evolucao.js";
import { PROTOCOLOS } from "./motor/analisar.js";
import { esc, f, fu, dataBR, cap, plural, idade } from "./util.js";
import { montar, serieTempo, evolucaoSVG, seriesLados, COR_LADO, curvaCiclo, barrasFases } from "./graficos.js";
import { FAMILIA, GRUPOS, def, seriesLivre, descompactarXY, contextoSerie, ladoDe, POSTURAS, fraseMovimento, comparaReferencia, amplitudeMov } from "./motor/livre.js";
import * as MAO from "./motor/mao.js";
import { MARCADORES, QUADROS as QUADROS_CICLO, REF_MARCHA, FASES_MARCHA, VARIAVEIS as VARS_CICLO, REFERENCIAS_CICLO } from "./motor/ciclo.js";
import { integrar } from "./motor/condicoes.js";
import { questionario as defQuestionario, mudanca } from "./motor/questionarios.js";
import { blocoCondicao, blocoQuestionarios, sintese } from "./laudo_condicao.js";

const ROT_ST = { ok: "ok", atencao: "atenção", alterado: "alterado", sem_dado: "sem dado", info: "—" };
const NOME_L = { D: "direita", E: "esquerda", G: "geral" };
const DISCLAIMER_2D = "Análise 2D por vídeo com rastreamento automático de pontos do corpo (MediaPipe). Os valores são estimativas para apoiar a avaliação clínica, não substituem o exame físico.";
export const NOTA_CONDICAO = "Avaliação por condição: os testes clínicos e os questionários são registrados pelo profissional; os clusters, as faixas de leitura e as recomendações seguem as referências citadas e não substituem o julgamento clínico.";
const DISCLAIMER_MAO = "Punho e dedos medidos com o modelo da mão de 21 pontos (MediaPipe). Quando o plano do movimento está de frente para a câmera, o ângulo vem da imagem; quando o dedo dobra na direção da câmera, é uma estimativa 3D do modelo, marcada como estimada. O punho é medido a partir da posição neutra do começo do vídeo (ou do quadro escolhido), com o antebraço apoiado. Confirme valores limítrofes com o goniômetro."
// avaliações que não são protocolos (sem critérios nem achados): a livre, a da mão, a por condição e os questionários
const SEM_PROTOCOLO = new Set(["livre", "mao", "condicao", "questionario"]);
const ehProtocolo = r => !SEM_PROTOCOLO.has(r.tipo);

export class Doc {
  constructor() { this.h = []; this.depois = []; this.n = 0; }
  add(...s) { this.h.push(...s); return this; }
  grafico(desenhar, rotulo = "") {
    const id = `graf-${++this.n}-${Math.random().toString(36).slice(2, 7)}`;
    this.h.push(`<figure class="grafico" id="${id}" aria-label="${esc(rotulo)}"></figure>`);
    const ctrl = { g: null };
    this.depois.push(raiz => { const el = raiz.querySelector(`#${id}`); if (el) ctrl.g = montar(el, desenhar); });
    return ctrl;
  }
  montar(el) { el.innerHTML = this.h.join(""); for (const fn of this.depois) fn(el); }
}

// ------------------------------------------------------------------ apoio
const un = u => (u === "°" || u === "%" || !u ? (u || "") : ` ${u}`);
export const unidRep = d => C.UNID_REP[d.unidade_rep] || ["repetição", "repetições"];
const tabela = (cab, linhas, classe = "") => `<div class="rolar"><table class="${classe}"><thead><tr>${cab.map(c => `<th>${c}</th>`).join("")}</tr></thead><tbody>${linhas.join("")}</tbody></table></div>`;
const td = (x, st = null, cls = "") => `<td class="${st ? `st-${st}` : ""} ${cls}">${x}</td>`;
const chip = st => `<span class="chip st-${esc(st)}">${esc(ROT_ST[st] || st)}</span>`;

// resultado guardado -> formato da skill (com _tipo, _arquivo, _data e a imagem da pior repetição)
export function prep(rec) {
  const d = { ...rec.resultado };
  if (rec.tipo === "video" && rec.quadros?.pior) d.arquivos = { ...(d.arquivos || {}), quadro_pior: rec.quadros.pior };
  return C.preparar(d, rec.id, rec.data);
}
export function rotuloLado(d, l, s) {
  if (s && !["direita", "esquerda"].includes(s.perna)) return cap(s.perna);
  return cap(C.lado_txt(l, d.teste)) || cap(NOME_L[l] || "");
}
export function linhaPaciente(p, data, aj) {
  const partes = [esc(p.nome)];
  const i = idade(p.nascimento, data);
  if (i !== null) partes.push(`${i} anos`);
  if (p.altura) partes.push(`${f(p.altura, 0)} cm`);
  if (p.esporte) partes.push(esc(p.esporte));
  partes.push(dataBR(data));
  return partes.join(" · ");
}
export function cabecalho(D, titulo, sub, faixa) {
  D.add(`<header class="doc-cab"><p class="doc-faixa">${esc(faixa)}</p><h1>${esc(titulo)}</h1><p class="doc-sub">${sub}</p></header>`);
}
export function assinatura(D, aj) {
  if (!aj.profissional) return;
  D.add(`<div class="assina"><span class="linha"></span><p><b>${esc(aj.profissional)}</b>${aj.registro ? ` · ${esc(aj.registro)}` : ""}${aj.servico ? `<br>${esc(aj.servico)}` : ""}</p></div>`);
}

// ------------------------------------------------------------------ bloco de um teste em vídeo
export function blocoVideo(D, rec, imgs = new Map(), { titulo = true } = {}) {
  const d = rec.resultado, res = d.resumo || {};
  const [sing, plur] = unidRep(d);
  if (titulo) D.add(`<h2 class="teste-tit">${esc(d.nome)} <small>vista ${esc(d.vista)}${rec.origem === "camera" ? " · câmera ao vivo" : ""}</small></h2>`);
  const linhas = [];
  for (const [l, s] of Object.entries(res.lados || {})) {
    let t = `<b>${esc(rotuloLado(d, l, s))}</b> · ${plural(s.repeticoes, sing, plur)} · nota média <b>${s.nota ?? "—"}</b>`;
    if (s.piva_media !== null && s.piva_media !== undefined) t += ` · qualidade (Piva) ${f(s.piva_media, 1)}/6 – <b>${esc(s.piva_classe)}</b>`;
    if (s.confiavel === false) t += " · <i>lado mais distante da câmera (estimado)</i>";
    linhas.push(`<p>${t}</p>`);
    const ach = (s.achados || []).slice(0, 4);
    if (ach.length) linhas.push(`<ul class="lista">${ach.map(a => `<li>${esc(a.nome)}: alerta em ${a.reps} de ${s.repeticoes}${a.alterado ? ` (${a.alterado} alterado)` : ""}</li>`).join("")}</ul>`);
  }
  if (res.cadencia && !res.medidas) {
    linhas.push(`<p>Cadência: <b>${f(res.cadencia, 0)} passos/min</b>${res.passo_cm ? ` · passo ≈ ${f(res.passo_cm, 0)} cm` : ""}${res.simetria?.apoio_pct !== null && res.simetria?.apoio_pct !== undefined ? ` · diferença de apoio entre lados ${f(res.simetria.apoio_pct, 0)}%` : ""}</p>`);
  }
  for (const [cid, a] of Object.entries(res.assimetria || {})) linhas.push(`<p>Diferença entre lados (${esc(cid)}): direita ${esc(f(a.direita))}° × esquerda ${esc(f(a.esquerda))}°</p>`);
  if (linhas.length) D.add(`<h3>Resumo</h3>`, ...linhas);
  const dica = Object.values(res.lados || {}).find(s => (s.achados || []).length)?.dica_principal;
  if (dica) D.add(`<p class="dica">${esc(dica)}</p>`);

  if (res.medidas?.length) {
    D.add(`<h3>Medidas</h3>`, tabela(["Medida", "Valor", "Referência"], res.medidas.map(x =>
      `<tr><td>${esc(x.nome)}</td>${td(`<b>${esc(x.texto || fu(x.valor, x.unid, casasDe(x)))}</b>`, ["ok", "atencao", "alterado"].includes(x.status) ? x.status : null)}<td>${esc(x.ref || "")}</td></tr>`)));
  }
  if (d.ciclo) blocoCiclo(D, rec, imgs);
  const figs = [["pior", rec.legendas?.pior], ["melhor", rec.legendas?.melhor]].filter(([k]) => rec.quadros?.[k] && imgs.get(rec.quadros[k]));
  if (figs.length) {
    D.add(`<h3>Momentos-chave</h3><div class="quadros">${figs.map(([k, leg]) => `<figure><img src="${imgs.get(rec.quadros[k])}" alt="${esc(leg || k)}"><figcaption>${esc(leg || "")}</figcaption></figure>`).join("")}</div>`);
  }
  const s0 = rec.replay?.series?.[0];
  if (s0 && rec.replay.fps) {
    D.add(`<h3>Ao longo do vídeo <small>${esc(s0.rotulo)}${s0.unid ? ` (${esc(s0.unid)})` : ""}</small></h3>`);
    D.grafico(serieTempo(s0, rec.replay.fps, d.reps || [], { unidRep: sing }), s0.rotulo);
  }
  if ((d.reps || []).length) {
    const ordem = [], nomes = {};
    for (const r of d.reps) for (const c of r.checks) { nomes[c.id] = c.nome; if (!ordem.includes(c.id)) ordem.push(c.id); }
    const pontua = new Set(d.reps.flatMap(r => r.checks.filter(c => c.peso).map(c => c.id)));
    const visivel = new Set(d.reps.flatMap(r => r.checks.filter(c => c.painel !== false).map(c => c.id)));
    const ids = [...ordem.filter(i => pontua.has(i)), ...ordem.filter(i => !pontua.has(i) && visivel.has(i))].slice(0, 7);
    const lin = d.reps.map(r => `<tr><td>${r.n}</td><td>${esc(NOME_L[r.lado] || "-")}</td><td><b>${r.nota ?? "-"}</b></td>${ids.map(cid => {
      const c = r.checks.find(c => c.id === cid);
      if (!c || (c.valor === null && !c.texto)) return "<td>-</td>";
      return td(esc(c.texto || fu(c.valor, c.unid)), ["ok", "atencao", "alterado"].includes(c.status) ? c.status : null);
    }).join("")}</tr>`);
    D.add(`<h3>Por ${esc(sing)}</h3>`, tabela(["#", "Lado", "Nota", ...ids.map(i => esc(nomes[i]))], lin, "compacta"));
  }
  const lados = res.lados || {};
  const nomesC = {};
  for (const r of d.reps || []) for (const c of r.checks) nomesC[c.id] = [c.nome, c.unid];
  const todas = [];
  for (const s of Object.values(lados)) for (const k of Object.keys(s.metricas || {})) if (!todas.includes(k)) todas.push(k);
  if (todas.length) {
    const cols = ["D", "E", "G"].filter(l => l in lados);
    const cab = ["Variável", ...cols.map(l => esc(rotuloLado(d, l, lados[l])))];
    const dif = cols.length === 2 && cols[0] === "D" && cols[1] === "E";
    if (dif) cab.push("Diferença");
    const lin = todas.map(k => {
      const [nome, u] = nomesC[k] || [lados[cols[0]]?.metricas?.[k]?.nome || k, lados[cols[0]]?.metricas?.[k]?.unid || ""];
      const vals = [];
      const cels = cols.map(l => {
        const mt = lados[l].metricas?.[k];
        if (!mt || mt.media === null || mt.media === undefined) { vals.push(null); return "<td>-</td>"; }
        vals.push(mt.media);
        let t = `<b>${f(mt.media)}</b>`;
        if (mt.dp !== null && mt.dp !== undefined && lados[l].repeticoes > 1) t += ` ± ${f(mt.dp)}`;
        if (mt.min !== null && mt.min !== undefined && lados[l].repeticoes > 1) t += ` <small>(${f(mt.min)} a ${f(mt.max)})</small>`;
        return `<td>${t}</td>`;
      });
      if (dif) cels.push(`<td>${vals.includes(null) ? "-" : f(Math.abs(vals[0] - vals[1]))}</td>`);
      return `<tr><td>${esc(nome)}${u ? ` (${esc(u)})` : ""}</td>${cels.join("")}</tr>`;
    });
    D.add(`<h3>Todas as variáveis <small>média ± desvio (mínimo a máximo)</small></h3>`, tabela(cab, lin, "compacta"));
  }
  const crit = [], vistos = new Set();
  for (const r of d.reps || []) for (const c of r.checks) {
    if (vistos.has(c.id) || !c.criterio) continue;
    vistos.add(c.id);
    crit.push(`<tr><td><b>${esc(c.nome)}</b></td><td>${esc(decimalBR(c.criterio))}</td></tr>`);
  }
  if (crit.length) D.add(`<h3>Critérios usados <small>verde = ok · amarelo = atenção · vermelho = alterado</small></h3>`, tabela(["Critério", "Faixas"], crit));
  const notas = [...(d.avisos || [])];
  if (notas.length) D.add(`<h3>Observações</h3><ul class="lista nota">${notas.map(n => `<li>${esc(avisoApp(n))}</li>`).join("")}</ul>`);
}
// ------------------------------------------------------------------ ciclo da marcha e da corrida
// Marcadores biomecânicos reconhecidos, quadros-chave do ciclo mais típico, fases, curvas médias de cada lado (0 a 100%
// do ciclo) e centro de massa. Vem de resultado.ciclo (motor/ciclo.js) e das imagens ciclo_* guardadas na análise.
const LADO_ADJ = { D: "direito", E: "esquerdo" };
const LEG_LADOS = `<span><span class="pt" style="--c:var(--cor-d)"></span>direito</span><span><span class="pt" style="--c:var(--cor-e)"></span>esquerdo</span>`;
const num = v => (typeof v === "number" && Number.isFinite(v) ? v : null);
// esperado na marcha normal (Perry e Burnfield; quadril = coxa em relação à vertical; tornozelo − = flexão plantar)
const REF_PICO_MARCHA = { joelho_contato: "≈ 0-5°", joelho_resposta: "≈ 15°", joelho_balanco: "≈ 60°", quadril_extensao: "≈ 20°", quadril_flexao: "≈ 25°", tornozelo_df: "≈ 10°", tornozelo_pf: "≈ −15°" };
export const refsMarcha = v => (REF_MARCHA[v] ? FASES_MARCHA.map((p, k) => ({ pct: p.fim, valor: REF_MARCHA[v][k], nome: p.nome })) : null);
export const nomeLadoCiclo = l => LADO_ADJ[l] || "";
function figurasCiclo(rec, imgs, chaves, obs = {}) {
  const q = rec.quadros || {}, L = rec.legendas || {};
  return chaves.filter(k => q[k] && imgs.get(q[k])).map(k => `<figure><img src="${imgs.get(q[k])}" alt="${esc(L[k] || "Quadro do ciclo")}"><figcaption>${esc(L[k] || "")}${obs[k] ? `<span class="obs">${esc(obs[k])}</span>` : ""}</figcaption></figure>`).join("");
}
export const tabelaMarcadores = vista => tabela(["Marcador", "Ponto do modelo", "Para que serve"],
  MARCADORES[vista].map(m => `<tr><td><b>${esc(m.nome)}</b></td><td>${esc(m.modelo)}</td><td>${esc(m.uso)}</td></tr>`), "compacta");
// uma curva do ciclo num quadro com título e o sentido do sinal
export function itemCurva(D, C, v, { altura = 190, aoGuardar = null } = {}) {
  const V = VARS_CICLO[v], cm = v === "cm";
  if (!V || !Object.values(C.curvas || {}).some(o => o?.[v]?.m?.some(x => x !== null))) return;
  D.add(`<div class="evo-item"><h5>${esc(V.nome)} <small>(${esc(V.desc)}${cm ? `, ${esc(C.unid === "cm" ? "cm" : "% da perna")}` : ""})</small></h5><p class="sinal-txt">+ ${esc(V.pos)} · − ${esc(V.neg)}</p>`);
  const h = D.grafico(curvaCiclo(C.curvas, v, { altura, refs: C.modo === "corrida" ? null : refsMarcha(v), unid: cm ? C.unid : "°", nome: V.nome, rotuloRef: "marcha normal" }), `${V.nome} ao longo do ciclo`);
  aoGuardar?.(h);
  D.add(`</div>`);
}
export function blocoCiclo(D, rec, imgs = new Map(), { imagens = true, graficos = true } = {}) {
  const C = rec.resultado?.ciclo;
  if (!C) return;
  const corrida = C.modo === "corrida", modo = corrida ? "corrida" : "marcha";
  const uCM = C.unid === "cm" ? "cm" : "% da perna";
  if (C.vista === "frontal") {
    D.add(`<h3>Ciclo da ${modo} de frente <small>marcadores e centro de massa</small></h3>`);
    const obs = "O que observar: a pelve do lado do pé que está no ar não deve cair muito, o joelho de apoio fica alinhado entre o quadril e o pé (sem ir para dentro) e o tronco fica perto da vertical.";
    const fm = imagens ? figurasCiclo(rec, imgs, ["ciclo_marcadores"]) : "";
    const figs = imagens ? figurasCiclo(rec, imgs, (C.quadros || []).map(q => `ciclo_${q.id}`), Object.fromEntries((C.quadros || []).map(q => [`ciclo_${q.id}`, obs]))) : "";
    if (fm) D.add(`<div class="quadros largos marc">${fm}</div>`);
    if (figs) D.add(`<div class="quadros ciclo">${figs}</div>`);
    const cm = C.cm || {};
    if (num(cm.oscilacao) !== null) D.add(`<p>Centro de massa: sobe e desce <b>${f(cm.oscilacao, 1)} ${uCM}</b>${num(cm.lateral) !== null ? ` e vai de um lado ao outro <b>${f(cm.lateral, 1)} ${uCM}</b>` : ""} a cada passada <small>(mediana de ${plural(cm.passadas, "passada", "passadas")})</small>.</p>`);
    D.add(`<h4>Marcadores biomecânicos <small>vista de frente</small></h4>`, tabelaMarcadores("frontal"));
    D.add(`<ul class="lista nota"><li>De frente, a câmera mostra bem o que acontece para os lados (pelve, joelho e tronco), mas a queda da pelve medida em 2D concorda só em parte com a medida 3D de laboratório: use para acompanhar a mudança do mesmo paciente.</li><li>A distância até a câmera muda durante a ${modo}: as distâncias do centro de massa são aproximadas.</li>${(C.avisos || []).map(a => `<li>${esc(a)}</li>`).join("")}</ul>`);
    return;
  }
  const F = C.fases || {}, lados = ["D", "E"].filter(l => F[l]);
  const rotL = l => `${cap(LADO_ADJ[l])}${F[l]?.confiavel === false ? " <small>(estimado)</small>" : ""}`;
  D.add(`<h3>Ciclo da ${modo} <small>marcadores biomecânicos, fases e centro de massa</small></h3>`);
  D.add(`<p>Ciclos completos analisados (do contato de um pé até o próximo contato do mesmo pé): ${lados.map(l => `${LADO_ADJ[l]} <b>${F[l].ciclos}</b>`).join(" · ")}. O lado ${LADO_ADJ[C.lado_perto] || ""} estava perto da câmera; o outro é estimado.</p>`);
  // marcadores
  const fm = imagens ? figurasCiclo(rec, imgs, ["ciclo_marcadores"]) : "";
  D.add(`<h4>Marcadores biomecânicos</h4>${fm ? `<div class="quadros largos marc">${fm}</div>` : ""}`, tabelaMarcadores("sagital"),
    `<p class="nota">O modelo estima o centro de cada articulação na imagem, no lugar dos marcadores colados na pele. Nas imagens: círculo branco com anel colorido = marcador (azul = direito, laranja = esquerdo; o lado longe da câmera fica menor e mais claro); círculo dividido em quatro = centro de massa do corpo, calculado pela massa e pela posição de cada segmento (de Leva, 1996).</p>`);
  // quadros-chave
  const repL = LADO_ADJ[C.representativo?.lado] || "";
  const obs = Object.fromEntries((QUADROS_CICLO[C.modo] || []).map(q => [`ciclo_${q.id}`, `O que observar: ${q.obs}`]));
  const fq = imagens ? figurasCiclo(rec, imgs, (C.quadros || []).map(q => `ciclo_${q.id}`), obs) : "";
  if (fq) D.add(`<h4>Quadros-chave <small>do ciclo mais típico do lado ${repL}</small></h4><div class="quadros ciclo">${fq}</div>`);
  else if ((C.quadros || []).length) {
    D.add(`<h4>Quadros-chave <small>do ciclo mais típico do lado ${repL}</small></h4>`, tabela(["Momento", "% do ciclo", "Joelho", "Quadril", "Tornozelo", "Tronco"],
      C.quadros.map(q => `<tr><td><b>${esc(q.nome)}</b></td><td>${f(q.pct, 0)}%</td>${["joelho", "quadril", "tornozelo", "tronco"].map(v => `<td>${fu(q.angulos?.[v], "°", 0)}</td>`).join("")}</tr>`), "compacta"));
  }
  // fases e tempos
  D.add(`<h4>Fases do ciclo</h4>`);
  if (graficos) D.grafico(barrasFases(C.curvas, { marcha: !corrida }), "Fases do ciclo de cada lado");
  D.add(`<p class="legenda"><span>parte cheia = apoio (pé no chão)</span><span>parte vazia = balanço (pé no ar)</span>${corrida ? "<span>na corrida não há duplo apoio: entre um apoio e o outro, os dois pés ficam no ar (voo)</span>" : "<span>parte mais escura = duplo apoio (os dois pés no chão)</span>"}</p>`);
  const sim = Object.fromEntries((C.simetria || []).map(s => [s.id, s]));
  const LINHAS = [["ciclos", "Ciclos analisados", "", 0], ["passada_s", "Duração da passada", "s", 2], ["variabilidade_pct", "Variação da passada entre os ciclos", "%", 1],
    ...(corrida ? [
      ["contato_ms", "Tempo de contato", "ms", 0], ["voo_ms", "Tempo de voo", "ms", 0], ["fator_carga_pct", "Fator de carga (contato ÷ passada)", "%", 1],
      ["pisada", "Padrão de pisada", "", null], ["cm_osc", "Oscilação vertical do centro de massa", uCM, 1], ["calc_cm", "Calcanhar à frente do centro de massa no contato", uCM, 1],
    ] : [
      ["apoio_pct", "Apoio", "% do ciclo", 1, "≈ 60%"], ["balanco_pct", "Balanço", "% do ciclo", 1, "≈ 40%"],
      ["duplo_apoio_pct", "Duplo apoio (os dois pés no chão)", "% do ciclo", 1, "≈ 20% (2 × 10%)"], ["apoio_simples_pct", "Apoio simples (um pé no chão)", "% do ciclo", 1, "≈ 40%"],
      ["cm_osc", "Oscilação vertical do centro de massa", uCM, 1],
    ])];
  const dois = lados.length === 2;
  const cab = ["Medida", ...lados.map(rotL), ...(dois ? ["Diferença"] : []), ...(corrida ? [] : ["Marcha normal"])];
  const lin = LINHAS.filter(([k]) => lados.some(l => F[l][k] !== null && F[l][k] !== undefined)).map(([k, nome, u, casas, ref]) => {
    const cel = l => {
      const v = F[l][k];
      if (k === "pisada") return v ? esc(v) : "—";
      if (num(v) === null) return "—";
      return `<b>${f(v, casas)}</b>${k === "passada_s" && num(F[l].passada_dp) !== null ? ` ± ${f(F[l].passada_dp, 2)}` : ""}`;
    };
    let difc = "";
    if (dois) {
      const s = sim[k], a = F.D[k], b = F.E[k];
      if (s && s.indice !== null) difc = `<td><b>${f(s.dif, casas)}</b> <small>(${f(s.indice, 1)}%)</small> ${chip(s.status)}</td>`;
      else if (k === "pisada") difc = `<td>${a && b ? (a === b ? "igual" : "diferente") : "—"}</td>`;
      else if (k === "ciclos") difc = "<td></td>";
      else difc = `<td>${num(a) !== null && num(b) !== null ? f(Math.abs(a - b), casas) : "—"}</td>`;
    }
    return `<tr><td>${esc(nome)}${u ? ` <small>(${esc(u)})</small>` : ""}</td>${lados.map(l => `<td>${cel(l)}</td>`).join("")}${difc}${corrida ? "" : `<td>${esc(ref || "")}</td>`}</tr>`;
  });
  D.add(tabela(cab, lin, "compacta"));
  if (dois && (C.simetria || []).some(s => s.indice !== null)) D.add(`<p class="nota">Entre parênteses, o índice de assimetria (diferença ÷ média dos dois lados): até 5% ok, de 5% a 10% atenção, acima de 10% alterado.</p>`);
  // ângulos-chave das curvas médias
  const Pk = C.picos || {}, NP = C.nomes_picos || {}, ladosP = ["D", "E"].filter(l => Pk[l]);
  const idsP = ladosP.length ? Object.keys(Pk[ladosP[0]]) : [];
  if (idsP.length) {
    const cabP = ["Ângulo", ...ladosP.map(rotL), ...(ladosP.length === 2 ? ["Diferença"] : []), ...(corrida ? [] : ["Marcha normal"])];
    const linP = idsP.map(k => {
      const vals = ladosP.map(l => num(Pk[l][k]));
      return `<tr><td>${esc(NP[k]?.[0] || k)}</td>${vals.map(v => `<td>${v === null ? "—" : `<b>${f(v, 0)}°</b>`}</td>`).join("")}${ladosP.length === 2 ? `<td>${vals.includes(null) ? "—" : `${f(Math.abs(vals[0] - vals[1]), 0)}°`}</td>` : ""}${corrida ? "" : `<td>${esc(REF_PICO_MARCHA[k] || "")}</td>`}</tr>`;
    });
    D.add(`<h4>Ângulos-chave <small>da curva média de cada lado</small></h4>`, tabela(cabP, linP, "compacta"));
  }
  // curvas
  if (graficos && C.curvas) {
    D.add(`<h4>Curvas do ciclo <small>média ± desvio entre os ciclos, de 0% (contato) a 100% (o próximo contato do mesmo pé)</small></h4>`,
      `<p class="legenda">${LEG_LADOS}<span>faixa clara = ± 1 desvio</span><span>tracejado = retirada do pé (fim do apoio)</span>${corrida ? "" : "<span>◇ marcha normal por fase (Perry e Burnfield)</span>"}</p>`);
    D.add(`<div class="evo-grade">`);
    for (const v of ["joelho", "quadril", "tornozelo", "cm"]) itemCurva(D, C, v);
    D.add(`</div><details class="como"><summary>Mais curvas: pé, canela e tronco</summary><div class="evo-grade">`);
    for (const v of ["pe", "perna", "tronco"]) itemCurva(D, C, v);
    D.add(`</div></details>`);
  }
  const fps = rec.replay?.fps || 30;
  const notas = [
    "Os pontos são estimados pelo modelo a partir da imagem. Em estudos com vídeo comum feito de lado, os ângulos do quadril e do joelho ficam perto dos medidos em laboratório; o tornozelo e o lado longe da câmera são menos precisos.",
    `O contato e a retirada do pé vêm do movimento dos pés na imagem. Com ${f(fps, 0)} quadros por segundo, cada quadro vale ${f(1000 / fps, 0)} ms: a variação da passada inclui esse erro.`,
    ...(C.avisos || []),
  ];
  D.add(`<ul class="lista nota">${notas.map(n => `<li>${esc(n)}</li>`).join("")}</ul>`);
}

// números dos critérios vêm no formato do Python ("1.0", "3.5"): no laudo, "1" e "3,5"
export const decimalBR = t => String(t).replace(/(\d+)\.(\d+)/g, (_, i, d) => (/^0+$/.test(d) ? i : `${i},${d}`));
// avisos da skill escritos para a linha de comando
export function avisoApp(t) {
  return decimalBR(t).replace(/--altura/g, "a altura do paciente (cadastro)").replace(/--velocidade-esteira/g, "a velocidade da esteira")
    .replace(/--perna/g, "o lado testado").replace(/--vista/g, "a vista").replace(/--massa/g, "a massa (cadastro)")
    .replace(/--camera-lenta/g, "câmera lenta").replace(/--dados/g, "as medidas da fita").replace(/Informe a altura/g, "Informe a altura");
}

// tempos curtos (6 m cronometrado) e razões (I:Q) com centésimos; o resto com uma casa
const casasDe = x => ((x.unid === "s" && Math.abs(x.valor) < 10) || (!x.unid && /raz[aã]o/i.test(x.nome || "")) ? 2 : 1);
export function blocoCalculo(D, rec, { titulo = true } = {}) {
  const d = rec.resultado;
  if (titulo) D.add(`<h2 class="teste-tit">${esc(d.nome || C.nome_teste({ ...d, _tipo: "calculo" }))} <small>${esc(B.MODO_CALC[d.teste] || "medidas")}</small></h2>`);
  D.add(tabela(["Medida", "Valor", "Referência"], (d.medidas || []).map(x =>
    `<tr><td>${esc(x.nome)}</td>${td(`<b>${esc(x.texto || fu(x.valor, x.unid, casasDe(x)))}</b>`, ["ok", "atencao", "alterado"].includes(x.status) ? x.status : null)}<td>${esc(x.ref || "")}</td></tr>`)));
  if ((d.avisos || []).length) D.add(`<ul class="lista nota">${d.avisos.map(a => `<li>${esc(a)}</li>`).join("")}</ul>`);
}

export function blocoBateria(D, b, { titulo = true } = {}) {
  if (titulo) D.add(`<h2 class="teste-tit">${esc(b.nome)} <small>${b.tipo === "triagem" ? "triagem" : "critérios de retorno"}${b.acometido ? ` · lado acometido: ${esc(b.acometido)}` : ""}</small></h2>`);
  D.add(`<div class="decisao st-${esc(b.decisao.cor)}"><b>${esc(b.decisao.rotulo)}</b><p>${esc(b.decisao.texto)}</p><p class="nota">${b.contagem.atingido || 0} de ${b.contagem.total || 0} critérios atingidos${b.contagem.criticos ? ` · críticos: ${b.contagem.criticos_ok} de ${b.contagem.criticos}` : ""}</p></div>`);
  D.add(tabela(["Critério", "Resultado", "Meta", "Situação"], b.criterios.map(c =>
    `<tr><td>${esc(c.nome)}${c.critico ? " *" : ""}</td><td><b>${esc(c.texto)}</b>${c.detalhe ? `<br><small>${esc(c.detalhe)}</small>` : ""}</td><td>${esc(c.meta || "—")}</td>${td(esc(B.ROTULO[c.status]), B.COR_ST[c.status])}</tr>`)));
  if (b.criterios.some(c => c.critico)) D.add(`<p class="nota">* critério crítico: precisa estar atingido para apoiar o retorno. Quase = dentro da margem de tolerância.</p>`);
  if ((b.testes_faltando || []).length) D.add(`<h3>Testes do roteiro que não entraram</h3><ul class="lista">${b.testes_faltando.map(t => `<li>${esc(t)}</li>`).join("")}</ul>`);
}

// ------------------------------------------------------------------ raciocínio clínico
export function blocoRaciocinio(D, rac, { max = 3 } = {}) {
  if (!rac.achados.length) return;
  D.add(`<h2>Raciocínio clínico <small>hipóteses para investigar</small></h2>`);
  for (const x of rac.achados.slice(0, max)) {
    const ev = x.evidencias.slice(0, 2).map(e => `<li>${esc(C.descrever(e))}</li>`).join("");
    const hip = (x.hipoteses || []).slice(0, 3).map(h => h.charAt(0).toLowerCase() + h.slice(1));
    const comp = (x.complementares || []).filter(c => !c.feito).map(c => c.texto).slice(0, 3);
    const ex = C.plano([x], "profissional", 1, 4);
    D.add(`<article class="achado"><h3>${esc(x.nome)} ${chip(x.gravidade)}${x.lados?.length ? ` <small>${esc(C.lados_txt(x))}</small>` : ""}</h3><ul class="lista nota">${ev}</ul>
      ${hip.length ? `<p><b>Compatível com:</b> ${esc(hip.join("; "))}.</p>` : ""}
      ${comp.length ? `<p><b>Para confirmar:</b> ${esc(comp.join("; "))}.</p>` : ""}
      ${ex.length ? `<p><b>Progressão:</b> ${esc(ex.map(e => `${e.nome} (${e.fase.toLowerCase()})`).join(" → "))}.</p>` : ""}</article>`);
  }
  D.add(`<p class="nota">Hipóteses geradas a partir dos achados e da base de conteúdo do método; confirme no exame clínico.</p>`);
}

function tabelaExercicios(ex, mostrarAchado = true) {
  return tabela(["Exercício", "Como fazer", "Dose"], ex.map(e => `<tr><td><b>${esc(e.nome)}</b>${mostrarAchado ? `<br><small>${esc(e.achado)} · ${esc(e.fase.toLowerCase())}</small>` : ""}</td><td>${esc(e.como || "")}</td><td>${esc(e.dose || "")}</td></tr>`));
}

// ------------------------------------------------------------------ avaliação livre
const ORIGEM_LIVRE = { camera: "câmera ao vivo", arquivo: "vídeo enviado", foto: "foto" };
const grau = v => (v === null || v === undefined || !Number.isFinite(v) ? "—" : `${f(v, 1)}°`);
export const nomeFamilia = a => `${a.nome} <small>(${esc(a.medida)})</small>`;

// tabela com todos os ângulos: mínimo a máximo e amplitude de cada lado, e a diferença de amplitude entre os lados
export function tabelaLivre(angulos, { tela = false } = {}) {
  const por = new Map();
  for (const a of angulos || []) { if (!por.has(a.id)) por.set(a.id, {}); por.get(a.id)[a.lado] = a; }
  // na tela, o mínimo e o máximo são botões que levam o vídeo ao momento
  const val = (a, qual) => (tela && a[`t_${qual}`] !== null
    ? `<button type="button" class="mini val" data-ir="${a[`i_${qual}`]}" title="Ver no vídeo" aria-label="${qual === "max" ? "Máximo" : "Mínimo"} ${grau(a[qual])}: ver no vídeo">${grau(a[qual])}</button>`
    : grau(a[qual]));
  const cel = (a, rot, span = 1) => {
    if (!a || a.amplitude === null) return `<td data-l="${rot}"${span > 1 ? ` colspan="${span}"` : ""}>—</td>`;
    return `<td data-l="${rot}"${span > 1 ? ` colspan="${span}"` : ""}><span class="faixa-ang">${val(a, "min")} a ${val(a, "max")}</span><br>amplitude <b>${grau(a.amplitude)}</b> <small class="nota">· média ${grau(a.media)}</small>${a.confiavel === false ? `<br><small class="nota">⚠ ${esc(a.motivo)}</small>` : (a.motivo ? `<br><small class="nota">${esc(a.motivo)}</small>` : "")}</td>`;
  };
  const linhas = [];
  for (const [g, nomeG] of GRUPOS) {
    const ids = [...por.keys()].filter(id => FAMILIA[id]?.grupo === g && Object.values(por.get(id)).some(a => a.amplitude !== null && a.amplitude !== undefined));
    if (!ids.length) continue;
    linhas.push(`<tr class="grupo"><th colspan="4">${esc(nomeG)}</th></tr>`);
    for (const id of ids) {
      const x = por.get(id), um = x.D || x.E || x.G;
      const nome = `<b>${esc(um.nome)}</b> (${esc(um.medida)})<br><small class="nota">${esc(um.sinal)}</small>`;
      if (x.G) { linhas.push(`<tr><td data-l="Ângulo">${nome}</td>${cel(x.G, "Corpo", 2)}<td data-l="Diferença">—</td></tr>`); continue; }
      const dif = x.D?.amplitude !== null && x.E?.amplitude !== null && x.D && x.E ? grau(Math.abs(x.D.amplitude - x.E.amplitude)) : "—";
      linhas.push(`<tr><td data-l="Ângulo">${nome}</td>${cel(x.D, "Lado direito")}${cel(x.E, "Lado esquerdo")}<td data-l="Diferença">${dif}</td></tr>`);
    }
  }
  return `<div class="rolar"><table class="stack tabela-livre"><thead><tr><th>Ângulo</th><th>Lado direito</th><th>Lado esquerdo</th><th>Diferença de amplitude</th></tr></thead><tbody>${linhas.join("")}</tbody></table></div>`;
}

// séries de todos os ângulos a partir dos pontos guardados no replay
export function seriesDoReplay(rec) {
  const R = rec.replay, d = rec.resultado;
  if (!R?.xy || !d?.vista) return null;
  const xy = descompactarXY(R.xy);
  const ctx = contextoSerie(xy, R.n, R.fps);
  return { xy, ctx, S: seriesLivre(xy, R.n, R.fps, d.vista, ctx, d.postura || null) };
}

// gráficos dos ângulos escolhidos (um por família, com os dois lados)
export function graficosLivre(D, rec, series, ids, { aoClicar = null, guardar = null } = {}) {
  const d = rec.resultado, R = rec.replay;
  D.add(`<div class="evo-grade">`);
  for (const id of ids) {
    const F = FAMILIA[id], df = F ? def(F, d.vista, d.postura || null) : null;
    if (!df) continue;
    const linhas = series.S.filter(s => s.id === id).map(s => ({ lado: s.lado, serie: s.serie }));
    D.add(`<div class="evo-item"><h3>${esc(df.nome)} <small>(${esc(df.medida)})</small></h3>${F.lados ? `<p class="legenda"><span><span class="pt" style="--c:var(--cor-d)"></span>direito</span><span><span class="pt" style="--c:var(--cor-e)"></span>esquerdo</span></p>` : ""}<p class="sinal-txt">${esc(df.sinal)}</p>`);
    const h = D.grafico(seriesLados(linhas, R.fps, { nome: `${df.nome} (${df.medida})`, aoClicar }), `${df.nome} (${df.medida})`);
    if (guardar) guardar(h);
    D.add(`</div>`);
  }
  D.add(`</div>`);
}

export function blocoLivre(D, rec, imgs = new Map(), { titulo = true, imagens = true } = {}) {
  const d = rec.resultado || {};
  const sub = [POSTURAS[d.postura]?.em, d.vista ? `vista ${d.vista}` : null, ORIGEM_LIVRE[rec.origem], d.duracao ? `${f(d.duracao, 1)} s` : null].filter(Boolean).join(" · ");
  if (titulo) D.add(`<h2 class="teste-tit">${esc(rec.nome || "Avaliação livre")} <small>${esc(sub)}</small></h2>`);
  if ((d.movimentos || []).length) D.add(`<h3>Amplitude de movimento <small>movimento reconhecido no vídeo</small></h3>`, tabelaMovimentos(d));
  if (d.angulos?.length) D.add(`<p class="nota">Medidas 2D de todas as articulações. A amplitude de movimento é comparada com a referência de adultos (AAOS); os outros ângulos não têm critério de normalidade: a interpretação é do profissional. Sinal e significado de cada ângulo na tabela.</p>`);
  if (imagens) {
    const figs = [];
    if (rec.quadros?.extremo && imgs.get(rec.quadros.extremo)) figs.push([imgs.get(rec.quadros.extremo), rec.legendas?.extremo || ""]);
    for (const m of rec.momentos || []) if (imgs.get(m.imagem)) figs.push([imgs.get(m.imagem), m.legenda || ""]);
    if (figs.length) D.add(`<h3>Momentos</h3><div class="quadros">${figs.map(([u, leg]) => `<figure><img src="${u}" alt="${esc(leg || "Momento do movimento")}"><figcaption>${esc(leg)}</figcaption></figure>`).join("")}</div>`);
  }
  const series = d.angulos?.length ? seriesDoReplay(rec) : null;
  const ids = (d.selecionados || []).filter(id => FAMILIA[id] && def(FAMILIA[id], d.vista, d.postura || null)).slice(0, 6);
  if (series && ids.length) { D.add(`<h3>Ao longo do vídeo</h3>`); graficosLivre(D, rec, series, ids); }
  if (d.angulos?.length) D.add(`<h3>Todos os ângulos <small>mínimo a máximo, amplitude e média de cada lado</small></h3>`, tabelaLivre(d.angulos));
  blocoGoniometria(D, rec, imgs, { imagens });
  if ((d.avisos || []).length) D.add(`<h3>Observações</h3><ul class="lista nota">${d.avisos.map(a => `<li>${esc(a)}</li>`).join("")}</ul>`);
}

// ------------------------------------------------------------------ punho e dedos (modelo da mão)
// tabela dos dedos: cada articulação da extensão à flexão (MCF, IFP e IFD; no polegar, MCF e IF) e o movimento
// ativo total (TAM) com a porcentagem da referência. Só o polegar quando a medida é a do polegar
export function tabelaDedos(d) {
  const J = Object.fromEntries((d.juntas || []).map(j => [j.id, j]));
  const soPolegar = MAO.MEDIDA_MAO[d.alvo]?.tipo === "polegar";
  const dedos = (d.dedos || []).filter(x => (soPolegar ? x.id === "polegar" : true));
  if (!dedos.length) return "";
  const cel = (j, rot) => {
    if (!j || j.max === null) return `<td data-l="${rot}">—</td>`;
    return `<td data-l="${rot}"><b>${esc(MAO.faixaJunta(j))}</b>${j.confiavel ? "" : `<br><small class="nota">⚠ estimado</small>`}</td>`;
  };
  const lin = dedos.map(x => {
    const D = MAO.DEDO[x.id], js = MAO.juntasDo(x.id);
    const [a, b, c] = x.id === "polegar" ? [J.polegar_mcf, J.polegar_if, null] : js.map(j => J[j.id]);
    const tam = x.tam === null ? "—" : `<b>${f(x.tam, 0)}°</b> <small class="nota">(${x.pct}% de ${x.ref}°)</small>`;
    return `<tr><td data-l="Dedo"><b>${esc(D.nome)}</b></td>${cel(a, "MCF")}${cel(b, x.id === "polegar" ? "IF" : "IFP")}${x.id === "polegar" ? `<td data-l="IFD">—</td>` : cel(c, "IFD")}<td data-l="TAM">${tam}</td></tr>`;
  });
  return `<div class="rolar"><table class="stack tabela-dedos"><thead><tr><th>Dedo</th><th>MCF</th><th>IFP <small>(IF no polegar)</small></th><th>IFD</th><th>TAM</th></tr></thead><tbody>${lin.join("")}</tbody></table></div>
    <p class="nota">Cada articulação da extensão (−: além do zero) à flexão. TAM: movimento ativo total, a soma das flexões menos o que faltou para esticar. Referências: ${esc(MAO.refTexto(soPolegar ? "polegar_flexao" : "mao_fechar"))}.</p>`;
}
// gráficos da mão ao longo do vídeo: o punho (flexão e desvio) ou as articulações de cada dedo
const COR_JUNTA = ["var(--cor-d)", "var(--cor-e)", "var(--ink)"];
export function graficosMao(D, rec, S, { dedos = null, aoClicar = null, guardar = null, altura = 170 } = {}) {
  const d = rec.resultado, fps = rec.replay.fps, M = MAO.MEDIDA_MAO[d.alvo];
  const add = (linhas, nome) => { const h = D.grafico(seriesLados(linhas, fps, { altura, aoClicar, nome }), nome); guardar?.(h); };
  if (M?.tipo === "punho") {
    const P = MAO.PUNHO;
    for (const eixo of M.eixo === "flex" ? ["flex", "dev"] : ["dev", "flex"]) {
      const F = P[eixo];
      D.add(`<h4>${esc(cap(F.pos))} (+) e ${esc(F.neg)} (−) do punho</h4>`);
      add([{ lado: d.lado, serie: Array.from(S.punho[eixo]) }], `${cap(F.pos)} e ${F.neg} do punho`);
    }
    return;
  }
  const lista = dedos || (M?.tipo === "polegar" ? ["polegar"] : ["indicador", "medio", "anelar", "minimo"]);
  for (const id of lista) {
    const js = MAO.juntasDo(id);
    D.add(`<h4>${esc(MAO.DEDO[id].nome)}</h4>`);
    add(js.map((j, k) => ({ lado: "G", serie: Array.from(S.J[j.id]), cor: COR_JUNTA[k], nome: j.sigla })), `Articulações do ${MAO.DEDO[id].nome.toLowerCase()}`);
  }
}
// uma avaliação da mão no laudo: o movimento do punho ou a tabela dos dedos, as imagens, os gráficos e as observações
export function blocoMao(D, rec, imgs = new Map(), { titulo = true, imagens = true, graficos = true } = {}) {
  const d = rec.resultado || {};
  const sub = [`mão ${MAO.NOME_MAO[d.lado] || ""}`.trim(), ORIGEM_LIVRE[rec.origem], d.duracao ? `${f(d.duracao, 1)} s` : null].filter(Boolean).join(" · ");
  if (titulo) D.add(`<h2 class="teste-tit">${esc(rec.nome || "Punho e dedos")} <small>${esc(sub)}</small></h2>`);
  const M = MAO.MEDIDA_MAO[d.alvo];
  if ((d.movimentos || []).length) D.add(`<h3>Amplitude de movimento do punho</h3>`, tabelaMovimentos(d));
  else if (M?.tipo === "punho") D.add(`<p class="nota">O punho se moveu menos de 10° no sentido escolhido.</p>`);
  if (M?.tipo !== "punho") D.add(`<h3>${M?.tipo === "polegar" ? "Polegar" : "Dedos"} <small>da extensão à flexão de cada articulação</small></h3>`, tabelaDedos(d));
  if (imagens) {
    const figs = [];
    if (rec.quadros?.extremo && imgs.get(rec.quadros.extremo)) figs.push([imgs.get(rec.quadros.extremo), rec.legendas?.extremo || ""]);
    for (const m of rec.momentos || []) if (imgs.get(m.imagem)) figs.push([imgs.get(m.imagem), m.legenda || ""]);
    if (figs.length) D.add(`<h3>Momentos</h3><div class="quadros">${figs.map(([u, leg]) => `<figure><img src="${u}" alt="${esc(leg || "Momento do movimento")}"><figcaption>${esc(leg)}</figcaption></figure>`).join("")}</div>`);
  }
  if (graficos && rec.replay?.xy && rec.replay?.wl) {
    try {
      const { S } = MAO.medirDoReplay(rec.replay, d);
      D.add(`<h3>Ao longo do vídeo</h3>`);
      graficosMao(D, rec, S, { altura: 150 });
    } catch (e) { console.warn("gráficos da mão", e); }
  }
  blocoGoniometria(D, rec, imgs, { imagens });
  if ((d.avisos || []).length) D.add(`<h3>Observações</h3><ul class="lista nota">${d.avisos.map(a => `<li>${esc(a)}</li>`).join("")}</ul>`);
}

// amplitude de um movimento: "128° de flexão"
const ampTexto = m => { const a = amplitudeMov(m); return a.graus === null ? "—" : `${f(a.graus, 0)}°${a.de ? ` ${a.de}` : ""}`; };
const LADO_TXT = { D: "direito", E: "esquerdo" };
// movimentos reconhecidos numa avaliação livre: amplitude (posição final), referência, outro lado e repetições
export function tabelaMovimentos(d) {
  const ms = d.movimentos || [];
  if (!ms.length) return "";
  const linhas = ms.map(m => {
    const cr = comparaReferencia(m), o = m.outro;
    let outro = "—";
    if (o && o.moveu) {
      const dif = Number.isFinite(m.adm) && Number.isFinite(o.adm) ? ` · diferença ${f(Math.abs(m.adm - o.adm), 0)}°` : "";
      outro = `${LADO_TXT[o.lado]}: ${ampTexto({ ...m, pico: o.pico, adm: o.adm })}${o.confiavel ? "" : " (estimado)"}${dif}`;
    } else if (o) outro = `${LADO_TXT[o.lado]}: não se moveu`;
    else if (m.oposto?.moveu) {   // pescoço e tronco: o outro sentido (a diferença só entre a direita e a esquerda)
      const op = m.oposto, lat = /direita|esquerda/.test(op.suf || "");
      const dif = lat && Number.isFinite(m.adm) && Number.isFinite(op.adm) ? ` · diferença ${f(Math.abs(m.adm - op.adm), 0)}°` : "";
      outro = `${op.suf || op.mov}: ${ampTexto({ ...m, dir: op.dir, mov: op.mov, pico: op.pico, adm: op.adm })}${dif}`;
    }
    const avisos = [!m.confiavel && m.motivo ? m.motivo : null, m.plano !== null && m.plano < 0.6 ? "saiu do plano da câmera" : null].filter(Boolean);
    return `<tr><td data-l="Movimento"><b>${esc(fraseMovimento(m))}</b>${avisos.length ? `<br><small class="nota">⚠ ${esc(avisos.join("; "))}</small>` : ""}</td><td data-l="Amplitude"><b>${esc(ampTexto(m))}</b>${m.reps > 1 ? `<br><small class="nota">${m.reps} repetições</small>` : ""}</td><td data-l="Referência">${m.ref === null ? "—" : `${m.ref}°`}${cr.texto ? `<br><small class="nota">${esc(cr.texto)}</small>` : ""}</td><td data-l="Outro lado ou sentido">${esc(outro)}</td></tr>`;
  });
  return `<div class="rolar"><table class="stack"><thead><tr><th>Movimento</th><th>Amplitude</th><th>Referência</th><th>Outro lado ou sentido</th></tr></thead><tbody>${linhas.join("")}</tbody></table></div>`;
}
// amplitude de movimento de várias avaliações livres juntas: cada movimento (articulação e sentido) com o melhor
// valor de cada lado (o confiável ganha; entre iguais, a maior amplitude)
export function goniometriaSessao(livres) {
  const por = new Map();
  for (const r of livres) {
    for (const m0 of r.resultado?.movimentos || []) {
      const itens = [m0];
      if (m0.lado === "G" && m0.oposto?.moveu) {
        const o = m0.oposto;
        itens.push({ ...m0, dir: o.dir, mov: o.mov, suf: o.suf, pico: o.pico, adm: o.adm, ref: o.ref !== undefined ? o.ref : m0.ref, outro: null, oposto: null });
      }
      for (const m of itens) {
        const lat = m.lado === "G" && /direita|esquerda/.test(m.suf || "");
        const chave = [m.id, m.mov, lat ? "lat" : m.suf || "", m.modo].join("|");
        if (!por.has(chave)) por.set(chave, { chave, id: m.id, nome: m.nome, mov: m.mov, suf: lat ? "" : m.suf || "", modo: m.modo, pos: m.pos, neg: m.neg, dir: m.dir, ref: m.ref, lat, D: null, E: null, G: null, posturas: new Set() });
        const lin = por.get(chave);
        const cands = [{ lado: lat ? (/direita/.test(m.suf) ? "D" : "E") : m.lado, dir: m.dir, adm: m.adm, pico: m.pico, confiavel: m.confiavel !== false, data: r.data }];
        if (m.outro?.moveu) cands.push({ lado: m.outro.lado, dir: m.dir, adm: m.outro.adm, pico: m.outro.pico, confiavel: m.outro.confiavel !== false, data: r.data });
        for (const c of cands) {
          if (!Number.isFinite(c.adm)) continue;
          const a = lin[c.lado];
          if (!a || (c.confiavel && !a.confiavel) || (c.confiavel === a.confiavel && c.adm > a.adm)) lin[c.lado] = c;
        }
        if (m.postura) lin.posturas.add(m.postura);
      }
    }
  }
  return [...por.values()].filter(l => l.D || l.E || l.G);
}
const nomeMov = l => cap(fraseMovimento({ ...l, lado: "G" }));
// o valor de um lado na tabela da sessão: "128° de flexão"; na inclinação (direita e esquerda na mesma linha), só os graus
const grausSessao = (l, c) => (l.lat ? `${f(c.adm, 0)}°` : ampTexto({ ...l, dir: c.dir ?? l.dir, pico: c.pico, adm: c.adm }));
export function tabelaGoniometria(linhas) {
  if (!linhas.length) return "";
  const cel = (l, c, rot, span = 1) => {
    if (!c) return `<td data-l="${rot}"${span > 1 ? ` colspan="${span}"` : ""}>—</td>`;
    const cr = comparaReferencia({ ...l, dir: c.dir ?? l.dir, pico: c.pico, adm: c.adm });
    return `<td data-l="${rot}"${span > 1 ? ` colspan="${span}"` : ""}><b>${esc(grausSessao(l, c))}</b>${cr.pct !== null ? ` <small class="nota">(${cr.pct}%)</small>` : (cr.texto && l.ref === 0 ? `<br><small class="nota">${esc(cr.texto)}</small>` : "")}${c.confiavel ? "" : `<br><small class="nota">⚠ estimado</small>`}</td>`;
  };
  const lin = linhas.map(l => {
    const pos = [...l.posturas].map(k => POSTURAS[k]?.em).filter(Boolean).join(", ");
    const nome = `<b>${esc(nomeMov(l))}</b>${pos ? `<br><small class="nota">${esc(pos)}</small>` : ""}`;
    const ref = l.ref === null || l.ref === undefined ? "—" : (l.ref === 0 ? "0° (extensão completa)" : `${l.ref}°`);
    if (l.G) return `<tr><td data-l="Movimento">${nome}</td>${cel(l, l.G, "Corpo", 2)}<td data-l="Diferença">—</td><td data-l="Referência">${esc(ref)}</td></tr>`;
    const dif = l.D && l.E ? `${f(Math.abs(l.D.adm - l.E.adm), 0)}°` : "—";
    return `<tr><td data-l="Movimento">${nome}</td>${cel(l, l.D, "Direito")}${cel(l, l.E, "Esquerdo")}<td data-l="Diferença">${dif}</td><td data-l="Referência">${esc(ref)}</td></tr>`;
  });
  return `<div class="rolar"><table class="stack"><thead><tr><th>Movimento</th><th>Direito</th><th>Esquerdo</th><th>Diferença</th><th>Referência</th></tr></thead><tbody>${lin.join("")}</tbody></table></div>`;
}
// evolução da amplitude de movimento entre sessões: um gráfico por movimento, com o direito e o esquerdo
export function evolucaoADM(recs) {
  const livres = recs.filter(r => (r.tipo === "livre" || r.tipo === "mao") && ((r.resultado?.movimentos || []).length || (r.tipo === "mao" && tamSessao([r]).length)));
  const datas = [...new Set(livres.map(r => r.data))].sort();
  if (datas.length < 2) return null;
  const por = new Map();
  datas.forEach((dt, si) => {
    const doDia = livres.filter(r => r.data === dt);
    for (const l of goniometriaSessao(doDia)) {
      if (!por.has(l.chave)) por.set(l.chave, { nome: nomeMov(l), unid: "°", limite: l.ref === null || l.ref === undefined ? null : [l.ref, l.ref === 0 ? "extensão completa" : `referência ${l.ref}°`], series: {}, n: 0 });
      const g = por.get(l.chave);
      for (const k of ["D", "E", "G"]) if (l[k]) (g.series[k] ||= []).push([si, Math.round(l[k].adm * 10) / 10]);
    }
    for (const l of tamSessao(doDia.filter(r => r.tipo === "mao"))) {   // dedos: o TAM de cada dedo, mão direita e esquerda
      const chave = `tam|${l.id}`;
      if (!por.has(chave)) por.set(chave, { nome: `TAM do ${l.nome.toLowerCase()}`, unid: "°", limite: [l.ref, `referência ${l.ref}°`], series: {}, n: 0 });
      const g = por.get(chave);
      for (const k of ["D", "E"]) if (l[k]) (g.series[k] ||= []).push([si, Math.round(l[k].tam * 10) / 10]);
    }
  });
  const grafs = [...por.values()].filter(g => Object.values(g.series).some(s => s.length >= 2));
  return grafs.length ? { datas: datas.map(dataBR), grafs } : null;
}

// medidas do goniômetro (em foto ou num quadro do vídeo) guardadas na avaliação
export function blocoGoniometria(D, rec, imgs = new Map(), { imagens = true } = {}) {
  const gs = rec.goniometria || [];
  if (!gs.length) return;
  D.add(`<h3>Goniômetro <small>medidas tocando os pontos na imagem</small></h3>`);
  const figs = imagens ? gs.filter(g => imgs.get(g.imagem)) : [];
  if (figs.length) D.add(`<div class="quadros">${figs.map(g => `<figure><img src="${imgs.get(g.imagem)}" alt="${esc(g.legenda || "Medida no goniômetro")}"><figcaption>${esc(g.legenda || "")}</figcaption></figure>`).join("")}</div>`);
  const lin = gs.flatMap(g => (g.medidas || []).map(m => `<tr><td>${esc(m.nome || "Ângulo")}</td><td><b>${grau(m.angulo)}</b></td><td>${m.modo === "3p" ? grau(180 - m.angulo) : "—"}</td><td>${esc(m.modo === "3p" ? "três pontos" : (m.modo === "vert" ? "com a vertical" : "com a horizontal"))}${g.t !== null && g.t !== undefined ? ` · ${f(g.t, 2)} s do vídeo` : ""}</td></tr>`));
  if (lin.length) D.add(tabela(["Medida", "Ângulo", "Complemento (180° − ângulo)", "Como"], lin));
}

// imagens lado a lado guardadas na tela de comparar
export function blocoComparacoes(D, rec, imgs = new Map(), { imagens = true } = {}) {
  const cs = (rec.comparacoes || []).filter(c => imgs.get(c.imagem));
  if (!imagens || !cs.length) return;
  D.add(`<h3>Comparação lado a lado</h3><div class="quadros largos">${cs.map(c => `<figure><img src="${imgs.get(c.imagem)}" alt="${esc(c.legenda || "Comparação lado a lado")}"><figcaption>${esc(c.legenda || "")}</figcaption></figure>`).join("")}</div>`);
}

// ------------------------------------------------------------------ mão na sessão
// TAM de cada dedo nas avaliações da mão de uma sessão (os dedos da avaliação "fechar e abrir a mão" e o polegar da
// avaliação do polegar): o melhor valor de cada mão (o confiável ganha; entre iguais, o maior)
export function tamSessao(maos) {
  const por = new Map();
  for (const r of maos) {
    const d = r.resultado || {}, tipo = MAO.MEDIDA_MAO[d.alvo]?.tipo;
    if (tipo !== "dedos" && tipo !== "polegar") continue;
    for (const x of d.dedos || []) {
      if (x.tam === null || x.tam === undefined || (tipo === "polegar") !== (x.id === "polegar")) continue;
      if (d.lado !== "D" && d.lado !== "E") continue;
      if (!por.has(x.id)) por.set(x.id, { id: x.id, nome: MAO.DEDO[x.id].nome, ref: x.ref, D: null, E: null });
      const lin = por.get(x.id), a = lin[d.lado], c = { tam: x.tam, pct: x.pct, confiavel: !!x.confiavel };
      if (!a || (c.confiavel && !a.confiavel) || (c.confiavel === a.confiavel && c.tam > a.tam)) lin[d.lado] = c;
    }
  }
  return MAO.DEDOS.map(D => por.get(D.id)).filter(Boolean);
}
export function tabelaTAM(linhas) {
  if (!linhas.length) return "";
  const cel = (c, rot) => (c ? `<td data-l="${rot}"><b>${f(c.tam, 0)}°</b> <small class="nota">(${c.pct}%)</small>${c.confiavel ? "" : `<br><small class="nota">⚠ estimado</small>`}</td>` : `<td data-l="${rot}">—</td>`);
  return `<div class="rolar"><table class="stack"><thead><tr><th>Dedo</th><th>Mão direita</th><th>Mão esquerda</th><th>Diferença</th><th>Referência</th></tr></thead><tbody>${linhas.map(l => `<tr><td data-l="Dedo"><b>${esc(l.nome)}</b></td>${cel(l.D, "Mão direita")}${cel(l.E, "Mão esquerda")}<td data-l="Diferença">${l.D && l.E ? `${f(Math.abs(l.D.tam - l.E.tam), 0)}°` : "—"}</td><td data-l="Referência">${l.ref}°</td></tr>`).join("")}</tbody></table></div>`;
}
// o que foi feito numa avaliação da mão, em poucas palavras
function descMao(r) {
  const d = r.resultado || {}, mv = (d.movimentos || [])[0];
  const base = d.movimento || MAO.fraseMao(d.alvo, d.lado).toLowerCase();
  if (mv) return `${base} (${f(mv.adm, 0)}°)`;
  const ds = (d.dedos || []).filter(x => x.tam !== null && (MAO.MEDIDA_MAO[d.alvo]?.tipo === "polegar" ? x.id === "polegar" : x.id !== "polegar"));
  if (ds.length === 1) return `${base} (TAM ${f(ds[0].tam, 0)}°)`;
  if (ds.length) return `${base} (TAM médio ${f(ds.reduce((s, x) => s + x.tam, 0) / ds.length, 0)}°)`;
  return base;
}

// o que foi feito numa avaliação livre, em poucas palavras
function descLivre(r) {
  const d = r.resultado || {}, mv = (d.movimentos || [])[0];
  if (d.movimento) return d.movimento;
  if (mv) { const a = amplitudeMov(mv); return `${fraseMovimento(mv, { posicao: true }).toLowerCase()}${a.graus !== null ? ` (${f(a.graus, 0)}°)` : ""}`; }
  return r.origem === "foto" ? "medidas em foto" : "movimento filmado";
}

// ------------------------------------------------------------------ laudo da sessão
// avaliações por condição da sessão, já integradas com as outras avaliações do paciente
const integradas = (conds, todos, paciente) => conds.map(r => { try { return integrar({ rec: r, recs: todos, paciente }); } catch (e) { console.warn(e); return null; } }).filter(Boolean);
export function laudo(D, { paciente, recs, aj, data, imgs, todos = null }) {
  const livres = recs.filter(r => r.tipo === "livre"), maos = recs.filter(r => r.tipo === "mao");
  const Is = integradas(recs.filter(r => r.tipo === "condicao"), todos || recs, paciente);
  const quests = recs.filter(r => r.tipo === "questionario");
  const usadosQ = new Set(Is.flatMap(I => I.questionarios.map(q => q.rec?.id).filter(Boolean)));
  recs = [...recs.filter(ehProtocolo), ...livres, ...maos];
  const resultados = recs.filter(ehProtocolo).map(prep);
  const semBat = resultados.filter(d => d._tipo !== "bateria");
  const rac = C.raciocinio(semBat);
  cabecalho(D, "Laudo de avaliação de movimento", linhaPaciente(paciente, data, aj), aj.metodo || "Avaliação de movimento");
  const bats = recs.filter(r => r.tipo === "bateria");
  D.add(`<section class="doc-sec sintese"><h2>Síntese</h2>`);
  const protocolos = recs.filter(ehProtocolo);
  if (protocolos.length) D.add(`<p>Testes: ${esc(C.juntar(rac.testes.length ? rac.testes : protocolos.map(r => r.nome)))}.</p>`);
  if (livres.length) D.add(`<p>Avaliação livre: ${esc(C.juntar(livres.map(descLivre)))}.</p>`);
  if (maos.length) D.add(`<p>Punho e dedos: ${esc(C.juntar(maos.map(descMao)))}.</p>`);
  for (const I of Is) { const S = sintese(I); D.add(`<p class="decisao-mini st-${esc(S.st)}"><b>${esc(I.cond.nome)}:</b> ${esc(S.titulo)}</p>`); }
  if (quests.length) D.add(`<p>Questionários: ${esc(C.juntar(quests.map(r => `${r.resultado?.sigla || r.nome} ${r.resultado?.texto || "—"}`)))}.</p>`);
  if (paciente.queixa) D.add(`<p>Queixa / objetivo: ${esc(paciente.queixa)}</p>`);
  if (!protocolos.length) { /* só avaliação livre: sem critérios, sem achados */ }
  else if (rac.achados.length) {
    D.add(`<h3>Principais achados</h3><ol class="achados-sint">${rac.achados.slice(0, 3).map(x => `<li><b>${esc(x.simples || x.nome)}</b> ${chip(x.gravidade)}<br><small>${esc(x.nome)}${x.lados?.length ? ` · ${esc(C.lados_txt(x))}` : ""} · ${esc(C.juntar(x.testes))}</small></li>`).join("")}</ol>`);
  } else D.add(`<p>Nenhum ponto de atenção nos critérios avaliados.</p>`);
  if (rac.positivos.length) D.add(`<h3>Pontos fortes</h3><ul class="lista">${rac.positivos.slice(0, 3).map(p => `<li>${esc(p.positivo)}</li>`).join("")}</ul>`);
  for (const b of bats) D.add(`<p class="decisao-mini st-${esc(b.resultado.decisao.cor)}"><b>${esc(b.resultado.nome)}:</b> ${esc(b.resultado.decisao.rotulo)}</p>`);
  D.add(`</section>`);
  for (const I of Is) { D.add(`<section class="doc-sec">`); blocoCondicao(D, I, { refs: false }); D.add(`</section>`); }
  const soltos = quests.filter(r => !usadosQ.has(r.id));
  if (soltos.length) { D.add(`<section class="doc-sec">`); blocoQuestionarios(D, soltos); D.add(`</section>`); }
  const gonio = goniometriaSessao([...livres, ...maos]);
  if (gonio.length) {
    D.add(`<section class="doc-sec"><h2>Amplitude de movimento <small>goniometria por vídeo</small></h2>`, tabelaGoniometria(gonio));
    D.add(`<p class="nota">Amplitude ativa medida no vídeo, no pico do movimento. Entre parênteses, a porcentagem da referência de adultos (AAOS). Com mais de uma avaliação do mesmo movimento, vale o maior valor medido com a articulação de frente para a câmera.</p></section>`);
  }
  const tam = tamSessao(maos);
  if (tam.length) {
    D.add(`<section class="doc-sec"><h2>Movimento ativo total dos dedos <small>TAM</small></h2>`, tabelaTAM(tam));
    D.add(`<p class="nota">TAM: soma das flexões da MCF, da IFP e da IFD (no polegar, MCF e IF) menos o que faltou para esticar cada uma. Entre parênteses, a porcentagem da referência (dedos 260°, ASSH; polegar 130°, a soma das referências da AAOS). Com mais de uma avaliação, vale o melhor valor de cada mão.</p></section>`);
  }
  for (const r of recs) {
    D.add(`<section class="doc-sec">`);
    if (r.tipo === "video") { blocoVideo(D, r, imgs); blocoGoniometria(D, r, imgs); }
    else if (r.tipo === "calculo") blocoCalculo(D, r);
    else if (r.tipo === "bateria") blocoBateria(D, r.resultado);
    else if (r.tipo === "livre") blocoLivre(D, r, imgs);
    else if (r.tipo === "mao") blocoMao(D, r, imgs);
    blocoComparacoes(D, r, imgs);
    D.add(`</section>`);
  }
  if (rac.achados.length) {
    D.add(`<section class="doc-sec">`);
    blocoRaciocinio(D, rac);
    const ex = C.plano(rac.achados, "profissional", 3, 3);
    if (ex.length) D.add(`<h3>Plano inicial sugerido</h3>`, tabelaExercicios(ex));
    D.add(`</section>`);
  }
  if (rac.sem_mapa.length) D.add(`<p class="nota">Achados sem correspondência na base do método: ${esc(rac.sem_mapa.join("; "))}.</p>`);
  D.add(`<section class="doc-sec"><h2>Observações</h2><ul class="lista nota">`);
  if (recs.some(r => r.tipo === "video" || (r.tipo === "livre" && r.resultado?.angulos?.length))) D.add(`<li>${esc(DISCLAIMER_2D)}</li>`);
  if (maos.length) D.add(`<li>${esc(DISCLAIMER_MAO)}</li>`);
  if (Is.length) D.add(`<li>${esc(NOTA_CONDICAO)}</li>`);
  D.add(`<li>Documento de apoio à decisão clínica, gerado automaticamente a partir dos testes e revisado pelo profissional responsável.</li></ul>`);
  assinatura(D, aj);
  const refs = [...new Set([...recs.flatMap(r => [...(r.resultado.referencias || []), ...(r.resultado.ciclo?.referencias || [])]), ...Is.flatMap(I => I.referencias), ...quests.flatMap(r => r.resultado?.referencias || [])])];
  if (refs.length) D.add(`<h2>Referências</h2><ol class="refs">${refs.map(r => `<li>${esc(r)}</li>`).join("")}</ol>`);
  D.add(`</section>`);
}

// ------------------------------------------------------------------ devolutiva
const TITULO = { paciente: "Sua avaliação de movimento", atleta: "Sua avaliação de movimento", treinador: "Avaliação de movimento · resumo para o treinador" };
// devolutiva: o ciclo da marcha ou da corrida em linguagem simples (ritmo, tempo no chão, centro do corpo), com a imagem
// dos marcadores. Para o treinador, a imagem só sai com o rosto desfocado ou com o consentimento de uso de imagem.
const PALAVRA_SIM = { ok: "pequena", atencao: "moderada", alterado: "grande" };
function devolutivaCiclo(D, recs, imgs, { treinador = false, consentiu = false } = {}) {
  for (const r of recs.filter(r => r.tipo === "video" && r.resultado?.ciclo?.vista === "sagital")) {
    const C = r.resultado.ciclo, corrida = C.modo === "corrida", F = C.fases || {}, res = r.resultado.resumo || {};
    const lados = ["D", "E"].filter(l => F[l]), uCM = C.unid === "cm" ? "cm" : "% do comprimento da perna";
    const media = k => { const v = lados.map(l => num(F[l][k])).filter(x => x !== null); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
    const sim = Object.fromEntries((C.simetria || []).map(x => [x.id, x]));
    const it = [];
    if (num(res.cadencia) !== null) it.push(treinador ? `Cadência: <b>${f(res.cadencia, 0)} passos/min</b>.` : `Ritmo: <b>${f(res.cadencia, 0)} passos por minuto</b>.`);
    if (corrida) {
      const tc = media("contato_ms"), tv = media("voo_ms");
      if (tc !== null) it.push(treinador ? `Tempo de contato: <b>${f(tc, 0)} ms</b>${tv !== null ? ` · tempo de voo: <b>${f(tv, 0)} ms</b>` : ""}.`
        : `Cada pé fica no chão <b>${f(tc, 0)} milésimos de segundo</b> a cada passo${tv !== null ? `, e o corpo fica no ar ${f(tv, 0)} milésimos entre um passo e o outro` : ""}.`);
      const s1 = sim.contato_ms;
      if (s1 && PALAVRA_SIM[s1.status]) it.push(`Diferença entre os lados no tempo de contato: ${PALAVRA_SIM[s1.status]} (${f(s1.dif, 0)} ms).`);
      const cc = media("calc_cm");
      if (cc !== null) it.push(treinador ? `Calcanhar à frente do centro de massa no contato: <b>${f(cc, 0)} ${uCM}</b> (quanto mais à frente, maior a freada a cada passo).`
        : `Quando o pé toca o chão, o calcanhar fica <b>${f(Math.abs(cc), 0)} ${uCM}</b> ${cc >= 0 ? "à frente" : "atrás"} do centro do corpo. Quanto mais à frente, mais o passo freia.`);
    } else {
      const ap = media("apoio_pct");
      if (ap !== null) it.push(treinador ? `Apoio: <b>${f(ap, 0)}%</b> do ciclo (o comum é perto de 60%).` : `Cada pé fica no chão <b>${f(ap, 0)}%</b> do tempo de cada passada e no ar o resto do tempo (o comum é perto de 60% no chão).`);
      const s1 = sim.apoio_pct;
      if (s1 && PALAVRA_SIM[s1.status]) it.push(`Diferença entre os lados no tempo de apoio: ${PALAVRA_SIM[s1.status]}.`);
    }
    const osc = media("cm_osc");
    if (osc !== null) it.push(treinador ? `Oscilação vertical do centro de massa: <b>${f(osc, 1)} ${uCM}</b> por passada.` : `O centro do seu corpo sobe e desce <b>${f(osc, 1)} ${uCM}</b> a cada passada.`);
    if (!it.length) continue;
    D.add(`<h2>${treinador ? `Ciclo da ${C.modo}` : (corrida ? "Como você corre" : "Como você caminha")}</h2><ul class="lista">${it.map(t => `<li>${t}</li>`).join("")}</ul>`);
    const k = r.quadros?.ciclo_marcadores ? "ciclo_marcadores" : null;
    if (k && imgs.get(r.quadros[k]) && (!treinador || r.quadrosDesfocados || consentiu))
      D.add(`<figure class="fig-dev grande"><img src="${imgs.get(r.quadros[k])}" alt="Pontos marcados no corpo durante a ${esc(C.modo)}"><figcaption>${treinador ? esc(r.legendas?.[k] || "") : "Os pontos brancos são as articulações que o programa marcou no vídeo; o círculo dividido em quatro é o centro do corpo (centro de massa)."}</figcaption></figure>`);
    D.add(`<p class="nota">${treinador ? "Medido por vídeo; a interpretação e as metas são do fisioterapeuta." : "Medido pelo vídeo. O seu fisioterapeuta explica o que esses números significam para você."}</p>`);
  }
}
export function devolutiva(D, { paciente, recs, aj, data, imgs, publico = "paciente" }) {
  const bat = recs.filter(r => r.tipo === "bateria").pop()?.resultado || null;
  const livres = recs.filter(r => r.tipo === "livre" || r.tipo === "mao");
  const quests = recs.filter(r => r.tipo === "questionario");
  recs = recs.filter(ehProtocolo);
  const resultados = recs.filter(r => r.tipo !== "bateria").map(prep);
  const rac = C.raciocinio(resultados), lista = rac.achados, pos = rac.positivos;
  const treinador = publico === "treinador";
  cabecalho(D, TITULO[publico], `${esc(paciente.nome)} · ${dataBR(data)}`, aj.metodo || "Devolutiva");
  const fis = [], vistos = new Set();
  for (const d of resultados) { const [cod, fi] = C.ficha(d.teste); if (fi && !vistos.has(cod)) { vistos.add(cod); fis.push(fi); } }
  const n = fis.length;
  if (!n && !livres.length) D.add(`<p class="lead">${treinador ? `Resumo da avaliação de ${esc(paciente.nome || "atleta")}. Carga, progressões e retorno são combinados com o fisioterapeuta.` : "Aqui está o resumo da sua avaliação: as medidas e os questionários que você respondeu."}</p>`);
  else if (!n) {   // só avaliação livre e da mão: os ângulos medidos, sem critérios de teste
    if (publico === "paciente") D.add(`<p class="lead">Nesta avaliação filmamos os seus movimentos. Um programa de computador marcou os pontos ${livres.every(r => r.tipo === "mao") ? "da sua mão" : "do seu corpo"} em cada imagem do vídeo e mediu os ângulos das articulações. Aqui está o que medimos.</p>`);
    else if (publico === "atleta") D.add(`<p class="lead">Filmamos os seus movimentos e medimos os ângulos das articulações. Veja o que medimos.</p>`);
    else D.add(`<p class="lead">Resumo das amplitudes de movimento de ${esc(paciente.nome || "atleta")}. Metas e progressões são combinadas com o fisioterapeuta.</p>`);
  } else if (publico === "paciente") D.add(`<p class="lead">Nesta avaliação filmamos e medimos você em ${n} teste${n !== 1 ? "s" : ""}. Um programa de computador marcou os pontos do seu corpo em cada imagem do vídeo e mediu ângulos, tempos e diferenças entre os lados. Aqui está o que vimos, por que isso importa e o que vamos fazer.</p>`);
  else if (publico === "atleta") D.add(`<p class="lead">Filmamos e medimos você em ${n} teste${n !== 1 ? "s" : ""}. Veja o que está bom, o que vamos melhorar e como isso entra no seu treino.</p>`);
  else D.add(`<p class="lead">Resumo da avaliação de movimento de ${esc(paciente.nome || "atleta")} para orientar o treino. Carga, progressões e retorno são combinados com o fisioterapeuta.</p>`);
  if (fis.length) D.add(`<h2>O que cada teste mostra</h2><ul class="lista">${fis.map(fi => `<li><b>${esc(fi.nome)}</b>: ${esc(fi[treinador ? "treinador" : "paciente"] || "")}</li>`).join("")}</ul>`);
  if (resultados.length) D.add(`<h2>${treinador ? "Pontos fortes" : "O que está bom"}</h2>`);
  if (!resultados.length) { /* sem testes com critérios: só as amplitudes e as imagens abaixo */ }
  else if (pos.length) D.add(`<ul class="lista">${pos.slice(0, 4).map(p => `<li>${esc(p.positivo)}</li>`).join("")}</ul>`);
  else if (!lista.length) D.add(`<p>Os critérios avaliados ficaram dentro do esperado.</p>`);
  else D.add(`<p>${treinador ? "Sem outros pontos fortes destacados nos critérios avaliados." : "Você completou os testes e agora sabemos exatamente onde trabalhar."}</p>`);
  if (resultados.length) D.add(`<h2>${treinador ? "Prioridades" : "O que vamos melhorar"}</h2>`);
  if (resultados.length && !lista.length) D.add(`<p>Nenhum ponto de atenção nos critérios avaliados. Vamos manter o que está funcionando.</p>`);
  const usadas = new Set();
  const consentiu = !!paciente.consentimento?.imagens;
  lista.slice(0, 3).forEach((x, k) => {
    const tit = `${k + 1}. ${x.simples || x.nome}${x.lados?.length ? ` · ${C.lados_txt(x)}` : ""}`;
    let corpo = treinador
      ? `<p><b>O que vimos:</b> ${esc(x.nome)}: ${esc(C.onde(x.evidencias))}.</p><p><b>No treino:</b> ${esc(x.treinador || "")}</p>`
      : `<p><b>O que vimos:</b> ${esc(x.paciente || "")}</p><p><b>Onde:</b> ${esc(C.onde(x.evidencias))}.</p><p><b>Por que importa:</b> ${esc(x.por_que || "")}</p>`;
    if (k < 2) {
      const ev = x.evidencias.find(e => e.imagem && imgs.get(e.imagem) && !usadas.has(e.imagem));
      const rec = ev ? recs.find(r => r.id === ev.arquivo) : null;
      if (ev && (!treinador || rec?.quadrosDesfocados || consentiu)) {
        usadas.add(ev.imagem);
        corpo += `<figure class="fig-dev"><img src="${imgs.get(ev.imagem)}" alt="${esc(x.legenda || x.nome)}"><figcaption>${esc(x.legenda || "")}</figcaption></figure>`;
      }
    }
    D.add(`<article class="cartao"><h3>${esc(tit)}</h3>${corpo}</article>`);
  });
  if (lista.length > 3) D.add(`<p>Também vamos acompanhar: ${esc(C.juntar(lista.slice(3, 6).map(x => x.simples || x.nome)))}.</p>`);
  const ex = C.plano(lista, publico, treinador ? 3 : 2, publico === "atleta" ? 3 : 2);
  if (ex.length) {
    D.add(`<h2>${{ paciente: "Exercícios para começar", atleta: "Exercícios para o seu treino", treinador: "Exercícios para incluir no treino" }[publico]}</h2>`, tabelaExercicios(ex));
    D.add(`<p class="nota">${treinador ? "Dose inicial sugerida; ajuste com o fisioterapeuta conforme a fase." : "O seu fisioterapeuta ajusta os exercícios e a dose para você. Se sentir dor forte, pare e avise."}</p>`);
  }
  const metas = lista.slice(0, 2).map(x => x.meta).filter(Boolean);
  if (metas.length) D.add(`<h2>${treinador ? "Metas para a próxima avaliação" : "Nossa meta"}</h2><ul class="lista">${metas.map(m => `<li>${esc(m)}</li>`).join("")}</ul>`);
  if (bat) {
    const c = bat.contagem;
    D.add(`<h2>${bat.tipo !== "triagem" ? "Critérios de retorno" : "Triagem"}</h2><p class="decisao-mini st-${esc(bat.decisao.cor)}"><b>${esc(bat.decisao.rotulo)}.</b> ${c.atingido || 0} de ${c.total || 0} critérios atingidos.</p>`);
    blocoBateria(D, bat, { titulo: false });
  }
  if (quests.length) D.add(`<h2>${treinador ? "Questionários" : "Os questionários que você respondeu"}</h2><ul class="lista">${quests.map(r => `<li><b>${esc(r.resultado?.nome || r.nome)}</b>: ${esc(r.resultado?.texto || "—")}${r.resultado?.faixa?.rot ? ` (${esc(r.resultado.faixa.rot)})` : ""}</li>`).join("")}</ul><p class="nota">${treinador ? "Respostas do atleta; a leitura é do fisioterapeuta." : "Vamos repetir os mesmos questionários nas próximas avaliações para ver a sua evolução."}</p>`);
  devolutivaCiclo(D, recs, imgs, { treinador, consentiu });
  const gonio = goniometriaSessao(livres);
  if (gonio.length) {
    const lado = (l, c, nome) => (c ? `${nome}${grausSessao(l, c)}` : null);
    D.add(`<h2>${treinador ? "Amplitude de movimento" : "Amplitude dos seus movimentos"}</h2><ul class="lista">${gonio.map(l => {
      const vals = l.G ? [lado(l, l.G, "")] : [lado(l, l.D, l.lat ? "para a direita " : "direito "), lado(l, l.E, l.lat ? "para a esquerda " : "esquerdo ")].filter(Boolean);
      const ref = l.ref === null || l.ref === undefined ? "" : (l.ref === 0 ? " · referência: extensão completa (0°)" : ` · referência de adultos: ${l.ref}°`);
      return `<li><b>${esc(nomeMov(l))}</b>: ${esc(vals.join(" · "))}${esc(ref)}</li>`;
    }).join("")}</ul><p class="nota">${treinador ? "Medido por vídeo; a interpretação e as metas são do fisioterapeuta." : "Medido pelo vídeo. O seu fisioterapeuta explica o que esses números significam para você."}</p>`);
  }
  const tamDev = tamSessao(livres.filter(r => r.tipo === "mao"));
  if (tamDev.length) {
    D.add(`<h2>${treinador ? "Movimento dos dedos" : "O movimento dos seus dedos"}</h2><ul class="lista">${tamDev.map(l => {
      const vals = [l.D ? `mão direita ${f(l.D.tam, 0)}°` : null, l.E ? `mão esquerda ${f(l.E.tam, 0)}°` : null].filter(Boolean);
      return `<li><b>${esc(l.nome)}</b>: ${esc(vals.join(" · "))} · referência: ${l.ref}°</li>`;
    }).join("")}</ul><p class="nota">${treinador ? "Movimento ativo total (TAM): a soma do quanto as articulações do dedo dobram, menos o que falta para esticar." : "Somamos o quanto cada articulação do dedo dobra e descontamos o que falta para esticar (o movimento ativo total). O seu fisioterapeuta explica o que esses números significam para você."}</p>`);
  }
  const comps = [...recs, ...livres].flatMap(r => (treinador && !r.quadrosDesfocados && !consentiu) ? [] : (r.comparacoes || []).filter(c => imgs.get(c.imagem)).map(c => [imgs.get(c.imagem), c.legenda]));
  if (comps.length) D.add(`<h2>${treinador ? "Comparação lado a lado" : "Comparando os seus vídeos"}</h2><div class="quadros largos">${comps.slice(0, 3).map(([u, leg]) => `<figure><img src="${u}" alt="${esc(leg || "Comparação lado a lado")}"><figcaption>${esc(leg || "")}</figcaption></figure>`).join("")}</div>`);
  const figsLivres = livres.flatMap(r => (treinador && !r.quadrosDesfocados && !consentiu) ? [] : [
    ...(r.quadros?.extremo && imgs.get(r.quadros.extremo) ? [[imgs.get(r.quadros.extremo), r.legendas?.extremo]] : []),
    ...(r.momentos || []).filter(m => imgs.get(m.imagem)).map(m => [imgs.get(m.imagem), m.legenda]),
    ...(r.goniometria || []).filter(g => imgs.get(g.imagem)).map(g => [imgs.get(g.imagem), g.legenda])]).slice(0, 4);
  if (figsLivres.length) D.add(`<h2>${treinador ? "Imagens do movimento" : "Seu movimento em imagens"}</h2><div class="quadros">${figsLivres.map(([u, leg]) => `<figure><img src="${u}" alt="${esc(leg || "Imagem do movimento")}"><figcaption>${esc(leg || "")}</figcaption></figure>`).join("")}</div>`);
  D.add(`<h2>Próxima avaliação</h2><p>Em 4 a 6 semanas, filmando do mesmo jeito, para ver a evolução.</p>`);
  if (treinador) {
    D.add(`<h2>Avise o fisioterapeuta se</h2><ul class="lista"><li>houver dor durante ou depois do treino</li><li>o joelho ou o tornozelo inchar no dia seguinte</li><li>o padrão piorar com o cansaço</li><li>o atleta tiver medo ou insegurança no movimento</li></ul>`);
    D.add(`<p class="nota">Compartilhado com autorização do atleta. Contém dados de saúde: não repasse sem autorização.</p>`);
  } else D.add(`<p class="nota">Este documento resume a sua avaliação de movimento e não substitui a consulta. Tire suas dúvidas com o seu fisioterapeuta.</p>`);
  assinatura(D, aj);
}

// ------------------------------------------------------------------ relatório da bateria
export function relatorioBateria(D, { paciente, rec, recsBase, aj }) {
  const b = rec.resultado;
  const sub = [esc(paciente.nome), dataBR(rec.data), b.acometido ? `lado acometido: ${esc(b.acometido)}` : null].filter(Boolean).join(" · ");
  cabecalho(D, b.nome, sub, aj.metodo || (b.tipo !== "triagem" ? "Critérios de retorno" : "Triagem"));
  if (b.objetivo) D.add(`<p class="lead">${esc(b.objetivo)}</p>`);
  blocoBateria(D, b, { titulo: false });
  const rac = C.raciocinio(recsBase.filter(r => r.tipo !== "bateria" && ehProtocolo(r)).map(prep));
  if (rac.achados.length) {
    D.add(`<h2>Prioridades <small>achados dos testes</small></h2>`);
    for (const x of rac.achados.slice(0, 3)) {
      const ex = C.plano([x], "profissional", 1, 4);
      D.add(`<article class="cartao"><h3>${esc(x.nome)}${x.lados?.length ? ` · ${esc(C.lados_txt(x))}` : ""}</h3><ul class="lista nota">${x.evidencias.slice(0, 3).map(e => `<li>${esc(C.descrever(e))}</li>`).join("")}</ul>
        <p><b>Hipóteses:</b> ${esc((x.hipoteses || []).slice(0, 3).join("; "))}.</p>${ex.length ? `<p><b>Progressão:</b> ${esc(ex.map(e => `${e.nome} (${e.fase})`).join(" → "))}.</p>` : ""}</article>`);
    }
  }
  const base = b.criterios.filter(c => c.ref).map(c => `${c.nome}: ${c.ref}`);
  if (base.length) D.add(`<h2>Base de cada critério</h2><ul class="lista nota">${base.map(x => `<li>${esc(x)}</li>`).join("")}</ul>`);
  D.add(`<h2>Observações</h2><ul class="lista nota"><li>Os critérios apoiam a decisão clínica; não a substituem. O retorno considera também dor, derrame, confiança, exposição gradual ao esporte e a opinião do atleta e da equipe.</li><li>Medidas por vídeo são 2D e estimadas; as medidas de fita, cronômetro e dinamômetro são as oficiais.</li><li>Os limites são sugestões apoiadas na literatura.</li></ul>`);
  assinatura(D, aj);
  if ((b.referencias || []).length) D.add(`<h2>Referências</h2><ol class="refs">${b.referencias.map(r => `<li>${esc(r)}</li>`).join("")}</ol>`);
}

// ------------------------------------------------------------------ evolução
// evolução do ciclo da marcha e da corrida entre sessões: tempos, fases, centro de massa e ângulos-chave de cada lado
// (à parte da evolução dos protocolos, que segue a da skill). Com mais de uma avaliação no mesmo dia, vale a última.
const VARS_EVO_CICLO = {
  marcha: [["passada_s", "Duração da passada", "s"], ["apoio_pct", "Apoio", "% do ciclo"], ["duplo_apoio_pct", "Duplo apoio", "% do ciclo"],
    ["cm_osc", "Oscilação vertical do centro de massa", "cm"], ["joelho_balanco", "Flexão máxima do joelho no balanço", "°", "pico"], ["quadril_extensao", "Extensão do quadril", "°", "pico"]],
  corrida: [["contato_ms", "Tempo de contato", "ms"], ["voo_ms", "Tempo de voo", "ms"], ["cm_osc", "Oscilação vertical do centro de massa", "cm"],
    ["calc_cm", "Calcanhar à frente do centro de massa no contato", "cm"], ["joelho_contato", "Joelho no contato inicial", "°", "pico"], ["joelho_apoio", "Flexão máxima do joelho no apoio", "°", "pico"]],
};
export function evolucaoCiclo(recs) {
  const grupos = new Map();
  for (const r of recs) {
    const C = r.resultado?.ciclo;
    if (r.tipo !== "video" || !C || !r.data || !VARS_EVO_CICLO[C.modo]) continue;
    const k = `${C.modo}|${C.vista}`;
    if (!grupos.has(k)) grupos.set(k, { modo: C.modo, vista: C.vista, porData: new Map() });
    const g = grupos.get(k);
    if (!g.porData.has(r.data)) g.porData.set(r.data, []);
    g.porData.get(r.data).push(r);
  }
  const out = [];
  for (const g of grupos.values()) {
    const datas = [...g.porData.keys()].sort();
    if (datas.length < 2) continue;
    const vars = new Map();
    const put = (id, nome, unid, l, si, v) => {
      if (typeof v !== "number" || !Number.isFinite(v)) return;
      if (!vars.has(id)) vars.set(id, { nome, unid, limite: null, series: {} });
      const s = vars.get(id).series;
      (s[l] || (s[l] = [])).push([si, v]);
    };
    datas.forEach((dt, si) => {
      const r = [...g.porData.get(dt)].sort((a, b) => String(a.criado || "").localeCompare(String(b.criado || ""))).at(-1);
      const C = r.resultado.ciclo, uCM = C.unid === "cm" ? "cm" : "% perna";
      put("cadencia", "Cadência", "passos/min", "G", si, r.resultado.resumo?.cadencia);
      if (g.vista === "frontal") {
        put(`cm_osc|${uCM}`, "Oscilação vertical do centro de massa", uCM, "G", si, C.cm?.oscilacao);
        put(`cm_lat|${uCM}`, "Deslocamento lateral do centro de massa", uCM, "G", si, C.cm?.lateral);
        return;
      }
      for (const [k, nome, unid, fonte] of VARS_EVO_CICLO[g.modo]) for (const l of ["D", "E"]) {
        const v = fonte === "pico" ? C.picos?.[l]?.[k] : C.fases?.[l]?.[k];
        put(unid === "cm" ? `${k}|${uCM}` : k, nome, unid === "cm" ? uCM : unid, l, si, v);
      }
    });
    const grafs = [...vars.values()].filter(v => Object.values(v.series).some(s => s.length >= 2));
    if (grafs.length) out.push({ nome: `Ciclo da ${g.modo} · vista ${g.vista}`, modo: g.modo, vista: g.vista, datas: datas.map(dataBR), grafs });
  }
  return out;
}
function secaoEvolucaoCiclo(D, g) {
  D.add(`<section class="doc-sec"><h2>${esc(g.nome)} <small>${g.datas.length} sessões · ${esc(g.datas[0])} a ${esc(g.datas[g.datas.length - 1])}</small></h2><div class="evo-grade">`);
  for (const gr of g.grafs) {
    const lados = Object.keys(gr.series);
    D.add(`<div class="evo-item"><h3>${esc(gr.nome)}${gr.unid ? ` <small>(${esc(gr.unid)})</small>` : ""}</h3>${lados.length > 1 ? `<p class="legenda">${lados.map(l => `<span><span class="pt" style="--c:${COR_LADO[l]}"></span>${NOME_L[l]}</span>`).join("")}</p>` : ""}`);
    D.grafico(evolucaoSVG(gr, g.datas), gr.nome);
    D.add(`<details class="tabela-dados"><summary>Ver em tabela</summary>${tabela(["Data", ...lados.map(l => NOME_L[l])], g.datas.map((dt, i) => `<tr><td>${esc(dt)}</td>${lados.map(l => { const p = gr.series[l].find(q => q[0] === i); return `<td>${p ? esc(fu(p[1], gr.unid)) : "—"}</td>`; }).join("")}</tr>`))}</details></div>`);
  }
  D.add(`</div><p class="nota">Valores do ciclo de cada sessão (média dos ciclos completos; ângulos da curva média). Para comparar, filme do mesmo jeito: mesma distância, mesma altura da câmera e, na corrida, a mesma velocidade.</p></section>`);
}
// questionários aplicados em mais de uma data: o escore de cada data (a última aplicação do dia) e a leitura da
// mudança entre a primeira e a última pela mudança mínima importante
export function evolucaoQuestionarios(recs) {
  const por = new Map();
  for (const r of recs) {
    if (r.tipo !== "questionario" || !Number.isFinite(r.resultado?.total)) continue;
    if (!por.has(r.teste)) por.set(r.teste, new Map());
    const m = por.get(r.teste), a = m.get(r.data);
    if (!a || (a.criado || "") < (r.criado || "")) m.set(r.data, r);
  }
  const out = [];
  for (const [cod, m] of por) {
    const datas = [...m.keys()].sort();
    if (datas.length < 2) continue;
    const q = defQuestionario(cod), prim = m.get(datas[0]).resultado, ult = m.get(datas.at(-1)).resultado;
    out.push({ cod, nome: prim.nome || q?.nome || cod, sigla: prim.sigla || q?.sigla || "", unid: prim.unid || "", datas: datas.map(dataBR),
      series: { G: datas.map((d, i) => [i, m.get(d).resultado.total]) }, linhas: datas.map(d => m.get(d)),
      mudanca: q ? mudanca(q, prim.total, ult.total) : null, sentido: q?.sentido || prim.sentido || "" });
  }
  return out;
}
function secaoEvolucaoQuestionarios(D, evQ) {
  if (!evQ.length) return;
  D.add(`<section class="doc-sec"><h2>Questionários <small>escore de cada sessão</small></h2><div class="evo-grade">`);
  for (const g of evQ) {
    const u = g.unid.startsWith("/") || g.unid === "%" ? g.unid : (g.unid ? ` ${g.unid}` : "");
    D.add(`<div class="evo-item"><h3>${esc(g.nome)}${g.unid ? ` <small>(${esc(g.unid.replace(/^\//, "de 0 a "))})</small>` : ""}</h3>`);
    D.grafico(evolucaoSVG({ nome: g.nome, series: g.series }, g.datas), g.nome);
    D.add(`<p class="nota">${esc(g.sentido === "maior_melhor" ? "Quanto maior, melhor." : "Quanto menor, melhor.")}${g.mudanca ? ` Da primeira para a última: ${esc(g.mudanca.texto)}.` : ""}</p>`);
    D.add(`<details class="tabela-dados"><summary>Ver em tabela</summary>${tabela(["Data", "Escore", "Leitura"], g.linhas.map(r => `<tr><td>${dataBR(r.data)}</td><td>${esc(r.resultado.texto || `${f(r.resultado.total, 1)}${u}`)}</td><td>${esc(r.resultado.faixa?.rot || "—")}</td></tr>`))}</details></div>`);
  }
  D.add(`</div></section>`);
}
export function blocoEvolucao(D, recs, { vazio = true } = {}) {
  const ev = evolucao(recs.filter(r => r.tipo !== "bateria" && ehProtocolo(r)).map(prep));
  const evC = evolucaoCiclo(recs);
  const adm = evolucaoADM(recs);
  const evQ = evolucaoQuestionarios(recs);
  secaoEvolucaoQuestionarios(D, evQ);
  if (adm) {
    D.add(`<section class="doc-sec"><h2>Amplitude de movimento <small>${adm.datas.length} sessões · ${esc(adm.datas[0])} a ${esc(adm.datas[adm.datas.length - 1])}</small></h2><div class="evo-grade">`);
    for (const gr of adm.grafs) {
      const lados = Object.keys(gr.series);
      D.add(`<div class="evo-item"><h3>${esc(gr.nome)} <small>(°)</small></h3>${lados.length > 1 ? `<p class="legenda">${lados.map(l => `<span><span class="pt" style="--c:${COR_LADO[l]}"></span>${NOME_L[l]}</span>`).join("")}</p>` : ""}`);
      D.grafico(evolucaoSVG(gr, adm.datas), gr.nome);
      D.add(`<details class="tabela-dados"><summary>Ver em tabela</summary>${tabela(["Data", ...lados.map(l => NOME_L[l])], adm.datas.map((dt, i) => `<tr><td>${esc(dt)}</td>${lados.map(l => { const p = gr.series[l].find(q => q[0] === i); return `<td>${p ? esc(`${f(p[1], 0)}°`) : "—"}</td>`; }).join("")}</tr>`))}</details></div>`);
    }
    D.add(`</div><p class="nota">Maior amplitude medida em cada sessão (avaliação livre por vídeo). A linha tracejada é a referência de adultos.</p></section>`);
  }
  if (!ev.length) {
    for (const g of evC) secaoEvolucaoCiclo(D, g);
    if (adm || evC.length || evQ.length) return ev;
    if (vazio) D.add(`<div class="vazio"><p><b>A evolução aparece a partir da segunda avaliação do mesmo teste.</b></p><p>Repita os testes em outra data (de preferência filmando do mesmo jeito) para ver os gráficos e a leitura das mudanças.</p></div>`);
    return ev;
  }
  for (const g of ev) {
    D.add(`<section class="doc-sec"><h2>${esc(g.nome)} <small>${g.datas.length} sessões · ${esc(g.datas[0])} a ${esc(g.datas[g.datas.length - 1])}</small></h2>`);
    D.add(`<div class="evo-grade">`);
    for (const gr of g.graficos) {
      const lados = Object.keys(gr.series);
      D.add(`<div class="evo-item"><h3>${esc(gr.nome)}${gr.unid ? ` <small>(${esc(gr.unid)})</small>` : ""}</h3>${lados.length > 1 ? `<p class="legenda">${lados.map(l => `<span><span class="pt" style="--c:${COR_LADO[l]}"></span>${NOME_L[l]}</span>`).join("")}</p>` : ""}`);
      D.grafico(evolucaoSVG(gr, g.datas), gr.nome);
      D.add(`<details class="tabela-dados"><summary>Ver em tabela</summary>${tabela(["Data", ...lados.map(l => NOME_L[l])], g.datas.map((dt, i) => `<tr><td>${esc(dt)}</td>${lados.map(l => { const p = gr.series[l].find(p => p[0] === i); return `<td>${p ? esc(fu(p[1], gr.unid)) : "—"}</td>`; }).join("")}</tr>`))}</details></div>`);
    }
    D.add(`</div>`);
    if (g.linhas.length) {
      D.add(`<h3>Leitura das mudanças <small>primeira × última sessão</small></h3>`, tabela(["Variável", "Lado", "Antes", "Depois", "Diferença", "Leitura"], g.linhas.map(l =>
        `<tr><td>${esc(l.variavel)}</td><td>${esc(l.lado)}</td><td>${esc(fu(l.antes, l.unid))}</td><td>${esc(fu(l.depois, l.unid))}</td><td>${esc((l.dif > 0 ? "+" : "") + fu(l.dif, l.unid))}</td><td>${esc(l.leitura)}</td></tr>`), "stack"));
    }
    const so = Object.entries(g.so_uma || {});
    if (so.length) D.add(`<p class="nota">Só uma sessão para: ${esc(so.map(([l, d]) => `${l} (${d})`).join("; "))}.</p>`);
    D.add(`</section>`);
  }
  for (const g of evC) secaoEvolucaoCiclo(D, g);
  return ev;
}

// ------------------------------------------------------------------ aula do teste (biblioteca)
export function aula(D, cod, { gabarito = false } = {}) {
  const [codigo, F] = C.ficha(cod);
  if (!F) { D.add(`<p>Ficha não encontrada.</p>`); return; }
  const mod = PROTOCOLOS[codigo];
  const A = C.achados();
  cabecalho(D, F.nome, esc(F.simples || ""), "Aula do teste");
  D.add(`<p class="lead">${esc(F.objetivo || "")}</p>`);
  const lista = (t, xs) => (xs?.length ? `<h2>${t}</h2><ul class="lista">${xs.map(x => `<li>${esc(x)}</li>`).join("")}</ul>` : "");
  D.add(lista("O que avalia", F.avalia), lista("Indicações", F.indicacoes));
  if (mod?.GRAVACAO) D.add(`<h2>Como filmar</h2><p>${esc(mod.GRAVACAO)}</p>`);
  D.add(lista("Execução", F.execucao));
  if (F.registro?.length) D.add(lista("O que anotar", F.registro));
  if (F.biomecanica) D.add(`<h2>Biomecânica</h2><p>${esc(F.biomecanica)}</p>`);
  if (codigo === "marcha" || codigo === "corrida") aulaCiclo(D, codigo);
  if (F.medidas?.length) D.add(`<h2>Critérios e medidas</h2>`, tabela(["Critério", "Como é medido", "Faixas", "Peso"], F.medidas.map(m =>
    `<tr><td><b>${esc(m.criterio)}</b></td><td>${esc(m.como || "")}</td><td>${esc(m.limites || "")}</td><td>${m.peso ? esc(m.peso) : "—"}</td></tr>`), "stack"));
  const fams = [...new Set(Object.values(F.mapa || {}).concat(Object.values(F.mapa_medidas || {})))].filter(id => A[id] && !A[id].informativo);
  if (fams.length) {
    D.add(`<h2>Achados e raciocínio</h2>`);
    for (const id of fams) {
      const a = A[id];
      D.add(`<article class="cartao"><h3>${esc(a.nome)} <small>${esc(a.simples || "")}</small></h3><p>${esc(a.aluno || "")}</p>${(a.hipoteses || []).length ? `<p><b>Hipóteses:</b> ${esc(a.hipoteses.join("; "))}.</p>` : ""}${(a.complementares || []).length ? `<p><b>Testes complementares:</b> ${esc(a.complementares.join("; "))}.</p>` : ""}</article>`);
    }
  }
  D.add(lista("Armadilhas", F.armadilhas));
  if (F.perguntas?.length) {
    D.add(`<h2>Perguntas para estudo</h2><ol class="perguntas">${F.perguntas.map(q => `<li><p>${esc(q.p)}</p>${gabarito ? `<p class="gabarito"><b>Resposta:</b> ${esc(q.r)}</p>` : `<details><summary>Ver resposta</summary><p class="gabarito">${esc(q.r)}</p></details>`}</li>`).join("")}</ol>`);
  }
  const refs = [...(F.referencias || []), ...(mod?.REFERENCIAS || []), ...(codigo === "marcha" || codigo === "corrida" ? REFERENCIAS_CICLO : [])];
  if (refs.length) D.add(`<h2>Referências</h2><ol class="refs">${[...new Set(refs)].map(r => `<li>${esc(r)}</li>`).join("")}</ol>`);
}
// aula: o ciclo, as fases com os ângulos esperados, os quadros-chave, os marcadores e o centro de massa
function aulaCiclo(D, codigo) {
  const marcha = codigo === "marcha";
  D.add(`<h2>O ciclo da ${marcha ? "marcha" : "corrida"}</h2><p>Um ciclo (uma passada) vai do contato de um pé no chão até o próximo contato do mesmo pé. ${marcha
    ? "Na marcha, cada pé fica perto de 60% do ciclo no chão (apoio) e 40% no ar (balanço). Há dois períodos de duplo apoio, de cerca de 10% cada, com os dois pés no chão."
    : "Na corrida, cada pé fica menos da metade do ciclo no chão e não há duplo apoio: entre um apoio e o outro, os dois pés ficam no ar (fase de voo)."}</p>`);
  if (marcha) {
    D.add(`<h3>Fases e ângulos esperados <small>ao fim de cada fase · Perry e Burnfield</small></h3>`, tabela(["Fase", "Fim (% do ciclo)", "Quadril", "Joelho", "Tornozelo"],
      FASES_MARCHA.map((p, k) => `<tr><td><b>${esc(p.nome)}</b> <small>(${esc(p.sigla)})</small></td><td>${p.fim}%</td><td>${fu(REF_MARCHA.quadril[k], "°", 0)}</td><td>${fu(REF_MARCHA.joelho[k], "°", 0)}</td><td>${fu(REF_MARCHA.tornozelo[k], "°", 0)}</td></tr>`), "compacta"),
      `<p class="nota">Quadril: coxa em relação à vertical (+ flexão, − extensão). Joelho: + flexão. Tornozelo: + dorsiflexão, − flexão plantar. Nas curvas do resultado, esses valores aparecem como losangos.</p>`);
  }
  D.add(`<h3>Quadros-chave e o que observar</h3><ul class="lista">${QUADROS_CICLO[codigo].map(q => `<li><b>${esc(q.nome)}:</b> ${esc(q.obs)}</li>`).join("")}</ul>`);
  D.add(`<h3>Marcadores biomecânicos <small>vista de lado</small></h3>`, tabelaMarcadores("sagital"), `<h3>Marcadores biomecânicos <small>vista de frente ou de costas</small></h3>`, tabelaMarcadores("frontal"),
    `<p class="nota">No laboratório, os marcadores são colados na pele sobre esses pontos. No app, o modelo estima o centro das articulações na imagem: o quadril e o joelho, filmados de lado, ficam perto das medidas de laboratório; o tornozelo e o lado longe da câmera são menos precisos.</p>`);
  D.add(`<h3>Centro de massa</h3><p>O app calcula o centro de massa do corpo em cada quadro somando a massa e a posição de cada segmento (cabeça, tronco, braços, antebraços, mãos, coxas, pernas e pés), pelas proporções de de Leva (1996). ${marcha
    ? "Na marcha, o corpo funciona como um pêndulo invertido: o centro de massa fica mais alto no apoio médio e mais baixo no duplo apoio."
    : "Na corrida, o corpo funciona como uma mola: o centro de massa fica mais baixo no apoio médio (absorção) e mais alto no voo. Quanto mais o calcanhar toca o chão à frente do centro de massa, maior a freada a cada passo."}</p>`);
}

// ------------------------------------------------------------------ caso clínico (ensino, anonimizado)
const PERGUNTAS_CASO = [
  "Quais são os principais achados? Eles se repetem entre as repetições, entre os lados e entre os testes?",
  "Que hipóteses explicam esses achados? Ordene da mais para a menos provável e justifique com os dados.",
  "Que testes ou medidas complementares você faria para confirmar ou descartar cada hipótese?",
  "Monte o plano inicial por fases (controle, força, integração, esporte) e diga como progrediria.",
  "Que critérios objetivos você usaria na reavaliação? Que mudança seria real, e não erro de medida?",
];
export function caso(D, { paciente, recs, aj, data, imgs, todos = null }) {
  const Is = new Map(integradas(recs.filter(r => r.tipo === "condicao"), todos || recs, paciente).map(I => [I.cond.id, I]));
  const resultados = recs.filter(r => r.tipo !== "bateria" && ehProtocolo(r)).map(prep);
  const rac = C.raciocinio(resultados);
  const i = idade(paciente.nascimento, data);
  const perfil = [i !== null ? `${i} anos` : null, paciente.sexo || null, paciente.esporte || null].filter(Boolean).join(", ");
  cabecalho(D, "Caso clínico", `Paciente A${perfil ? ` · ${esc(perfil)}` : ""}`, aj.metodo || "Ensino");
  D.add(`<p class="nota">Caso anonimizado para ensino: sem nome, sem data exata e sem imagens do paciente.</p>`);
  if (paciente.queixa) D.add(`<h2>Queixa</h2><p>${esc(paciente.queixa)}</p>`);
  D.add(`<h2>Dados da avaliação</h2>`);
  for (const r of recs) {
    D.add(`<section class="doc-sec">`);
    if (r.tipo === "video") blocoVideo(D, { ...r, quadros: null }, new Map());
    else if (r.tipo === "calculo") blocoCalculo(D, r);
    else if (r.tipo === "bateria") blocoBateria(D, r.resultado);
    else if (r.tipo === "livre") blocoLivre(D, { ...r, quadros: null, momentos: [] }, new Map(), { imagens: false });
    else if (r.tipo === "mao") blocoMao(D, { ...r, quadros: null, momentos: [] }, new Map(), { imagens: false });
    else if (r.tipo === "condicao" && Is.get(r.condicao)) blocoCondicao(D, Is.get(r.condicao), { refs: false, pendencias: false, resumo: false, recomendacoes: false });
    else if (r.tipo === "questionario") blocoQuestionarios(D, [r]);
    D.add(`</section>`);
  }
  D.add(`<h2>Perguntas</h2><ol class="perguntas">${PERGUNTAS_CASO.map(p => `<li>${esc(p)}</li>`).join("")}</ol>`);
  D.add(`<details class="gabarito-caso"><summary>Gabarito comentado (professor)</summary>`);
  for (const I of Is.values()) {
    const S = sintese(I);
    D.add(`<h3>${esc(I.cond.nome)}</h3><p><b>${esc(S.titulo)}.</b> ${esc(S.texto)}</p>`);
    if (I.recomendacoes.length) D.add(`<ul class="lista">${I.recomendacoes.map(r => `<li>${esc(r.texto)}</li>`).join("")}</ul>`);
  }
  blocoRaciocinio(D, rac, { max: 4 });
  const ex = C.plano(rac.achados, "aluno", 3, 4);
  if (ex.length) D.add(`<h3>Plano por fases</h3>`, tabelaExercicios(ex));
  D.add(`<h3>Reavaliação</h3><p>Repita os mesmos testes, filmados do mesmo jeito, em 4 a 6 semanas. Mudanças menores que a mudança mínima detectável (por exemplo, cerca de 8° no valgo do step down) podem ser erro de medida.</p></details>`);
}
