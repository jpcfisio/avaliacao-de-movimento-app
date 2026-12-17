// Conta: entrar, criar conta, esqueci a senha, aguardando liberação, acessos (administrador) e a parte "Conta" dos
// Ajustes. Só usa o app quem o administrador liberou; cada profissional vê só os próprios pacientes.
import { esc, $, $$, avisar, dataBR, horaBR, plural } from "../util.js";
import * as N from "../nuvem.js";
import * as db from "../db.js";
import * as S from "../sinc.js";
import { abre } from "./comum.js";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const quando = iso => (iso ? `${dataBR(iso.slice(0, 10))} às ${horaBR(iso)}` : "—");
function erro(el, msg) { const p = $("#erro", el); p.textContent = msg || ""; p.hidden = !msg; if (msg) p.focus?.(); }
function ocupado(botao, sim, texto) { botao.disabled = sim; if (texto) { botao.dataset.txt ||= botao.textContent; botao.textContent = sim ? texto : botao.dataset.txt; } }
const olho = `<label class="check"><input type="checkbox" id="ver"><span>Mostrar a senha</span></label>`;
function ligarOlho(el) { const v = $("#ver", el); if (v) v.onchange = () => { for (const i of $$("input.senha", el)) i.type = v.checked ? "text" : "password"; }; }
const faixa = (titulo, sub) => abre({ titulo, sub });

// ------------------------------------------------------------------ entrar
export async function entrar(el, p, q) {
  el.innerHTML = `${faixa("Entrar", "Acesso para profissionais liberados pelo administrador do app.")}
  <section class="band"><div class="miolo conta-caixa">
    <form id="f" class="painel" novalidate>
      <div class="campo"><label for="email">E-mail</label><input id="email" type="email" autocomplete="username" inputmode="email" autocapitalize="none" spellcheck="false" value="${esc(q.email || "")}" required></div>
      <div class="campo"><label for="senha">Senha</label><input id="senha" class="senha" type="password" autocomplete="current-password" required></div>
      ${olho}
      <p class="erro-txt" id="erro" role="alert" tabindex="-1" ${q.erro ? "" : "hidden"}>${esc(q.erro || "")}</p>
      <div class="botoes"><button class="prim" type="submit" id="ir">Entrar</button></div>
    </form>
    <div class="conta-links"><p>Ainda não tem conta? <a href="#/cadastro">Criar conta</a></p><p><a href="#/esqueci">Esqueci a senha</a></p></div>
  </div></section>`;
  ligarOlho(el);
  $("#f", el).onsubmit = async ev => {
    ev.preventDefault();
    const email = $("#email", el).value.trim(), senha = $("#senha", el).value;
    if (!EMAIL.test(email)) return erro(el, "Digite um e-mail válido.");
    if (!senha) return erro(el, "Digite a senha.");
    erro(el, ""); ocupado($("#ir", el), true, "Entrando…");
    try { await N.entrar(email, senha); }   // a troca de conta recarrega o app
    catch (e) { erro(el, e.message); ocupado($("#ir", el), false); }
  };
}

