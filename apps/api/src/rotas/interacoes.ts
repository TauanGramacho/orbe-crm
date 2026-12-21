import { auditar } from "@codenity/db";
import { interacao, pode, type Interacao, type Pessoa } from "@codenity/shared";
import { z } from "zod";
import { corpo, exigir, json, rota } from "../http";
import type { Contexto } from "../contexto";
import { buscarCliente, equipe, exigirCarteira, prefixoInteracoes } from "./clientes";

const chave = (id: string) => prefixoInteracoes + id;
const versao = z.object({ versao: z.string().regex(/^\d+$/) });
const conflito = "Outra pessoa alterou esta interação. Atualize a tela e tente de novo.";
const comVersao = (valor: Interacao, tx: string) => ({ ...valor, versao: tx });

async function buscar(ctx: Contexto, id: string | undefined) {
  const r = id && z.uuid().safeParse(id).success ? await ctx.db.obter<Interacao>(chave(id)) : undefined;
  exigir(r, 404, "Interação não encontrada.");
  return r;
}

function exigirAutoria(eu: Pessoa, i: Interacao) {
  exigir(pode(eu.perfil, "clientes.distribuir") || i.responsavel === eu.email, 403, "Só a pessoa responsável ou um gestor pode mexer nesta interação.");
}

async function responsavelDa(ctx: Contexto, eu: Pessoa, pedido: string, atual?: string) {
  const alvo = pedido || atual || eu.email;
  if (alvo !== (atual ?? eu.email)) exigir(pode(eu.perfil, "clientes.distribuir"), 403, "A interação fica no nome de quem a registrou. Só um gestor escolhe outra pessoa.");
  exigir((await equipe(ctx)).some(m => m.email === alvo), 400, "Escolha uma pessoa ativa da equipe como responsável.");
  return alvo;
}

async function devolver(ctx: Contexto, id: string, status = 200) {
  const r = (await ctx.db.obter<Interacao>(chave(id)))!;
  return json(comVersao(r.valor, r.tx), status);
}

export const rotasInteracoes = [
  rota("GET", "/api/interacoes", { permissao: "clientes.ver" }, async ({ url, ctx }) => {
    const cliente = url.searchParams.get("cliente");
    const responsavel = url.searchParams.get("responsavel");
    const pendentes = url.searchParams.get("pendentes") === "true";
    const lista = (await ctx.db.listar<Interacao>(prefixoInteracoes))
      .filter(r => !r.valor.arquivado && (!cliente || r.valor.clienteId === cliente) && (!responsavel || r.valor.responsavel === responsavel)
        && (!pendentes || (r.valor.proximaAcao && !r.valor.concluida)))
      .map(r => comVersao(r.valor, r.tx));
    return json(lista.sort((a, b) => b.data.localeCompare(a.data) || b.criadoEm.localeCompare(a.criadoEm)));
  }),

  rota("POST", "/api/interacoes", { permissao: "interacoes.registrar" }, async ({ req, ctx, eu }) => {
    const d = await corpo(req, interacao);
    const c = await buscarCliente(ctx, d.clienteId);
    exigir(!c.valor.arquivado, 409, "O cliente está arquivado.");
    exigirCarteira(eu, c.valor);
    const responsavel = await responsavelDa(ctx, eu, d.responsavel);
    const agora = new Date().toISOString();
    const valor: Interacao = { id: crypto.randomUUID(), ...d, responsavel, concluida: false, arquivado: false, criadoEm: agora, criadoPor: eu.email, alteradoEm: agora, alteradoPor: eu.email };
    await ctx.db.gravar({ chave: chave(valor.id), valor, tx: null }, auditar(eu.email, "registrar interação", valor.id, undefined, valor));
    return devolver(ctx, valor.id, 201);
  }),

  rota("PUT", "/api/interacoes/:id", { permissao: "interacoes.registrar" }, async ({ req, params, ctx, eu }) => {
    const d = await corpo(req, interacao.and(versao));
    const r = await buscar(ctx, params.id);
    exigirAutoria(eu, r.valor);
    exigir(!r.valor.arquivado, 409, "A interação está arquivada.");
    exigir(r.tx === d.versao, 409, conflito);
    exigir(d.clienteId === r.valor.clienteId, 400, "A interação não pode mudar de cliente.");
    const { versao: _, ...campos } = d;
    const responsavel = await responsavelDa(ctx, eu, campos.responsavel, r.valor.responsavel);
    const valor: Interacao = { ...r.valor, ...campos, responsavel, alteradoEm: new Date().toISOString(), alteradoPor: eu.email };
    await ctx.db.gravar({ chave: r.chave, valor, tx: r.tx }, auditar(eu.email, "alterar interação", valor.id, r.valor, valor));
    return devolver(ctx, valor.id);
  }),

  rota("POST", "/api/interacoes/:id/concluir", { permissao: "interacoes.registrar" }, async ({ req, params, ctx, eu }) => {
    const d = await corpo(req, versao.extend({ concluida: z.boolean().default(true) }));
    const r = await buscar(ctx, params.id);
    exigirAutoria(eu, r.valor);
    exigir(r.tx === d.versao, 409, conflito);
    exigir(r.valor.proximaAcao, 409, "Esta interação não tem próxima ação.");
    exigir(r.valor.concluida !== d.concluida, 409, d.concluida ? "A próxima ação já está concluída." : "A próxima ação ainda está aberta.");
    const valor: Interacao = { ...r.valor, concluida: d.concluida, alteradoEm: new Date().toISOString(), alteradoPor: eu.email };
    await ctx.db.gravar({ chave: r.chave, valor, tx: r.tx }, auditar(eu.email, d.concluida ? "concluir próxima ação" : "reabrir próxima ação", valor.id, r.valor, valor));
    return devolver(ctx, valor.id);
  }),

  rota("POST", "/api/interacoes/:id/arquivar", { permissao: "interacoes.registrar" }, async ({ req, params, ctx, eu }) => {
    const d = await corpo(req, versao);
    const r = await buscar(ctx, params.id);
    exigirAutoria(eu, r.valor);
    exigir(r.tx === d.versao, 409, conflito);
    exigir(!r.valor.arquivado, 409, "A interação já está arquivada.");
    const valor: Interacao = { ...r.valor, arquivado: true, alteradoEm: new Date().toISOString(), alteradoPor: eu.email };
    await ctx.db.gravar({ chave: r.chave, valor, tx: r.tx }, auditar(eu.email, "arquivar interação", valor.id, r.valor, valor));
    return devolver(ctx, valor.id);
  }),

  rota("GET", "/api/interacoes/:id/historico", { permissao: "clientes.ver" }, async ({ params, ctx }) => {
    const r = await buscar(ctx, params.id);
    return json(await ctx.db.historico<Interacao>(r.chave));
  }),
];
