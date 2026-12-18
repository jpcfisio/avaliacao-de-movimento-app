// Gráficos em SVG desenhados na largura real do contêiner, com dica ao passar o dedo ou o mouse.
// Série ao longo do vídeo (faixas ok/atenção/alterado e repetições) e evolução entre sessões.
import { esc, f } from "./util.js";

export const COR_LADO = { D: "#257de0", E: "#EC5A2B", G: "#283727" };
const NOME_L = { D: "direita", E: "esquerda", G: "geral" };
const FAIXA = { ok: "var(--ok-f)", atencao: "var(--at-f)", alterado: "var(--al-f)" };

// redesenha quando a largura muda; desenhar(largura) devolve {svg, aoMover?(x) -> {x, html} | null}
const vivos = new WeakMap();
export function montar(el, desenhar) {
  const pintar = () => {
    const w = Math.max(260, Math.round(el.clientWidth || 600));
    if (vivos.get(el)?.w === w) return;
    const r = desenhar(w);
    el.innerHTML = `<div class="graf">${r.svg}<div class="graf-dica" hidden></div></div>`;
    vivos.set(el, { w, r });
    const svg = el.querySelector("svg"), dica = el.querySelector(".graf-dica"), mira = el.querySelector(".mira");
    if (!r.aoMover || !svg) return;
    const mover = ev => {
      const box = svg.getBoundingClientRect();
      const x = (ev.clientX - box.left) * (w / box.width);
      const h = r.aoMover(x);
      if (!h) { dica.hidden = true; if (mira) mira.setAttribute("opacity", 0); return; }
      dica.hidden = false; dica.innerHTML = h.html;
      const px = h.x * box.width / w;
      dica.style.left = `${Math.min(Math.max(0, px - dica.offsetWidth / 2), box.width - dica.offsetWidth)}px`;
      if (mira) { mira.setAttribute("x1", h.x); mira.setAttribute("x2", h.x); mira.setAttribute("opacity", 1); }
    };
    svg.addEventListener("pointermove", mover);
    svg.addEventListener("pointerdown", ev => { mover(ev); if (r.aoClicar) { const box = svg.getBoundingClientRect(); r.aoClicar((ev.clientX - box.left) * (w / box.width)); } });
    svg.addEventListener("pointerleave", () => { dica.hidden = true; if (mira) mira.setAttribute("opacity", 0); });
  };
  const ro = new ResizeObserver(pintar);
  ro.observe(el);
  pintar();
  return {
    redesenhar() { vivos.delete(el); pintar(); },
    parar() { ro.disconnect(); },
    // linha do momento atual (replay): t em segundos
    marcar(t) {
      const v = vivos.get(el), ln = el.querySelector(".agora");
      if (!v?.r.xDe || !ln) return;
      const x = v.r.xDe(t);
      if (!Number.isFinite(x)) { ln.setAttribute("opacity", 0); return; }
      ln.setAttribute("x1", x); ln.setAttribute("x2", x); ln.setAttribute("opacity", 1);
    },
  };
}

function escala(d0, d1, r0, r1) { const k = (r1 - r0) / ((d1 - d0) || 1); return v => r0 + (v - d0) * k; }
function marcas(lo, hi, n = 5) {
  const passo0 = (hi - lo) / n, p10 = 10 ** Math.floor(Math.log10(passo0 || 1));
  const passo = [1, 2, 2.5, 5, 10].map(m => m * p10).find(p => p >= passo0) || passo0;
  const out = [];
  for (let v = Math.ceil(lo / passo) * passo; v <= hi + 1e-9; v += passo) out.push(Math.round(v / passo) * passo + 0);   // + 0 tira o "-0"
  return out;
}