// ------------------------------------------------------------------ criar conta
export async function cadastro(el) {
  el.innerHTML = `${faixa("Criar conta", "Depois do cadastro, o administrador do app libera o seu acesso. Avise quando terminar.")}
  <section class="band"><div class="miolo conta-caixa">
    <form id="f" class="painel" novalidate>
      <div class="campo"><label for="nome">Nome completo</label><input id="nome" autocomplete="name" required></div>
      <div class="campo"><label for="registro">Registro profissional <small>(opcional)</small></label><input id="registro" placeholder="Ex.: CREFITO-0 000000-F"></div>
      <div class="campo"><label for="email">E-mail</label><input id="email" type="email" autocomplete="email" inputmode="email" autocapitalize="none" spellcheck="false" required></div>
      <div class="campo"><label for="senha">Senha</label><input id="senha" class="senha" type="password" autocomplete="new-password" minlength="8" required><small>Pelo menos 8 caracteres.</small></div>
      <div class="campo"><label for="senha2">Repita a senha</label><input id="senha2" class="senha" type="password" autocomplete="new-password" required></div>
      ${olho}
      <label class="check"><input type="checkbox" id="aceite"><span>Entendo que os dados dos meus pacientes ficam guardados neste aparelho e na nuvem da minha conta (Supabase, servidor em São Paulo), visíveis só para mim, e que sou responsável pelo consentimento dos pacientes (LGPD).</span></label>
      <p class="erro-txt" id="erro" role="alert" tabindex="-1" hidden></p>
      <div class="botoes"><button class="prim" type="submit" id="ir">Criar conta</button></div>
    </form>
    <div class="conta-links"><p>Já tem conta? <a href="#/entrar">Entrar</a></p></div>
  </div></section>`;
  ligarOlho(el);
  $("#f", el).onsubmit = async ev => {
    ev.preventDefault();
    const v = id => $(`#${id}`, el).value.trim();
    if (v("nome").length < 3) return erro(el, "Digite o seu nome completo.");
    if (!EMAIL.test(v("email"))) return erro(el, "Digite um e-mail válido.");
    if ($("#senha", el).value.length < 8) return erro(el, "A senha precisa ter pelo menos 8 caracteres.");
    if ($("#senha", el).value !== $("#senha2", el).value) return erro(el, "As duas senhas não são iguais.");
    if (!$("#aceite", el).checked) return erro(el, "Marque a caixa de concordância para continuar.");
    erro(el, ""); ocupado($("#ir", el), true, "Criando…");
    try { await N.cadastrar({ email: v("email"), senha: $("#senha", el).value, nome: v("nome"), registro: v("registro") }); }
    catch (e) { erro(el, e.message); ocupado($("#ir", el), false); }
  };
}

// ------------------------------------------------------------------ esqueci a senha
export async function esqueci(el) {
  el.innerHTML = `${faixa("Esqueci a senha", "")}
  <section class="band"><div class="miolo conta-caixa">
    <div class="painel">
      <h2>Profissionais</h2>
      <p>Peça ao administrador do app uma <b>senha temporária</b> (ela é criada na tela Acessos). Entre com ela e troque a senha em Ajustes → Conta.</p>
      <h2>Administrador</h2>
      <p>Receba um link por e-mail para criar uma senha nova. Pode cair no spam e vem em inglês ("Reset your password").</p>
      <form id="f" novalidate>
        <div class="campo"><label for="email">E-mail do administrador</label><input id="email" type="email" autocomplete="email" inputmode="email" autocapitalize="none" spellcheck="false" required></div>
        <p class="erro-txt" id="erro" role="alert" tabindex="-1" hidden></p>
        <div class="botoes"><button class="sec" type="submit" id="ir">Mandar o link</button></div>
      </form>
    </div>
    <div class="conta-links"><p><a href="#/entrar">Voltar para Entrar</a></p></div>
  </div></section>`;
  $("#f", el).onsubmit = async ev => {
    ev.preventDefault();
    const email = $("#email", el).value.trim();
    if (!EMAIL.test(email)) return erro(el, "Digite um e-mail válido.");
    erro(el, ""); ocupado($("#ir", el), true, "Mandando…");
    try { await N.pedirLinkSenha(email); avisar("Pronto: se for o e-mail do administrador, o link chega em alguns minutos."); ocupado($("#ir", el), false); }
    catch (e) { erro(el, e.message); ocupado($("#ir", el), false); }
  };
}

// ------------------------------------------------------------------ senha nova (link do e-mail ou senha temporária)
export async function novaSenha(el) {
  el.innerHTML = `${faixa("Criar uma senha nova", "Escolha a senha que você vai usar daqui em diante.")}
  <section class="band"><div class="miolo conta-caixa">
    <form id="f" class="painel" novalidate>${camposSenha()}
      <p class="erro-txt" id="erro" role="alert" tabindex="-1" hidden></p>
      <div class="botoes"><button class="prim" type="submit" id="ir">Salvar a senha nova</button></div>
    </form>
  </div></section>`;
  ligarOlho(el);
  $("#f", el).onsubmit = ev => salvarSenha(ev, el, () => { location.hash = "#/"; });
}
const camposSenha = () => `<div class="campo"><label for="nova">Senha nova</label><input id="nova" class="senha" type="password" autocomplete="new-password" minlength="8" required><small>Pelo menos 8 caracteres.</small></div>
  <div class="campo"><label for="nova2">Repita a senha nova</label><input id="nova2" class="senha" type="password" autocomplete="new-password" required></div>${olho}`;
