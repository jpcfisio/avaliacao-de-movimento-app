// Pacientes: lista (com estado vazio), cadastro com consentimento (LGPD) e página do paciente com as sessões.
import { esc, $, $$, hoje, agora, dataBR, horaBR, avisar } from "../util.js";
import * as db from "../db.js";
import { abre, descPaciente, resumoRec, stRec, iconeRec, nomeRec, sessoes } from "./comum.js";
import { listar as listarBaterias } from "../motor/bateria.js";
import { avisoBaseAntiga } from "./conta.js";

const ILUSTRA = `<svg viewBox="0 0 420 380" role="img" aria-label="Celular filmando uma descida do degrau com o esqueleto e o ângulo do joelho marcados">
  <defs><linearGradient id="ceu" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#34482f"/><stop offset="1" stop-color="#1d2a1c"/></linearGradient>
  <linearGradient id="caixa" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#d9cdb3"/><stop offset="1" stop-color="#bfae8c"/></linearGradient></defs>
  <ellipse cx="214" cy="356" rx="150" ry="14" fill="#000" opacity=".22"/>
  <rect x="92" y="18" width="244" height="340" rx="34" fill="#0d120d"/>
  <rect x="104" y="30" width="220" height="316" rx="24" fill="url(#ceu)"/>
  <rect x="104" y="268" width="220" height="78" fill="#3b4f35"/>
  <path d="M104 268h220" stroke="#56704d" stroke-width="2"/>
  <rect x="150" y="226" width="96" height="44" rx="4" fill="url(#caixa)"/><rect x="150" y="226" width="96" height="8" rx="3" fill="#efe6d2"/>
  <rect x="246" y="230" width="10" height="40" fill="#9c8b6b"/>
  <g stroke-linecap="round" stroke-linejoin="round" fill="none">
    <path d="M206 92 L212 150" stroke="#F4F0E6" stroke-width="7"/>
    <path d="M192 104 L206 92 L226 100" stroke="#F4F0E6" stroke-width="6"/>
    <path d="M192 104 L184 128 L200 146" stroke="#EC5A2B" stroke-width="6"/>
    <path d="M226 100 L236 124 L220 146" stroke="#257de0" stroke-width="6"/>
    <path d="M200 152 L224 150" stroke="#F4F0E6" stroke-width="7"/>
    <path d="M200 152 L214 190 L196 226" stroke="#EC5A2B" stroke-width="7"/>
    <path d="M196 226 L178 228" stroke="#EC5A2B" stroke-width="6"/>
    <path d="M224 150 L262 186 L268 250 L282 262" stroke="#257de0" stroke-width="7"/>
  </g>
  <circle cx="204" cy="70" r="15" fill="#F4F0E6"/>
  <g fill="#F4F0E6" stroke="#0d120d" stroke-width="2.5"><circle cx="192" cy="104" r="5"/><circle cx="226" cy="100" r="5"/><circle cx="200" cy="152" r="5"/><circle cx="224" cy="150" r="5"/><circle cx="214" cy="190" r="5.5"/><circle cx="262" cy="186" r="5"/><circle cx="196" cy="226" r="5"/><circle cx="268" cy="250" r="5"/></g>
  <path d="M214 172 A18 18 0 0 1 228 196" fill="none" stroke="#ffd24a" stroke-width="4"/>
  <rect x="232" y="164" width="74" height="28" rx="14" fill="#C98A00"/><text x="269" y="183" text-anchor="middle" font-family="Archivo,sans-serif" font-weight="700" font-size="15" fill="#fff">12°</text>
  <rect x="116" y="44" width="92" height="26" rx="13" fill="#D23B3B"/><circle cx="131" cy="57" r="5" fill="#fff"/><text x="140" y="62" font-family="Archivo,sans-serif" font-weight="700" font-size="13" fill="#fff">gravando</text>
  <g transform="translate(250 286)"><rect width="150" height="78" rx="14" fill="#F4F0E6"/><text x="14" y="24" font-family="Archivo,sans-serif" font-size="12.5" fill="#283727">Valgo do joelho</text>
    <rect x="14" y="36" width="122" height="10" rx="5" fill="#E3F3E3"/><rect x="56" y="36" width="40" height="10" fill="#FFF1CC"/><rect x="96" y="36" width="40" height="10" rx="5" fill="#FBE0E0"/>
    <rect x="70" y="31" width="4" height="20" rx="2" fill="#283727"/><text x="14" y="68" font-family="Archivo,sans-serif" font-weight="800" font-size="17" fill="#283727">atenção · 12°</text></g>
  <g transform="translate(18 214)"><rect width="128" height="70" rx="14" fill="#EC5A2B"/><text x="14" y="28" font-family="Archivo,sans-serif" font-size="12.5" fill="#fff">repetições</text><text x="14" y="58" font-family="Archivo,sans-serif" font-weight="800" font-size="28" fill="#fff">3 de 5</text></g>
</svg>`;