// ------------------------------------------------------------------ série ao longo do vídeo
// s: {rotulo, unid, faixas, serie}; fps; reps: [{ini, fim, fundo, nota, lado}]
export function serieTempo(s, fps, reps = [], { altura = 220, aoClicar = null, unidRep = "repetição" } = {}) {
  return w => {
    const y = s.serie, n = y.length;
    const vals = y.filter(v => v !== null && Number.isFinite(v));
    if (!vals.length) return { svg: `<p class="nota">Sem dados para o gráfico.</p>` };
    const m = { e: 44, d: 12, t: 14, b: 30 };
    let lo = Math.min(0, ...vals), hi = Math.max(...vals);
    const fx = s.faixas;
    if (fx) { hi = Math.max(hi, Math.max(fx[0], fx[1]) * 1.25); lo = Math.min(lo, Math.min(fx[0], fx[1]) - 2); }
    const pad = (hi - lo) * 0.06 || 1; lo -= pad; hi += pad;
    const T = (n - 1) / fps;
    const X = escala(0, T || 1, m.e, w - m.d), Y = escala(lo, hi, altura - m.b, m.t);
    let g = "";
    if (fx) {
      const [a, b] = fx, maiorPior = a <= b;
      const faixas = maiorPior ? [["ok", lo, a], ["atencao", a, b], ["alterado", b, hi]] : [["alterado", lo, b], ["atencao", b, a], ["ok", a, hi]];
      for (const [st, v0, v1] of faixas) if (v1 > v0) g += `<rect x="${m.e}" width="${w - m.e - m.d}" y="${Y(v1)}" height="${Y(v0) - Y(v1)}" fill="${FAIXA[st]}"/>`;
    }
    for (const r of reps) g += `<rect x="${X(r.ini / fps)}" width="${Math.max(1, X(Math.min(r.fim, n - 1) / fps) - X(r.ini / fps))}" y="${m.t}" height="${altura - m.b - m.t}" fill="var(--rep)"/>`;
    for (const v of marcas(lo, hi, 4)) g += `<line x1="${m.e}" x2="${w - m.d}" y1="${Y(v)}" y2="${Y(v)}" stroke="var(--grade)"/><text x="${m.e - 6}" y="${Y(v) + 4}" text-anchor="end" class="gt">${f(v, 1)}</text>`;
    for (const v of marcas(0, T, Math.max(2, Math.floor(w / 90)))) g += `<text x="${X(v)}" y="${altura - 10}" text-anchor="middle" class="gt">${f(v, 1)} s</text>`;
    let d = "", ab = false;
    for (let i = 0; i < n; i++) {
      if (y[i] === null || !Number.isFinite(y[i])) { ab = false; continue; }
      d += `${ab ? "L" : "M"}${X(i / fps).toFixed(1)},${Y(y[i]).toFixed(1)}`; ab = true;
    }
    g += `<path d="${d}" fill="none" stroke="var(--ink)" stroke-width="2" stroke-linejoin="round"/>`;
    for (const r of reps) {
      const v = y[r.fundo];
      if (r.nota === null || r.nota === undefined || v === null || !Number.isFinite(v)) continue;
      g += `<text x="${X(r.fundo / fps)}" y="${Y(v) - 8}" text-anchor="middle" class="gt gb">${esc(r.nota)}</text>`;
    }
    g += `<line class="mira" x1="0" x2="0" y1="${m.t}" y2="${altura - m.b}" stroke="var(--ink2)" stroke-dasharray="3 3" opacity="0"/>`;
    const svg = `<svg width="${w}" height="${altura}" viewBox="0 0 ${w} ${altura}" role="img" aria-label="${esc(s.rotulo)} ao longo do vídeo">${g}</svg>`;
    return {
      svg,
      aoMover(x) {
        const t = (x - m.e) / ((w - m.e - m.d) || 1) * T;
        const i = Math.round(t * fps);
        if (i < 0 || i >= n) return null;
        const r = reps.find(r => i >= r.ini && i <= r.fim);
        const v = y[i];
        return { x: X(i / fps), html: `<b>${f(i / fps, 2)} s</b> · ${esc(s.rotulo)}: ${v === null ? "—" : esc(f(v, 1) + (s.unid === "°" ? "°" : ` ${s.unid}`))}${r ? `<br>${esc(unidRep)} ${r.n}${r.lado ? ` (${NOME_L[r.lado]})` : ""} · nota ${r.nota ?? "—"}` : ""}` };
      },
      aoClicar: aoClicar ? x => { const t = (x - m.e) / ((w - m.e - m.d) || 1) * T; if (t >= 0 && t <= T) aoClicar(t); } : null,
    };
  };
}