async function salvarSenha(ev, el, depois) {
  ev.preventDefault();
  const a = $("#nova", el).value, b = $("#nova2", el).value;
  if (a.length < 8) return erro(el, "A senha precisa ter pelo menos 8 caracteres.");
  if (a !== b) return erro(el, "As duas senhas não são iguais.");
  erro(el, ""); ocupado($("#ir", el), true, "Salvando…");
  try { await N.trocarSenha(a); avisar("Senha trocada."); depois(); }
  catch (e) { erro(el, e.message); ocupado($("#ir", el), false); }
}

// ------------------------------------------------------------------ aguardando liberação
export async function aguardando(el) {
  const c = N.conta(), p = N.perfilGuardado();
  el.innerHTML = `${faixa("Aguardando liberação", "")}
  <section class="band"><div class="miolo conta-caixa">
    <div class="painel">
      <p>Cadastro recebido${p?.nome ? `, <b>${esc(p.nome.split(" ")[0])}</b>` : ""}. O administrador do app precisa liberar o seu acesso.</p>
      <p>Avise o administrador (por exemplo, pelo WhatsApp) que você se cadastrou com o e-mail <b>${esc(c?.email || "")}</b>.</p>
      <p class="nota" id="verif"></p>
      <div class="botoes"><button class="prim" id="verificar">Verificar de novo</button><button class="sec" id="sair">Sair</button></div>
    </div>
    <details class="painel" id="admin-cod" hidden><summary>Sou o administrador</summary>
      <form id="f" novalidate>
        <p>Digite o código de administrador que você recebeu na configuração do app. Ele vale uma vez só.</p>
        <div class="campo"><label for="codigo">Código</label><input id="codigo" autocapitalize="characters" autocomplete="one-time-code" spellcheck="false"></div>
        <p class="erro-txt" id="erro" role="alert" tabindex="-1" hidden></p>
        <div class="botoes"><button class="sec" type="submit" id="ir">Usar o código</button></div>
      </form>
    </details>
  </div></section>`;
  const verificar = async manual => {
    const b = $("#verificar", el);
    if (manual) ocupado(b, true, "Verificando…");
    try {
      const novo = await N.atualizarPerfil();
      if (novo?.aprovado) { location.reload(); return; }
      if (!novo) { avisar("Cadastro não encontrado. Entre de novo ou crie a conta outra vez.", "erro"); N.sair(); return; }
      $("#verif", el).textContent = `Ainda aguardando · verificado às ${horaBR(new Date().toISOString())}.`;
    } catch (e) { $("#verif", el).textContent = e.message; }
    finally { if (manual) ocupado(b, false); }
  };
  $("#verificar", el).onclick = () => verificar(true);
  $("#sair", el).onclick = () => N.sair();
  $("#f", el).onsubmit = async ev => {
    ev.preventDefault();
    const cod = $("#codigo", el).value.replace(/[\s-]/g, "").toUpperCase();   // aceita com ou sem traços e espaços
    if (!cod) return erro(el, "Digite o código.");
    erro(el, ""); ocupado($("#ir", el), true, "Conferindo…");
    try { await N.rpc("reivindicar_admin", { codigo: cod }); await N.atualizarPerfil(); avisar("Pronto: você é o administrador."); location.reload(); }
    catch (e) { erro(el, e.message); ocupado($("#ir", el), false); }
  };
  N.rpc("ha_admin").then(ha => { $("#admin-cod", el).hidden = ha !== false; }).catch(() => {});
  const t = setInterval(() => { if (document.visibilityState === "visible") verificar(false); }, 30000);
  return () => clearInterval(t);
}

