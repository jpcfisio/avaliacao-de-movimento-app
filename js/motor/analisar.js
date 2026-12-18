// Ponto de entrada do motor: escolhe o protocolo, limpa a pose, calibra e devolve o resultado
// no mesmo formato do "resultado.json" da skill (para baterias, evolução e laudo).
import { Pose, ErroAnalise, NOME_LADO } from "./pose.js";
import * as np from "./np.js";
import * as step_down from "./protocolos/step_down.js";
import * as ombro_elevacao from "./protocolos/ombro_elevacao.js";
import * as elevacao_calcanhar from "./protocolos/elevacao_calcanhar.js";
import * as ckcuest from "./protocolos/ckcuest.js";
import * as lunge_test from "./protocolos/lunge_test.js";
import * as salto_vertical from "./protocolos/salto_vertical.js";
import * as saltos_horizontais from "./protocolos/saltos_horizontais.js";
import * as y_balance from "./protocolos/y_balance.js";
import * as corrida from "./protocolos/corrida.js";
import * as marcha from "./protocolos/marcha.js";
import { analisarCiclo } from "./ciclo.js";

export const PROTOCOLOS = { step_down, ombro_elevacao, elevacao_calcanhar, ckcuest, lunge_test, salto_vertical, saltos_horizontais, y_balance, corrida, marcha };
export { ErroAnalise, NOME_LADO };

export function registrar(mod) { PROTOCOLOS[mod.CODIGO] = mod; }

const norm = t => String(t || "").toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]/g, "");
export function achar(nome) {
  const alvo = norm(nome);
  // mesma ordem do Python (arquivos da pasta protocolos/ em ordem alfabética)
  const mods = Object.values(PROTOCOLOS).sort((a, b) => (a.CODIGO < b.CODIGO ? -1 : (a.CODIGO > b.CODIGO ? 1 : 0)));
  for (const m of mods) if ([m.CODIGO, m.NOME, ...(m.APELIDOS || [])].some(x => norm(x) === alvo)) return m;
  for (const m of mods) if ([m.CODIGO, m.NOME, ...(m.APELIDOS || [])].some(x => alvo.includes(norm(x)) || norm(x).includes(alvo))) return m;
  return null;
}

// dados: {n, fps, w, h, xy, z, vis, info}; op: {vista, perna ('D'|'E'), altura, massa, variante, dados, velocidade_esteira, ...}
export function analisarPose(dados, teste, op = {}) {
  const mod = typeof teste === "string" ? achar(teste) : teste;
  if (!mod) throw new ErroAnalise(`teste '${teste}' não existe.`);
  const P = new Pose(dados, mod.CORTE_HZ ?? 6.0);
  if (P.cobertura < 0.5) throw new ErroAnalise(`o corpo só foi encontrado em ${np.fixoPy(100 * P.cobertura, 0)}% dos quadros. Filme com o corpo inteiro visível, boa luz e a câmera parada.`);
  const vistaAuto = P.detectarVista();
  if (op.vista) P.vista = op.vista;
  P.calibrar(op.altura || null);
  op = { ...op, teste_pedido: op.teste_pedido || (typeof teste === "string" ? teste : mod.CODIGO) };
  if (String(op.teste_pedido).toLowerCase().includes("agachamento") && mod.CODIGO === "step_down") op.nome_teste = "Agachamento unipodal";
  let R;
  try { R = mod.analisar(P, op); }
  catch (e) { if (e instanceof ErroAnalise) throw e; if (e && e.name === "ValueError") throw new ErroAnalise(e.message); throw e; }
  if (P.cobertura < 0.85) (R.avisos = R.avisos || []).push(`O corpo não foi encontrado em ${np.fixoPy(100 * (1 - P.cobertura), 0)}% dos quadros.`);
  // marcha e corrida: marcadores, centro de massa, fases e curvas do ciclo (bloco à parte, não muda o protocolo)
  if (mod.CODIGO === "marcha" || mod.CODIGO === "corrida") {
    try { const c = analisarCiclo(P, R, op); if (c) R.ciclo = c; }
    catch (e) { console.warn("ciclo da marcha/corrida não calculado", e); }
  }
  const resultado = limpar(R);
  resultado.opcoes = Object.fromEntries(Object.entries(op).filter(([, v]) => v !== null && v !== undefined));
  resultado.calibrado_cm = !!P.cm_por_px;
  resultado.vista_detectada = vistaAuto;
  resultado.fps = P.fps;
  resultado.quadros = P.n;
  return { resultado, R, P };
}

export function limpar(R) {
  const saida = {};
  for (const [k, v] of Object.entries(R)) if (!["series", "ao_vivo", "extras_series"].includes(k)) saida[k] = v;
  return JSON.parse(JSON.stringify(saida, (k, v) => (typeof v === "number" && !Number.isFinite(v)) ? null : (ArrayBuffer.isView(v) ? null : v)));
}

// séries "ao vivo" compactas para o replay (valores com 1 casa; NaN -> null)
export function seriesReplay(R) {
  return (R.ao_vivo || []).map(s => ({ rotulo: s.rotulo, unid: s.unid, faixas: s.faixas || null,
    serie: Array.from(s.serie, v => Number.isFinite(v) ? Math.round(v * 10) / 10 : null) }));
}