// ------------------------------------------------------------------ ângulo ao longo do vídeo, um traço por lado
// linhas: [{lado: "D" | "E" | "G", serie}] (NaN ou null = sem dado); fps; aoClicar(t) leva o vídeo ao momento
const COR_TRACO = { D: "var(--cor-d)", E: "var(--cor-e)", G: "var(--ink)" };
const NOME_TRACO = { D: "dir.", E: "esq.", G: "" };
// cada linha: {lado, serie} e, se quiser, a cor e o nome próprios (como as articulações de um dedo)
const corDe = l => l.cor || COR_TRACO[l.lado] || COR_TRACO.G;
const nomeDe = l => l.nome ?? NOME_TRACO[l.lado] ?? "";
export function seriesLados(linhas, fps, { altura = 190, aoClicar = null, unid = "°", nome = "" } = {}) {
  return w => {
    const n = Math.max(0, ...linhas.map(l => l.serie.length));
    let lo = Infinity, hi = -Infinity;
    for (const l of linhas) for (const v of l.serie) if (v !== null && Number.isFinite(v)) { if (v < lo) lo = v; if (v > hi) hi = v; }
    if (!Number.isFinite(lo)) return { svg: `<p class="nota">Sem dados para o gráfico.</p>` };
    const minimo = unid === "°" ? 10 : 0;            // 1° de ruído não pode parecer um movimento grande
    if (hi - lo < minimo) { const c = (hi + lo) / 2; lo = c - minimo / 2; hi = c + minimo / 2; }
    if (lo > 0 && lo < (hi - lo) * 0.6) lo = 0;       // mostra o zero quando está perto
    if (hi < 0 && -hi < (hi - lo) * 0.6) hi = 0;
    const pad = (hi - lo) * 0.08 || 2; lo -= pad; hi += pad;
    const dois = linhas.length > 1;
    const un = unid === "°" ? "°" : ` ${unid}`;
    const m = { e: 42, d: dois ? 40 : 12, t: 12, b: 28 };
    const T = Math.max(1 / fps, (n - 1) / fps);
    const X = escala(0, T, m.e, w - m.d), Y = escala(lo, hi, altura - m.b, m.t);
    let g = "";
    for (const v of marcas(lo, hi, 4)) g += `<line x1="${m.e}" x2="${w - m.d}" y1="${Y(v)}" y2="${Y(v)}" stroke="var(--grade)"/><text x="${m.e - 6}" y="${Y(v) + 4}" text-anchor="end" class="gt">${f(v, Number.isInteger(v) ? 0 : 1)}${un}</text>`;
    if (lo < 0 && hi > 0) g += `<line x1="${m.e}" x2="${w - m.d}" y1="${Y(0)}" y2="${Y(0)}" stroke="var(--ink2)" stroke-opacity=".55"/>`;
    for (const v of marcas(0, T, Math.max(2, Math.floor(w / 90)))) g += `<text x="${X(v)}" y="${altura - 9}" text-anchor="middle" class="gt">${f(v, 1)} s</text>`;
    const fins = [];
    for (const l of linhas) {
      let d = "", ab = false, ult = null;
      for (let i = 0; i < l.serie.length; i++) {
        const v = l.serie[i];
        if (v === null || !Number.isFinite(v)) { ab = false; continue; }
        d += `${ab ? "L" : "M"}${X(i / fps).toFixed(1)},${Y(v).toFixed(1)}`; ab = true; ult = [i, v];
      }
      if (d) g += `<path d="${d}" fill="none" stroke="${corDe(l)}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`;
      if (ult && dois) fins.push({ nome: nomeDe(l), x: X(ult[0] / fps), y: Y(ult[1]) });
    }
    if (dois) {   // nome de cada lado na ponta da linha, sem sobrepor
      fins.sort((a, b) => a.y - b.y);
      for (let k = 1; k < fins.length; k++) if (fins[k].y - fins[k - 1].y < 14) fins[k].y = fins[k - 1].y + 14;
      for (const p of fins) g += `<text x="${p.x + 6}" y="${p.y + 4}" class="gt gb">${esc(p.nome)}</text>`;
    }
    g += `<line class="agora" x1="0" x2="0" y1="${m.t}" y2="${altura - m.b}" stroke="var(--ink)" stroke-opacity=".6" stroke-width="1.5" opacity="0"/>`;
    g += `<line class="mira" x1="0" x2="0" y1="${m.t}" y2="${altura - m.b}" stroke="var(--ink2)" stroke-dasharray="3 3" opacity="0"/>`;
    const tDe = x => (x - m.e) / ((w - m.e - m.d) || 1) * T;
    return {
      svg: `<svg width="${w}" height="${altura}" viewBox="0 0 ${w} ${altura}" role="img" aria-label="${esc(nome)} ao longo do vídeo">${g}</svg>`,
      aoMover(x) {
        const i = Math.round(tDe(x) * fps);
        if (i < 0 || i >= n) return null;
        const itens = linhas.map(l => { const v = l.serie[i]; return v === null || !Number.isFinite(v) ? null : `${nomeDe(l) ? `<span class="pt" style="--c:${corDe(l)}"></span>${esc(nomeDe(l))} ` : ""}<b>${esc(f(v, 1))}${un}</b>`; }).filter(Boolean);
        return { x: X(i / fps), html: `<b>${f(i / fps, 2)} s</b>${itens.length ? `<br>${itens.join(" · ")}` : ""}` };
      },
      aoClicar: aoClicar ? x => { const t = tDe(x); if (t >= 0 && t <= T) aoClicar(t); } : null,
      xDe: t => (t >= 0 && t <= T ? X(t) : NaN),
    };
  };
}