// ------------------------------------------------------------------ acessos (administrador)
export async function acessos(el) {
  el.innerHTML = `${faixa("Acessos", "Libere quem pode usar o app. Cada profissional só vê os próprios pacientes; você não vê os dados deles.")}
  <section class="band"><div class="miolo" id="lista"><p class="nota">Carregando…</p></div></section>`;
  const lista = $("#lista", el);
  const eu = N.conta().id;
  async function carregar() {
    let ps;
    try { ps = await N.rest("perfis?select=id,email,nome,registro,aprovado,admin,criado,aprovado_em,ultimo_acesso&order=criado.desc"); }
    catch (e) { lista.innerHTML = `<div class="erro-caixa"><p>${esc(e.message)}</p></div>`; return; }
    const esperando = ps.filter(p => !p.aprovado && !p.aprovado_em), com = ps.filter(p => p.aprovado), sem = ps.filter(p => !p.aprovado && p.aprovado_em);
    const item = (p, botoes) => `<li class="acesso" data-id="${esc(p.id)}">
      <div class="acesso-txt"><span class="acesso-nome"><b>${esc(p.nome || "(sem nome)")}</b>${p.admin ? ' <span class="etq">administrador</span>' : ""}${p.id === eu ? ' <span class="etq">você</span>' : ""}</span>
        <span>${esc(p.email)}${p.registro ? ` · ${esc(p.registro)}` : ""}</span>
        <span class="nota">cadastro em ${quando(p.criado)}${p.ultimo_acesso ? ` · último acesso em ${quando(p.ultimo_acesso)}` : ""}</span></div>
      <div class="botoes">${botoes}</div></li>`;
    lista.innerHTML = `
      <h2>Aguardando liberação <small>(${esperando.length})</small></h2>
      ${esperando.length ? `<ul class="acessos">${esperando.map(p => item(p, `<button class="prim" data-acao="liberar">Liberar</button><button class="perigo" data-acao="recusar">Recusar</button>`)).join("")}</ul>` : `<p class="nota">Ninguém aguardando. Quem se cadastrar aparece aqui.</p>`}
      <h2>Com acesso <small>(${com.length})</small></h2>
      <ul class="acessos">${com.map(p => item(p, p.id === eu ? `<a class="botao sec" href="#/ajustes">Trocar a minha senha</a>` : `<button class="sec" data-acao="senha">Senha temporária</button><button class="sec" data-acao="${p.admin ? "tirar-admin" : "admin"}">${p.admin ? "Tirar de administrador" : "Dar acesso de administrador"}</button><button class="perigo" data-acao="tirar">Tirar acesso</button>`)).join("")}</ul>
      ${sem.length ? `<h2>Acesso tirado <small>(${sem.length})</small></h2><ul class="acessos">${sem.map(p => item(p, `<button class="sec" data-acao="liberar">Liberar de novo</button>`)).join("")}</ul>` : ""}
      <div id="senha-caixa" class="dica-senha" hidden role="status"></div>
      <div class="botoes" style="margin-top:18px"><button class="sec" id="recarregar">Atualizar a lista</button></div>
      <p class="nota">Quem tem o acesso tirado continua com a conta, mas não abre o app nem os dados até ser liberado de novo. Senha temporária: a pessoa entra com ela e troca em Ajustes.</p>`;
    $("#recarregar", lista).onclick = carregar;
    for (const b of $$("[data-acao]", lista)) b.onclick = () => agir(b, ps.find(p => p.id === b.closest("[data-id]").dataset.id));
  }
  async function agir(b, p) {
    const nome = p.nome || p.email;
    const acoes = {
      liberar: [null, () => N.rpc("aprovar_acesso", { alvo: p.id, liberar: true }), `Acesso de ${nome} liberado.`],
      tirar: [`Tirar o acesso de ${nome}? A conta e os dados dela continuam guardados.`, () => N.rpc("aprovar_acesso", { alvo: p.id, liberar: false }), `Acesso de ${nome} tirado.`],
      recusar: [`Recusar e apagar o cadastro de ${nome} (${p.email})? A pessoa poderá se cadastrar de novo depois.`, () => N.rpc("recusar_acesso", { alvo: p.id }), "Cadastro recusado e apagado."],
      admin: [`Dar a ${nome} acesso de administrador? Poderá liberar e tirar acessos de outras pessoas.`, () => N.rpc("definir_admin", { alvo: p.id, sim: true }), `${nome} agora tem acesso de administrador.`],
      "tirar-admin": [`Tirar de ${nome} o acesso de administrador?`, () => N.rpc("definir_admin", { alvo: p.id, sim: false }), "Pronto."],
    };
    if (b.dataset.acao === "senha") {
      if (!confirm(`Criar uma senha temporária para ${nome}? A senha atual deixa de valer.`)) return;
      ocupado(b, true);
      try {
        const s = await N.rpc("senha_temporaria", { alvo: p.id });
        const cx = $("#senha-caixa", lista);
        cx.hidden = false;
        cx.innerHTML = `<p>Senha temporária de <b>${esc(nome)}</b> (${esc(p.email)}):</p><p class="senha-temp"><code>${esc(s)}</code> <button class="sec" id="copiar">Copiar</button></p><p class="nota">Passe para a pessoa por um canal privado. Ela entra com essa senha e troca em Ajustes → Conta. Esta senha não aparece de novo.</p>`;
        $("#copiar", cx).onclick = () => navigator.clipboard?.writeText(s).then(() => avisar("Senha copiada."), () => avisar("Não consegui copiar: selecione e copie à mão.", "erro"));
        cx.scrollIntoView({ block: "center", behavior: "smooth" });
      } catch (e) { avisar(e.message, "erro"); }
      ocupado(b, false);
      return;
    }
    const [pergunta, fazer, ok] = acoes[b.dataset.acao];
    if (pergunta && !confirm(pergunta)) return;
    ocupado(b, true);
    try { await fazer(); avisar(ok); await carregar(); }
    catch (e) { avisar(e.message, "erro"); ocupado(b, false); }
  }
  await carregar();
  // novos cadastros aparecem sozinhos (sem apagar uma senha temporária que esteja na tela)
  const quieto = () => document.visibilityState === "visible" && $("#senha-caixa", lista)?.hidden !== false && !$("button:disabled", lista);
  const t = setInterval(() => { if (quieto()) carregar(); }, 30000);
  const aoVoltar = () => { if (quieto()) carregar(); };
  document.addEventListener("visibilitychange", aoVoltar);
  return () => { clearInterval(t); document.removeEventListener("visibilitychange", aoVoltar); };
}