// ------------------------------------------------------------------ início
export async function inicio(el, p, q) {
  const ps = await db.pacientes();
  if (!ps.length) {
    el.innerHTML = `<div class="band antigos-faixa" id="antigos"></div><section class="band abre"><div class="miolo inicio-vazio"><div>
      <h1>Avaliação de movimento por vídeo</h1>
      <p>Filme o paciente ao vivo ou envie um vídeo. O app marca os pontos do corpo, mede ângulos, tempos e simetria, e gera o laudo com o raciocínio clínico, a devolutiva e a evolução. Tudo fica na sua conta: neste aparelho e na nuvem.</p>
      <ol class="passos"><li>Cadastre o paciente, com o consentimento para filmar.</li><li>Escolha o teste: câmera ao vivo, vídeo do celular ou medidas de fita e dinamômetro.</li><li>Abra o laudo, a devolutiva e, nas sessões seguintes, a evolução.</li></ol>
      <div class="botoes"><a class="botao prim" href="#/paciente/novo">Cadastrar paciente</a><button class="sec" id="exemplo">Ver um exemplo pronto</button></div>
      </div>${ILUSTRA}</div></section>
      <section class="band"><div class="miolo"><div class="cartoes">
        <a class="card" href="#/biblioteca"><h3>Biblioteca dos testes</h3><p class="meta">Como filmar, execução, biomecânica, critérios, armadilhas e perguntas de estudo de cada teste.</p></a>
        <a class="card" href="#/avaliar"><h3>Testes disponíveis</h3><p class="meta">10 testes por vídeo, 11 testes medidos e 5 baterias de critérios de retorno e triagem.</p></a>
        <a class="card" href="#/livre"><h3>Avaliação livre</h3><p class="meta">Qualquer movimento, em qualquer posição: o app reconhece o movimento e mede a amplitude com o goniômetro na tela, ao vivo ou no vídeo. Goniômetro em foto e comparação de dois vídeos.</p></a>
        <a class="card" href="#/ajustes"><h3>Seus dados no laudo</h3><p class="meta">Nome, registro profissional e serviço para assinar os documentos. Backup em arquivo.</p></a>
      </div></div></section>`;
    $("#exemplo", el).onclick = async () => {
      $("#exemplo", el).disabled = true;
      try { const { carregarExemplo } = await import("../exemplo.js"); const id = await carregarExemplo(); location.hash = `#/paciente/${id}`; }
      catch (e) { console.error(e); avisar(`Não consegui carregar o exemplo: ${e.message}`, "erro"); $("#exemplo", el).disabled = false; }
    };
    avisoBaseAntiga($("#antigos", el));
    return;
  }
  const avs = await db.avaliacoes();
  const ult = new Map(), cont = new Map();
  for (const a of avs) { cont.set(a.paciente, (cont.get(a.paciente) || 0) + 1); if (!ult.has(a.paciente) || a.data > ult.get(a.paciente)) ult.set(a.paciente, a.data); }
  el.innerHTML = `${abre({ titulo: "Pacientes", sub: `${ps.length} paciente${ps.length > 1 ? "s" : ""} · ${avs.length} ${avs.length === 1 ? "avaliação" : "avaliações"}`,
    acoes: `<a class="botao prim" href="#/paciente/novo">Novo paciente</a><a class="botao sec" href="#/avaliar">Nova avaliação</a>` })}
    <div class="band antigos-faixa" id="antigos"></div><section class="band"><div class="miolo"><div class="campo busca"><label for="busca">Buscar</label><input id="busca" type="search" placeholder="Nome, esporte ou queixa" autocomplete="off"></div>
    <div class="cartoes" id="lista"></div></div></section>`;
  const desenhar = filtro => {
    const t = (filtro || "").toLowerCase();
    const vis = ps.filter(p => !t || [p.nome, p.esporte, p.queixa].some(x => String(x || "").toLowerCase().includes(t)));
    $("#lista", el).innerHTML = vis.length ? vis.map(p => `<a class="card" href="#/paciente/${esc(p.id)}"><h3>${esc(p.nome)}</h3><p class="meta">${descPaciente(p) || "&nbsp;"}</p>
      <div class="rod"><span class="etq">${cont.get(p.id) || 0} avaliações</span>${ult.get(p.id) ? `<span class="etq">última: ${dataBR(ult.get(p.id))}</span>` : ""}${p.exemplo ? `<span class="etq">exemplo</span>` : ""}</div></a>`).join("")
      : `<p>Nenhum paciente encontrado.</p>`;
  };
  desenhar("");
  $("#busca", el).oninput = e => desenhar(e.target.value);
  avisoBaseAntiga($("#antigos", el));
}