// ------------------------------------------------------------------ evolução entre sessões
// g: {nome, unid, limite: [valor, texto] | null, series: {D: [[si, valor]], ...}}; datas: ["dd/mm/aaaa", ...]
export function evolucaoSVG(g, datas, { altura = 230 } = {}) {
  return w => {
    const lados = Object.keys(g.series);
    const vals = lados.flatMap(l => g.series[l].map(p => p[1])).filter(Number.isFinite);
    if (g.limite) vals.push(g.limite[0]);
    if (!vals.length) return { svg: "" };
    let lo = Math.min(...vals), hi = Math.max(...vals);
    const pad = (hi - lo) * 0.15 || Math.abs(hi) * 0.1 || 1; lo -= pad; hi += pad;
    const m = { e: 46, d: lados.length > 1 ? 78 : 22, t: 16, b: 34 };
    const nD = datas.length;
    const X = i => (nD === 1 ? (m.e + w - m.d) / 2 : m.e + i * (w - m.e - m.d) / (nD - 1)), Y = escala(lo, hi, altura - m.b, m.t);
    let s = "";
    for (const v of marcas(lo, hi, 4)) s += `<line x1="${m.e}" x2="${w - m.d}" y1="${Y(v)}" y2="${Y(v)}" stroke="var(--grade)"/><text x="${m.e - 6}" y="${Y(v) + 4}" text-anchor="end" class="gt">${f(v, 1)}</text>`;
    const cada = Math.max(1, Math.ceil(nD / Math.max(2, Math.floor((w - m.e - m.d) / 70))));
    datas.forEach((d, i) => { if (i % cada === 0 || i === nD - 1) s += `<text x="${X(i)}" y="${altura - 12}" text-anchor="middle" class="gt">${esc(d.slice(0, 5))}</text>`; });
    if (g.limite) s += `<line x1="${m.e}" x2="${w - m.d}" y1="${Y(g.limite[0])}" y2="${Y(g.limite[0])}" stroke="var(--ink2)" stroke-dasharray="5 4"/><text x="${m.e + 4}" y="${Y(g.limite[0]) - 5}" class="gt">${esc(g.limite[1])}</text>`;
    const fins = [];
    for (const l of lados) {
      const pts = g.series[l].filter(p => Number.isFinite(p[1]));
      if (!pts.length) continue;
      s += `<path d="${pts.map((p, k) => `${k ? "L" : "M"}${X(p[0]).toFixed(1)},${Y(p[1]).toFixed(1)}`).join("")}" fill="none" stroke="${COR_LADO[l]}" stroke-width="2"/>`;
      for (const p of pts) s += `<circle cx="${X(p[0])}" cy="${Y(p[1])}" r="4.5" fill="${COR_LADO[l]}" stroke="var(--fundo-g)" stroke-width="2"/>`;
      const u = pts[pts.length - 1];
      fins.push({ l, x: X(u[0]), y: Y(u[1]) });
    }
    if (lados.length > 1) {   // nome de cada lado na ponta da linha, sem sobrepor
      fins.sort((a, b) => a.y - b.y);
      for (let k = 1; k < fins.length; k++) if (fins[k].y - fins[k - 1].y < 14) fins[k].y = fins[k - 1].y + 14;
      for (const p of fins) s += `<text x="${p.x + 8}" y="${p.y + 4}" class="gt gb">${NOME_L[p.l]}</text>`;
    }
    s += `<line class="mira" x1="0" x2="0" y1="${m.t}" y2="${altura - m.b}" stroke="var(--ink2)" stroke-dasharray="3 3" opacity="0"/>`;
    const un = g.unid === "°" || g.unid === "%" ? g.unid : (g.unid ? ` ${g.unid}` : "");
    return {
      svg: `<svg width="${w}" height="${altura}" viewBox="0 0 ${w} ${altura}" role="img" aria-label="${esc(g.nome)} por sessão">${s}</svg>`,
      aoMover(x) {
        let melhor = 0;
        for (let i = 1; i < nD; i++) if (Math.abs(X(i) - x) < Math.abs(X(melhor) - x)) melhor = i;
        const itens = lados.map(l => { const p = g.series[l].find(p => p[0] === melhor); return p ? `<span class="pt" style="--c:${COR_LADO[l]}"></span>${NOME_L[l]}: <b>${esc(f(p[1], 1))}${esc(un)}</b>` : null; }).filter(Boolean);
        if (!itens.length) return null;
        return { x: X(melhor), html: `<b>${esc(datas[melhor])}</b><br>${itens.join("<br>")}` };
      },
    };
  };
}