// ------------------------------------------------------------------ parte "Conta" dos Ajustes
export async function secaoConta(alvo) {
  const c = N.conta(), p = N.perfilGuardado(), aj = await db.ajustes();
  const antigos = await db.baseAntiga();
  alvo.innerHTML = `<h2>Conta</h2>
    <p>Você entrou como <b>${esc(c.email)}</b>${p?.admin ? ' <span class="etq">administrador</span>' : ""}.</p>
    <p class="nota" id="sinc-txt" role="status"></p>
    <div class="botoes"><button id="sinc-agora">Sincronizar agora</button>${p?.admin ? '<a class="botao sec" href="#/acessos">Acessos</a>' : ""}<button class="sec" id="trocar">Trocar a senha</button><button class="sec" id="sair">Sair</button></div>
    <form id="f-senha" class="painel" novalidate hidden style="margin-top:12px">${camposSenha()}<p class="erro-txt" id="erro" role="alert" tabindex="-1" hidden></p>
      <div class="botoes"><button class="prim" type="submit" id="ir">Salvar a senha nova</button><button class="sec" type="button" id="cancelar">Cancelar</button></div></form>
    <label class="check"><input type="checkbox" id="videos-nuvem" ${aj.videosNuvem ? "checked" : ""}><span>Guardar também os <b>vídeos</b> na nuvem (até 50 MB cada). Pacientes, avaliações e imagens sobem sempre; sem os vídeos, os outros aparelhos mostram a análise com o esqueleto.</span></label>
    ${antigos ? `<div class="antigos-aj" id="antigos"><p><b>Dados de antes do login neste aparelho:</b> ${plural(antigos.pacientes, "paciente", "pacientes")} e ${plural(antigos.avaliacoes, "avaliação", "avaliações")}.</p>
      <div class="botoes"><button class="prim" id="trazer">Levar para a minha conta</button><button class="perigo" id="descartar">Apagar deste aparelho</button></div></div>` : ""}`;
  const txt = $("#sinc-txt", alvo);
  const mostrar = e => {
    if (e.rodando) txt.textContent = e.fase || "Sincronizando…";
    else if (e.erro) txt.textContent = e.erro;
    else txt.textContent = `${e.ultimo ? `Sincronizado às ${horaBR(new Date(e.ultimo).toISOString())}.` : "Sincroniza sozinho quando há internet."}${e.pendentes ? ` ${plural(e.pendentes, "mudança espera", "mudanças esperam")} para subir.` : " Tudo na nuvem."}`;
  };
  await S.contarPendentes().catch(() => {});
  mostrar(S.estado);
  const parar = S.aoMudarEstado(mostrar);
  $("#sinc-agora", alvo).onclick = () => S.sincronizar();
  const f = $("#f-senha", alvo);
  ligarOlho(f);
  $("#trocar", alvo).onclick = () => { f.hidden = false; $("#nova", f).focus(); };
  $("#cancelar", alvo).onclick = () => { f.hidden = true; };
  f.onsubmit = ev => salvarSenha(ev, f, () => { f.hidden = true; f.reset(); });
  $("#sair", alvo).onclick = () => sairDaConta();
  $("#videos-nuvem", alvo).onchange = async e => {
    await db.salvarAjustes({ videosNuvem: e.target.checked });
    if (e.target.checked) S.conferirArquivos();
    avisar(e.target.checked ? "Os vídeos vão subir para a nuvem aos poucos." : "Os vídeos novos ficam só neste aparelho.");
  };
  if (antigos) {
    $("#trazer", alvo).onclick = async () => {
      const b = $("#trazer", alvo); ocupado(b, true, "Levando…");
      try { const r = await db.trazerBaseAntiga(); avisar(`${plural(r.pacientes, "paciente", "pacientes")} e ${plural(r.avaliacoes, "avaliação", "avaliações")} na sua conta.`); $("#antigos", alvo).remove(); }
      catch (e) { avisar(`Não consegui: ${e.message}`, "erro"); ocupado(b, false); }
    };
    $("#descartar", alvo).onclick = async () => {
      if (!confirm("Apagar deste aparelho os dados de antes do login? Eles não estão na nuvem; não dá para desfazer.")) return;
      await db.apagarBaseAntiga(); $("#antigos", alvo).remove(); avisar("Apagados.");
    };
  }
  return parar;
}