// ------------------------------------------------------------------ cadastro
export async function formulario(el, p) {
  const x = p.id ? await db.paciente(p.id) : {};
  if (p.id && !x) throw new Error("paciente não encontrado");
  const op = (v, t, atual) => `<option value="${esc(v)}" ${String(atual ?? "") === v ? "selected" : ""}>${esc(t)}</option>`;
  el.innerHTML = `${abre({ titulo: p.id ? "Editar paciente" : "Novo paciente", volta: p.id ? [`#/paciente/${p.id}`, x.nome] : ["#/", "Pacientes"] })}
  <section class="band"><div class="miolo"><form id="f" class="grade-form" novalidate>
    <div class="grade2">
      <div class="campo"><label for="nome">Nome</label><input id="nome" required autocomplete="off" value="${esc(x.nome || "")}"></div>
      <div class="campo"><label for="nascimento">Data de nascimento</label><input id="nascimento" type="date" value="${esc(x.nascimento || "")}"></div>
      <div class="campo"><label for="sexo">Sexo</label><select id="sexo">${op("", "Não informado", x.sexo)}${op("feminino", "Feminino", x.sexo)}${op("masculino", "Masculino", x.sexo)}${op("outro", "Outro", x.sexo)}</select></div>
      <div class="campo"><label for="altura">Altura (cm)</label><input id="altura" type="number" inputmode="decimal" min="50" max="250" step="0.5" value="${esc(x.altura ?? "")}"><small>Calibra as medidas em cm no vídeo.</small></div>
      <div class="campo"><label for="massa">Massa (kg)</label><input id="massa" type="number" inputmode="decimal" min="10" max="300" step="0.1" value="${esc(x.massa ?? "")}"></div>
      <div class="campo"><label for="esporte">Esporte ou atividade</label><input id="esporte" autocomplete="off" value="${esc(x.esporte || "")}"></div>
      <div class="campo"><label for="dominante">Lado dominante</label><select id="dominante">${op("", "Não informado", x.dominante)}${op("direita", "Direito", x.dominante)}${op("esquerda", "Esquerdo", x.dominante)}</select></div>
      <div class="campo"><label for="acometido">Lado acometido</label><select id="acometido">${op("", "Nenhum / não se aplica", x.acometido)}${op("direita", "Direito", x.acometido)}${op("esquerda", "Esquerdo", x.acometido)}</select><small>Usado no LSI e nas baterias de retorno.</small></div>
    </div>
    <div class="campo"><label for="queixa">Queixa ou objetivo</label><input id="queixa" autocomplete="off" value="${esc(x.queixa || "")}" placeholder="Ex.: dor anterior no joelho ao correr; pós-operatório de LCA (7 meses)"></div>
    <div class="campo"><label for="obs">Observações</label><textarea id="obs">${esc(x.obs || "")}</textarea></div>
    <fieldset><legend>Consentimento (LGPD)</legend>
      <label class="check"><input type="checkbox" id="c_video" ${x.consentimento?.video ? "checked" : ""}><span>O paciente (ou responsável) autorizou filmar e guardar os vídeos, as imagens e as medidas para a avaliação (neste aparelho e na nuvem da conta do profissional).</span></label>
      <label class="check"><input type="checkbox" id="c_imagens" ${x.consentimento?.imagens ? "checked" : ""}><span>Autorizou usar imagens com o rosto desfocado em materiais para o treinador e de ensino.</span></label>
      <p class="lgpd">${x.consentimento?.data ? `Registrado em ${dataBR(x.consentimento.data)}. ` : ""}Vídeo e medidas do paciente são dados de saúde: ficam neste aparelho e na nuvem da sua conta (servidor em São Paulo), visíveis só para você, e saem apenas pelo backup ou pelos documentos que você imprimir ou enviar.</p>
    </fieldset>
    <div class="botoes"><button class="prim" type="submit">Salvar</button><a class="botao" href="${p.id ? `#/paciente/${esc(p.id)}` : "#/"}">Cancelar</a>
      ${p.id ? `<button type="button" class="perigo" id="apagar">Apagar paciente</button>` : ""}</div>
  </form></div></section>`;
  const v = id => $(`#${id}`, el).value.trim();
  const n = id => { const t = v(id).replace(",", "."); return t ? Number(t) : null; };
  $("#f", el).onsubmit = async ev => {
    ev.preventDefault();
    if (!v("nome")) { avisar("Informe o nome.", "erro"); $("#nome", el).focus(); return; }
    const cv = $("#c_video", el).checked, ci = $("#c_imagens", el).checked;
    const cons = { video: cv, imagens: ci, data: (cv || ci) ? (x.consentimento?.data && x.consentimento.video === cv && x.consentimento.imagens === ci ? x.consentimento.data : hoje()) : null };
    const novo = await db.salvarPaciente({ ...x, nome: v("nome"), nascimento: v("nascimento") || null, sexo: v("sexo") || null, altura: n("altura"), massa: n("massa"),
      esporte: v("esporte"), dominante: v("dominante") || null, acometido: v("acometido") || null, queixa: v("queixa"), obs: v("obs"), consentimento: cons });
    avisar("Paciente salvo.");
    location.hash = `#/paciente/${novo.id}`;
  };
  if (p.id) $("#apagar", el).onclick = async () => {
    if (!confirm(`Apagar ${x.nome} e todas as avaliações e vídeos? Não dá para desfazer.`)) return;
    await db.apagarPaciente(p.id);
    avisar("Paciente apagado.");
    location.hash = "#/";
  };
  $("#nome", el).focus();
}