// barra de um medidor ao vivo: faixas coloridas e o valor atual
export function medidor(v, fx, { min = 0, max = null } = {}) {
  const top = max ?? (fx ? Math.max(fx[0], fx[1]) * 1.6 : 90);
  const pos = x => Math.max(0, Math.min(100, 100 * (x - min) / ((top - min) || 1)));
  let fundo = "var(--trilho)";
  if (fx) {
    const [a, b] = fx, pa = pos(Math.min(a, b)), pb = pos(Math.max(a, b));
    fundo = a <= b ? `linear-gradient(90deg, var(--ok-f) 0 ${pa}%, var(--at-f) ${pa}% ${pb}%, var(--al-f) ${pb}% 100%)`
      : `linear-gradient(90deg, var(--al-f) 0 ${pa}%, var(--at-f) ${pa}% ${pb}%, var(--ok-f) ${pb}% 100%)`;
  }
  return `<div class="medidor" style="background:${fundo}">${Number.isFinite(v) ? `<i style="left:${pos(Math.abs(v))}%"></i>` : ""}</div>`;
}

// ------------------------------------------------------------------ ciclo da marcha e da corrida
const COR_C = { D: "var(--cor-d)", E: "var(--cor-e)" };
const NOME_C = { D: "dir.", E: "esq." };
const LADO_C = { D: "direito", E: "esquerdo" };
// curva média (± desvio entre ciclos) de uma variável de 0 a 100% do ciclo, um traço por lado, com a retirada do pé
// (fim do apoio) de cada lado. refs: [{pct, valor, nome}] (referências por fase, desenhadas como losangos)
export function curvaCiclo(curvas, v, { altura = 200, refs = null, unid = "°", nome = "", rotuloRef = "referência" } = {}) {
  return w => {
    const lados = ["D", "E"].filter(l => curvas?.[l]?.[v]?.m?.some(x => x !== null && x !== undefined));
    if (!lados.length) return { svg: `<p class="nota">Sem dados para a curva.</p>` };
    let lo = Infinity, hi = -Infinity;
    const num = x => (x === null || x === undefined ? NaN : x);
    for (const l of lados) {
      const { m, dp } = curvas[l][v];
      m.forEach((x, k) => { const a = num(x), s = Number.isFinite(num(dp?.[k])) ? dp[k] : 0; if (Number.isFinite(a)) { lo = Math.min(lo, a - s); hi = Math.max(hi, a + s); } });
    }
    for (const r of refs || []) if (Number.isFinite(r.valor)) { lo = Math.min(lo, r.valor); hi = Math.max(hi, r.valor); }
    const minimo = unid === "°" ? 10 : 2;
    if (hi - lo < minimo) { const c = (hi + lo) / 2; lo = c - minimo / 2; hi = c + minimo / 2; }
    const pad = (hi - lo) * 0.08; lo -= pad; hi += pad;
    const un = unid === "°" ? "°" : (unid ? ` ${unid}` : "");
    const m = { e: 44, d: 34, t: 10, b: 30 };
    const X = escala(0, 100, m.e, w - m.d), Y = escala(lo, hi, altura - m.b, m.t);
    let g = "";
    for (const val of marcas(lo, hi, 4)) g += `<line x1="${m.e}" x2="${w - m.d}" y1="${Y(val)}" y2="${Y(val)}" stroke="var(--grade)"/><text x="${m.e - 6}" y="${Y(val) + 4}" text-anchor="end" class="gt">${f(val, Number.isInteger(val) ? 0 : 1)}${unid === "°" ? "°" : ""}</text>`;
    if (lo < 0 && hi > 0) g += `<line x1="${m.e}" x2="${w - m.d}" y1="${Y(0)}" y2="${Y(0)}" stroke="var(--ink2)" stroke-opacity=".55"/>`;
    for (const p of [0, 20, 40, 60, 80, 100]) g += `<text x="${X(p)}" y="${altura - 10}" text-anchor="middle" class="gt">${p}%</text>`;
    // retirada do pé de cada lado: o apoio fica à esquerda da linha, o balanço à direita
    for (const l of lados) {
      const to = curvas[l].to_pct;
      if (!Number.isFinite(to)) continue;
      g += `<line x1="${X(to)}" x2="${X(to)}" y1="${m.t}" y2="${altura - m.b}" stroke="${COR_C[l]}" stroke-dasharray="4 4" stroke-opacity=".8"/>`;
    }
    // faixas (média ± desvio) e médias
    const fins = [];
    for (const l of lados) {
      const { m: me, dp } = curvas[l][v];
      if (dp && dp.some(x => Number.isFinite(num(x)))) {
        const up = [], dn = [];
        me.forEach((x, k) => { const a = num(x), s = num(dp[k]); if (Number.isFinite(a) && Number.isFinite(s)) { up.push(`${X(k).toFixed(1)},${Y(a + s).toFixed(1)}`); dn.unshift(`${X(k).toFixed(1)},${Y(a - s).toFixed(1)}`); } });
        if (up.length > 1) g += `<polygon points="${up.join(" ")} ${dn.join(" ")}" fill="${COR_C[l]}" fill-opacity=".15" stroke="none"/>`;
      }
      let d = "", ab = false, ult = null;
      me.forEach((x, k) => { const a = num(x); if (!Number.isFinite(a)) { ab = false; return; } d += `${ab ? "L" : "M"}${X(k).toFixed(1)},${Y(a).toFixed(1)}`; ab = true; ult = a; });
      if (d) g += `<path d="${d}" fill="none" stroke="${COR_C[l]}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`;
      if (ult !== null) fins.push({ l, y: Y(ult) });
    }
    if (lados.length > 1) {
      fins.sort((a, b) => a.y - b.y);
      for (let k = 1; k < fins.length; k++) if (fins[k].y - fins[k - 1].y < 14) fins[k].y = fins[k - 1].y + 14;
    }
    for (const p of fins) g += `<text x="${w - m.d + 4}" y="${p.y + 4}" class="gt gb">${NOME_C[p.l]}</text>`;
    // referências por fase
    for (const r of refs || []) {
      if (!Number.isFinite(r.valor)) continue;
      const cx = X(r.pct), cy = Y(r.valor), s = 5;
      g += `<path d="M${cx},${cy - s}L${cx + s},${cy}L${cx},${cy + s}L${cx - s},${cy}Z" fill="var(--sup)" stroke="var(--ink)" stroke-width="1.5"/>`;
    }
    g += `<line class="mira" x1="0" x2="0" y1="${m.t}" y2="${altura - m.b}" stroke="var(--ink2)" stroke-dasharray="3 3" opacity="0"/>`;
    const pctDe = x => Math.round((x - m.e) / ((w - m.e - m.d) || 1) * 100);
    return {
      svg: `<svg width="${w}" height="${altura}" viewBox="0 0 ${w} ${altura}" role="img" aria-label="${esc(nome)}: média do ciclo, de 0 a 100%">${g}</svg>`,
      aoMover(x) {
        const k = pctDe(x);
        if (k < 0 || k > 100) return null;
        const itens = lados.map(l => {
          const a = num(curvas[l][v].m[k]), s = num(curvas[l][v].dp?.[k]);
          if (!Number.isFinite(a)) return null;
          const fase = Number.isFinite(curvas[l].to_pct) ? (k < curvas[l].to_pct ? "apoio" : "balanço") : "";
          return `<span class="pt" style="--c:${COR_C[l]}"></span>${NOME_C[l]} <b>${esc(f(a, 1))}${esc(un)}</b>${Number.isFinite(s) ? ` ± ${esc(f(s, 1))}` : ""}${fase ? ` <small>(${fase})</small>` : ""}`;
        }).filter(Boolean);
        const r = (refs || []).find(r => Math.abs(r.pct - k) <= 2);
        if (r) itens.push(`◇ ${esc(rotuloRef)}: <b>${esc(f(r.valor, 0))}${esc(un)}</b> <small>(${esc(r.nome)})</small>`);
        return { x: X(k), html: `<b>${k}% do ciclo</b>${itens.length ? `<br>${itens.join("<br>")}` : ""}` };
      },
    };
  };
}