export async function sairDaConta() {
  const c = N.conta();
  if (!c) return;
  const pend = await S.contarPendentes().catch(() => 0);
  if (pend) {
    if (!confirm(`${plural(pend, "mudança ainda não subiu", "mudanças ainda não subiram")} para a nuvem (sem internet?). Se sair agora, elas ficam só neste aparelho até você entrar de novo. Sair mesmo assim?`)) return;
    N.sair();
    return;
  }
  if (!confirm("Sair da sua conta neste aparelho? Os dados continuam na nuvem.")) return;
  const apagar = confirm("Apagar também a cópia dos dados deste aparelho? Recomendado se o aparelho não é só seu.\n\nOK = apagar daqui · Cancelar = manter aqui");
  if (apagar) { await db.apagarBancoDaConta(c.id); N.esquecerPerfil(c.id); }
  N.sair();
}

// ------------------------------------------------------------------ aviso no início: dados de antes do login
export async function avisoBaseAntiga(alvo) {
  const n = await db.baseAntiga();
  if (!n || sessionStorage.getItem("am-antigos-depois")) return;
  alvo.innerHTML = `<div class="painel aviso-antigos"><p><b>Encontrei dados de antes do login neste aparelho:</b> ${plural(n.pacientes, "paciente", "pacientes")} e ${plural(n.avaliacoes, "avaliação", "avaliações")}. Quer levar para a sua conta? Eles passam a ir para a nuvem.</p>
    <div class="botoes"><button class="prim" id="trazer">Levar para a minha conta</button><button class="sec" id="depois">Agora não</button></div>
    <p class="nota">Também dá para decidir depois em Ajustes → Conta.</p></div>`;
  $("#depois", alvo).onclick = () => { sessionStorage.setItem("am-antigos-depois", "1"); alvo.innerHTML = ""; };
  $("#trazer", alvo).onclick = async () => {
    const b = $("#trazer", alvo); ocupado(b, true, "Levando…");
    try { const r = await db.trazerBaseAntiga(); avisar(`${plural(r.pacientes, "paciente", "pacientes")} e ${plural(r.avaliacoes, "avaliação", "avaliações")} na sua conta.`); location.reload(); }
    catch (e) { avisar(`Não consegui: ${e.message}`, "erro"); ocupado(b, false); }
  };
}