// ------------------------------------------------------------------ página do paciente
export async function pagina(el, p) {
  const x = await db.paciente(p.id);
  if (!x) throw new Error("paciente não encontrado");
  const recs = await db.avaliacoes(p.id);
  const ss = sessoes(recs);
  const datas = new Set(recs.map(r => r.data));
  const bats = Object.entries(listarBaterias());
  el.innerHTML = `${abre({ titulo: x.nome, sub: descPaciente(x) || "Sem dados adicionais", volta: ["#/", "Pacientes"],
    acoes: `<a class="botao prim" href="#/avaliar?p=${esc(x.id)}">Nova avaliação</a><a class="botao sec" href="#/condicao?p=${esc(x.id)}">Avaliação por condição</a><a class="botao sec" href="#/livre?p=${esc(x.id)}">Avaliação livre</a>${recs.length ? `<a class="botao sec" href="#/evolucao/${esc(x.id)}">Evolução</a>` : ""}<a class="botao sec" href="#/paciente/${esc(x.id)}/editar">Editar</a>` })}
  <section class="band"><div class="miolo">
    ${!x.consentimento?.video ? `<div class="info-caixa so-tela"><b>Consentimento não registrado.</b> Antes de filmar, registre a autorização do paciente em <a href="#/paciente/${esc(x.id)}/editar">Editar</a>.</div>` : ""}
    ${x.exemplo ? `<div class="info-caixa so-tela"><b>Paciente de exemplo.</b> Dados gerados para mostrar o laudo, a devolutiva e a evolução; não é uma pessoa real.</div>` : ""}
    <h2>Sessões</h2>
    ${ss.length ? ss.map(([data, rs]) => `<article class="sessao"><header><h3>${dataBR(data)} <small>${rs.length} ${rs.length > 1 ? "avaliações" : "avaliação"}</small></h3>
      <div class="botoes"><a class="botao pequeno prim" href="#/laudo/${esc(x.id)}/${esc(data)}">Laudo</a>
      <a class="botao pequeno" href="#/devolutiva/${esc(x.id)}/${esc(data)}?publico=paciente">Devolutiva</a>
      <a class="botao pequeno" href="#/caso/${esc(x.id)}/${esc(data)}">Caso clínico</a></div></header>
      <ul class="itens">${rs.map(r => `<li><span class="tipo">${iconeRec(r)}</span><div class="desc"><a href="#/resultado/${esc(r.id)}">${esc(nomeRec(r))}</a><br><small class="meta">${esc(resumoRec(r))} · ${horaBR(r.criado)}</small></div><span class="chip st-${stRec(r)}">${{ ok: "ok", atencao: "atenção", alterado: "alterado", sem_dado: "faltam dados", info: "—" }[stRec(r)]}</span></li>`).join("")}</ul></article>`).join("")
      : `<div class="vazio"><p><b>Nenhuma avaliação ainda.</b></p><p>Comece por um teste em vídeo (câmera ao vivo ou arquivo) ou pelas medidas de fita e dinamômetro.</p><a class="botao prim" href="#/avaliar?p=${esc(x.id)}">Nova avaliação</a></div>`}
    <h2>Baterias de critérios</h2>
    <p>Conferem os critérios de retorno ou de triagem com os testes já feitos${datas.size ? "" : " (faça os testes antes)"}.</p>
    <div class="cartoes">${bats.map(([bid, b]) => `<a class="card" href="#/bateria/${esc(bid)}?p=${esc(x.id)}"><h3>${esc(b.nome)}</h3><p class="meta">${esc(b.objetivo)}</p><div class="rod"><span class="etq">${b.tipo === "triagem" ? "triagem" : "retorno"}</span><span class="etq">${b.criterios.length} critérios</span></div></a>`).join("")}</div>
  </div></section>`;
}