// fases do ciclo de cada lado numa barra de 0 a 100%: apoio (cheio) e balanço (vazio); na marcha, os dois períodos
// de duplo apoio (mais escuros). fases: ciclo.curvas (to_pct, oto_pct, oic_pct)
export function barrasFases(curvas, { marcha = true, altura = null } = {}) {
  return w => {
    const lados = ["D", "E"].filter(l => Number.isFinite(curvas?.[l]?.to_pct));
    if (!lados.length) return { svg: "" };
    const lin = 30, m = { e: 64, d: 12, t: 6, b: 26 };
    const H = altura || m.t + lados.length * lin + m.b;
    const X = escala(0, 100, m.e, w - m.d);
    let g = "";
    lados.forEach((l, k) => {
      const c = curvas[l], y = m.t + k * lin + 4, h = lin - 10;
      g += `<text x="${m.e - 8}" y="${y + h / 2 + 4}" text-anchor="end" class="gt gb">${LADO_C[l]}</text>`;
      g += `<rect x="${X(0)}" y="${y}" width="${X(100) - X(0)}" height="${h}" rx="4" fill="none" stroke="${COR_C[l]}" stroke-width="1.5"/>`;
      g += `<rect x="${X(0)}" y="${y}" width="${X(c.to_pct) - X(0)}" height="${h}" rx="4" fill="${COR_C[l]}" fill-opacity=".55"/>`;
      if (marcha && Number.isFinite(c.oto_pct) && Number.isFinite(c.oic_pct) && c.oic_pct < c.to_pct) {
        g += `<rect x="${X(0)}" y="${y}" width="${X(c.oto_pct) - X(0)}" height="${h}" rx="4" fill="${COR_C[l]}"/>`;
        g += `<rect x="${X(c.oic_pct)}" y="${y}" width="${X(c.to_pct) - X(c.oic_pct)}" height="${h}" fill="${COR_C[l]}"/>`;
      }
      const meioA = (X(0) + X(c.to_pct)) / 2, meioB = (X(c.to_pct) + X(100)) / 2;
      if (X(c.to_pct) - X(0) > 70) g += `<text x="${meioA}" y="${y + h / 2 + 4}" text-anchor="middle" class="gt gb" style="fill:var(--ink)">apoio ${f(c.to_pct, 0)}%</text>`;
      if (X(100) - X(c.to_pct) > 70) g += `<text x="${meioB}" y="${y + h / 2 + 4}" text-anchor="middle" class="gt">balanço ${f(100 - c.to_pct, 0)}%</text>`;
    });
    for (const p of [0, 20, 40, 60, 80, 100]) g += `<text x="${X(p)}" y="${H - 8}" text-anchor="middle" class="gt">${p}%</text>`;
    return { svg: `<svg width="${w}" height="${H}" viewBox="0 0 ${w} ${H}" role="img" aria-label="Fases do ciclo: apoio e balanço de cada lado">${g}</svg>` };
  };
}

