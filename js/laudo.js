// Documentos gerados a partir dos resultados: laudo da sessão (profissional), devolutiva (paciente,
// atleta ou treinador), relatório da bateria, evolução, aula do teste e caso clínico. Mesma estrutura
// do relatório da skill; todo texto vindo do banco é escapado.
import * as C from "./motor/conteudo.js";
import * as B from "./motor/bateria.js";
import { evolucao } from "./motor/evolucao.js";
import { PROTOCOLOS } from "./motor/analisar.js";
import { esc, f, fu, dataBR, cap, plural, idade } from "./util.js";
import { montar, serieTempo, evolucaoSVG, seriesLados, COR_LADO } from "./graficos.js";
import { FAMILIA, GRUPOS, def, seriesLivre, descompactarXY, contextoSerie, ladoDe, POSTURAS, fraseMovimento, comparaReferencia, amplitudeMov } from "./motor/livre.js";
import * as MAO from "./motor/mao.js";

const ROT_ST = { ok: "ok", atencao: "atenção", alterado: "alterado", sem_dado: "sem dado", info: "—" };
const NOME_L = { D: "direita", E: "esquerda", G: "geral" };
const DISCLAIMER_2D = "Análise 2D por vídeo com rastreamento automático de pontos do corpo (MediaPipe). Os valores são estimativas para apoiar a avaliação clínica, não substituem o exame físico.";
const DISCLAIMER_MAO = "Punho e dedos medidos com o modelo da mão de 21 pontos (MediaPipe). Quando o plano do movimento está de frente para a câmera, o ângulo vem da imagem; quando o dedo dobra na direção da câmera, é uma estimativa 3D do modelo, marcada como estimada. O punho é medido a partir da posição neutra do começo do vídeo (ou do quadro escolhido), com o antebraço apoiado. Confirme valores limítrofes com o goniômetro."
// avaliações que não são protocolos (sem critérios nem achados): a livre e a da mão
const SEM_PROTOCOLO = new Set(["livre", "mao"]);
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
function linhaPaciente(p, data, aj) {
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
function assinatura(D, aj) {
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
export function laudo(D, { paciente, recs, aj, data, imgs }) {
  const livres = recs.filter(r => r.tipo === "livre"), maos = recs.filter(r => r.tipo === "mao");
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
  if (paciente.queixa) D.add(`<p>Queixa / objetivo: ${esc(paciente.queixa)}</p>`);
  if (!protocolos.length) { /* só avaliação livre: sem critérios, sem achados */ }
  else if (rac.achados.length) {
    D.add(`<h3>Principais achados</h3><ol class="achados-sint">${rac.achados.slice(0, 3).map(x => `<li><b>${esc(x.simples || x.nome)}</b> ${chip(x.gravidade)}<br><small>${esc(x.nome)}${x.lados?.length ? ` · ${esc(C.lados_txt(x))}` : ""} · ${esc(C.juntar(x.testes))}</small></li>`).join("")}</ol>`);
  } else D.add(`<p>Nenhum ponto de atenção nos critérios avaliados.</p>`);
  if (rac.positivos.length) D.add(`<h3>Pontos fortes</h3><ul class="lista">${rac.positivos.slice(0, 3).map(p => `<li>${esc(p.positivo)}</li>`).join("")}</ul>`);
  for (const b of bats) D.add(`<p class="decisao-mini st-${esc(b.resultado.decisao.cor)}"><b>${esc(b.resultado.nome)}:</b> ${esc(b.resultado.decisao.rotulo)}</p>`);
  D.add(`</section>`);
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
  D.add(`<li>Documento de apoio à decisão clínica, gerado automaticamente a partir dos testes e revisado pelo profissional responsável.</li></ul>`);
  assinatura(D, aj);
  const refs = [...new Set(recs.flatMap(r => r.resultado.referencias || []))];
  if (refs.length) D.add(`<h2>Referências</h2><ol class="refs">${refs.map(r => `<li>${esc(r)}</li>`).join("")}</ol>`);
  D.add(`</section>`);
}

// ------------------------------------------------------------------ devolutiva
const TITULO = { paciente: "Sua avaliação de movimento", atleta: "Sua avaliação de movimento", treinador: "Avaliação de movimento · resumo para o treinador" };
export function devolutiva(D, { paciente, recs, aj, data, imgs, publico = "paciente" }) {
  const bat = recs.filter(r => r.tipo === "bateria").pop()?.resultado || null;
  const livres = recs.filter(r => !ehProtocolo(r));
  recs = recs.filter(ehProtocolo);
  const resultados = recs.filter(r => r.tipo !== "bateria").map(prep);
  const rac = C.raciocinio(resultados), lista = rac.achados, pos = rac.positivos;
  const treinador = publico === "treinador";
  cabecalho(D, TITULO[publico], `${esc(paciente.nome)} · ${dataBR(data)}`, aj.metodo || "Devolutiva");
  const fis = [], vistos = new Set();
  for (const d of resultados) { const [cod, fi] = C.ficha(d.teste); if (fi && !vistos.has(cod)) { vistos.add(cod); fis.push(fi); } }
  const n = fis.length;
  if (!n) {   // só avaliação livre e da mão: os ângulos medidos, sem critérios de teste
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
export function blocoEvolucao(D, recs, { vazio = true } = {}) {
  const ev = evolucao(recs.filter(r => r.tipo !== "bateria" && ehProtocolo(r)).map(prep));
  const adm = evolucaoADM(recs);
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
    if (adm) return ev;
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
  const refs = [...(F.referencias || []), ...(mod?.REFERENCIAS || [])];
  if (refs.length) D.add(`<h2>Referências</h2><ol class="refs">${[...new Set(refs)].map(r => `<li>${esc(r)}</li>`).join("")}</ol>`);
}

// ------------------------------------------------------------------ caso clínico (ensino, anonimizado)
const PERGUNTAS_CASO = [
  "Quais são os principais achados? Eles se repetem entre as repetições, entre os lados e entre os testes?",
  "Que hipóteses explicam esses achados? Ordene da mais para a menos provável e justifique com os dados.",
  "Que testes ou medidas complementares você faria para confirmar ou descartar cada hipótese?",
  "Monte o plano inicial por fases (controle, força, integração, esporte) e diga como progrediria.",
  "Que critérios objetivos você usaria na reavaliação? Que mudança seria real, e não erro de medida?",
];
export function caso(D, { paciente, recs, aj, data, imgs }) {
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
    D.add(`</section>`);
  }
  D.add(`<h2>Perguntas</h2><ol class="perguntas">${PERGUNTAS_CASO.map(p => `<li>${esc(p)}</li>`).join("")}</ol>`);
  D.add(`<details class="gabarito-caso"><summary>Gabarito comentado (professor)</summary>`);
  blocoRaciocinio(D, rac, { max: 4 });
  const ex = C.plano(rac.achados, "aluno", 3, 4);
  if (ex.length) D.add(`<h3>Plano por fases</h3>`, tabelaExercicios(ex));
  D.add(`<h3>Reavaliação</h3><p>Repita os mesmos testes, filmados do mesmo jeito, em 4 a 6 semanas. Mudanças menores que a mudança mínima detectável (por exemplo, cerca de 8° no valgo do step down) podem ser erro de medida.</p></details>`);
}
