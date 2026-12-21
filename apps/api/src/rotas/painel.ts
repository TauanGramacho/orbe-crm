import { diasSemContato, fases, saudes, type Carga, type Cliente, type Fase, type Painel, type Saude } from "@codenity/shared";
import { json, rota } from "../http";
import type { Contexto } from "../contexto";
import { ativas, equipe, prefixoClientes } from "./clientes";

export const hoje = () => new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
export const somarDias = (dia: string, dias: number) => new Date(Date.parse(dia + "T12:00:00Z") + dias * 86_400_000).toISOString().slice(0, 10);

async function retrato(ctx: Contexto) {
  const dia = hoje();
  const corte = somarDias(dia, -diasSemContato);
  const clientes = (await ctx.db.listar<Cliente>(prefixoClientes)).map(r => r.valor).filter(c => !c.arquivado);
  const ids = new Set(clientes.map(c => c.id));
  const interacoes = (await ativas(ctx)).filter(i => ids.has(i.clienteId));
  const ultimo = new Map<string, string>();
  for (const i of interacoes) if (i.data > (ultimo.get(i.clienteId) ?? "")) ultimo.set(i.clienteId, i.data);
  const ativos = clientes.filter(c => c.fase !== "cancelado");
  const semContato = ativos.filter(c => (ultimo.get(c.id) ?? "") < corte);
  const vencidas = interacoes.filter(i => i.proximaAcao && !i.concluida && i.proximaData && i.proximaData < dia);
  return { dia, corte, clientes, ativos, interacoes, ultimo, semContato, vencidas };
}

export const rotasPainel = [
  rota("GET", "/api/painel", { permissao: "clientes.ver" }, async ({ url, ctx }) => {
    const r = await retrato(ctx);
    const so = url.searchParams.get("responsavel");
    const meu = <T extends { responsavel: string }>(x: T) => !so || x.responsavel === so;
    const clientes = r.clientes.filter(meu);
    const nomes = new Map(r.clientes.map(c => [c.id, c.nome]));
    const porFase = Object.fromEntries(fases.map(f => [f, 0])) as Record<Fase, number>;
    const porSaude = Object.fromEntries(saudes.map(s => [s, 0])) as Record<Saude, number>;
    for (const c of clientes) { porFase[c.fase]++; if (c.fase !== "cancelado") porSaude[c.saude]++; }
    const limite = somarDias(r.dia, 60);
    const painel: Painel = {
      clientes: clientes.filter(c => c.fase !== "cancelado").length,
      valorMensal: clientes.filter(c => c.fase !== "cancelado").reduce((s, c) => s + c.valorMensal, 0),
      porFase, porSaude,
      interacoes30: r.interacoes.filter(i => meu(i) && i.data >= r.corte).length,
      semContato: r.semContato.filter(meu).map(c => ({ id: c.id, nome: c.nome, responsavel: c.responsavel, ultimoContato: r.ultimo.get(c.id) ?? "" }))
        .sort((a, b) => a.ultimoContato.localeCompare(b.ultimoContato)),
      vencidas: r.vencidas.filter(meu).map(i => ({ id: i.id, clienteId: i.clienteId, cliente: nomes.get(i.clienteId) ?? "", proximaAcao: i.proximaAcao, proximaData: i.proximaData, responsavel: i.responsavel }))
        .sort((a, b) => a.proximaData.localeCompare(b.proximaData)),
      renovacoes: r.ativos.filter(c => meu(c) && c.renovacao && c.renovacao >= r.dia && c.renovacao <= limite)
        .map(c => ({ id: c.id, nome: c.nome, renovacao: c.renovacao, responsavel: c.responsavel }))
        .sort((a, b) => a.renovacao.localeCompare(b.renovacao)),
    };
    return json(painel);
  }),

  rota("GET", "/api/responsaveis", { permissao: "responsaveis.ver" }, async ({ ctx }) => {
    const r = await retrato(ctx);
    const pessoas = await equipe(ctx);
    const conhecidos = new Set(pessoas.map(p => p.email));
    const fora = [...new Set(r.ativos.map(c => c.responsavel))].filter(e => e && !conhecidos.has(e))
      .map(email => ({ email, nome: email, perfil: "inativo" }));
    const cargas: Carga[] = [...pessoas, ...fora].map(p => {
      const deles = r.ativos.filter(c => c.responsavel === p.email);
      return {
        ...p,
        clientes: deles.length,
        valorMensal: deles.reduce((s, c) => s + c.valorMensal, 0),
        interacoes30: r.interacoes.filter(i => i.responsavel === p.email && i.data >= r.corte).length,
        semContato: r.semContato.filter(c => c.responsavel === p.email).length,
        vencidas: r.vencidas.filter(i => i.responsavel === p.email).length,
        emRisco: deles.filter(c => c.fase === "risco" || c.saude === "critica").length,
      };
    });
    return json(cargas);
  }),
];