// linha do tempo dos apoios no vídeo (uma faixa por lado), com o momento atual; tocar leva o vídeo ao momento.
// apoios: {E: [[ini, fim]], D: [...]} em quadros
export function linhaApoios(apoios, n, fps, { aoClicar = null } = {}) {
  return w => {
    const lados = ["D", "E"].filter(l => apoios?.[l]?.length);
    if (!lados.length || !n) return { svg: "" };
    const lin = 22, m = { e: 64, d: 10, t: 4, b: 22 };
    const H = m.t + lados.length * lin + m.b, T = Math.max(1 / fps, (n - 1) / fps);
    const X = escala(0, T, m.e, w - m.d);
    let g = "";
    lados.forEach((l, k) => {
      const y = m.t + k * lin + 3, h = lin - 8;
      g += `<text x="${m.e - 8}" y="${y + h / 2 + 4}" text-anchor="end" class="gt gb">${LADO_C[l]}</text>`;
      g += `<rect x="${m.e}" y="${y + h / 2 - 1}" width="${w - m.e - m.d}" height="2" fill="var(--grade)"/>`;
      for (const [a, b] of apoios[l]) g += `<rect x="${X(a / fps).toFixed(1)}" y="${y}" width="${Math.max(1.5, X((b + 1) / fps) - X(a / fps)).toFixed(1)}" height="${h}" rx="3" fill="${COR_C[l]}" fill-opacity=".8"/>`;
    });
    for (const v of marcas(0, T, Math.max(2, Math.floor(w / 90)))) g += `<text x="${X(v)}" y="${H - 6}" text-anchor="middle" class="gt">${f(v, 1)} s</text>`;
    g += `<line class="agora" x1="0" x2="0" y1="${m.t}" y2="${H - m.b}" stroke="var(--ink)" stroke-width="2" opacity="0"/>`;
    g += `<line class="mira" x1="0" x2="0" y1="${m.t}" y2="${H - m.b}" stroke="var(--ink2)" stroke-dasharray="3 3" opacity="0"/>`;
    const tDe = x => (x - m.e) / ((w - m.e - m.d) || 1) * T;
    return {
      svg: `<svg width="${w}" height="${H}" viewBox="0 0 ${w} ${H}" role="img" aria-label="Apoios de cada pé ao longo do vídeo">${g}</svg>`,
      aoMover(x) {
        const t = tDe(x), i = Math.round(t * fps);
        if (t < 0 || t > T) return null;
        const em = lados.filter(l => apoios[l].some(([a, b]) => i >= a && i <= b));
        return { x: X(t), html: `<b>${f(t, 2)} s</b><br>${em.length ? `apoio ${em.map(l => LADO_C[l]).join(" e ")}` : "sem apoio (voo ou fora do ciclo)"}` };
      },
      aoClicar: aoClicar ? x => { const t = tDe(x); if (t >= 0 && t <= T) aoClicar(t); } : null,
      xDe: t => (t >= 0 && t <= T ? X(t) : NaN),
    };
  };
}
