import { auditar, type Escrita, type Registro } from "@codenity/db";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { cliente, mudancaFase, pode, transferencia, type Cliente, type ClienteNaCarteira, type Interacao, type Membro, type Pessoa } from "@codenity/shared";
import { z } from "zod";
import { corpo, exigir, Falha, json, rota } from "../http";
import type { Contexto } from "../contexto";
import { avisarCarteira } from "../tarefas/carteira";

export const prefixoClientes = "app/cliente/";
export const prefixoInteracoes = "app/interacao/";
const chave = (id: string) => prefixoClientes + id;
const versao = z.object({ versao: z.string().regex(/^\d+$/) });
const conflito = "Outra pessoa alterou este cliente. Atualize a tela e tente de novo.";

export async function buscarCliente(ctx: Contexto, id: string | undefined) {
  const r = id && z.uuid().safeParse(id).success ? await ctx.db.obter<Cliente>(chave(id)) : undefined;
  exigir(r, 404, "Cliente não encontrado.");
  return r;
}

export function exigirCarteira(eu: Pessoa, c: Cliente) {
  exigir(pode(eu.perfil, "clientes.distribuir") || c.responsavel === eu.email, 403, "Só a pessoa responsável ou um gestor pode mexer neste cliente.");
}

export async function equipe(ctx: Contexto): Promise<Membro[]> {
  return (await ctx.contas.listar()).filter(p => p.ativo).map(p => ({ email: p.email, nome: p.nome, perfil: p.perfil }))
    .sort((a, b) => a.nome.localeCompare(b.nome));
}

async function escolherResponsavel(ctx: Contexto, eu: Pessoa, pedido: string, atual?: string) {
  const alvo = pedido || atual || eu.email;
  if (alvo !== (atual ?? eu.email)) exigir(pode(eu.perfil, "clientes.distribuir"), 403, "Só um gestor pode escolher outra pessoa como responsável.");
  exigir((await equipe(ctx)).some(m => m.email === alvo), 400, "Escolha uma pessoa ativa da equipe como responsável.");
  return alvo;
}

function naCarteira(r: Registro<Cliente>, interacoes: Interacao[]): ClienteNaCarteira {
  const delas = interacoes.filter(i => i.clienteId === r.valor.id);
  return {
    ...r.valor, versao: r.tx,
    ultimoContato: delas.reduce((m, i) => i.data > m ? i.data : m, ""),
    pendentes: delas.filter(i => i.proximaAcao && !i.concluida).length,
  };
}

export async function ativas(ctx: Contexto) {
  return (await ctx.db.listar<Interacao>(prefixoInteracoes)).map(r => r.valor).filter(i => !i.arquivado);
}

async function devolver(ctx: Contexto, id: string, status = 200) {
  const r = (await ctx.db.obter<Cliente>(chave(id)))!;
  return json(naCarteira(r, await ativas(ctx)), status);
}

export const rotasClientes = [
  rota("GET", "/api/equipe", { permissao: "clientes.ver" }, async ({ ctx }) => json(await equipe(ctx))),

  rota("GET", "/api/clientes", { permissao: "clientes.ver" }, async ({ url, ctx }) => {
    const arquivados = url.searchParams.get("arquivados") === "true";
    const interacoes = await ativas(ctx);
    const lista = (await ctx.db.listar<Cliente>(prefixoClientes)).filter(r => r.valor.arquivado === arquivados);
    return json(lista.map(r => naCarteira(r, interacoes)).sort((a, b) => a.nome.localeCompare(b.nome)));
  }),

  rota("POST", "/api/clientes", { permissao: "clientes.editar" }, async ({ req, ctx, eu }) => {
    const d = await corpo(req, cliente);
    const responsavel = await escolherResponsavel(ctx, eu, d.responsavel);
    const agora = new Date().toISOString();
    const valor: Cliente = { id: crypto.randomUUID(), ...d, responsavel, arquivado: false, criadoEm: agora, criadoPor: eu.email, alteradoEm: agora, alteradoPor: eu.email };
    await ctx.db.gravar({ chave: chave(valor.id), valor, tx: null }, auditar(eu.email, "criar cliente", valor.id, undefined, valor));
    if (responsavel !== eu.email) await avisarCarteira(ctx, responsavel, [valor.nome]);
    return devolver(ctx, valor.id, 201);
  }),

  rota("GET", "/api/clientes/:id", { permissao: "clientes.ver" }, async ({ params, ctx }) => {
    const r = await buscarCliente(ctx, params.id);
    return json(naCarteira(r, await ativas(ctx)));
  }),

  rota("PUT", "/api/clientes/:id", { permissao: "clientes.editar" }, async ({ req, params, ctx, eu }) => {
    const d = await corpo(req, cliente.extend(versao.shape));
    const r = await buscarCliente(ctx, params.id);
    exigirCarteira(eu, r.valor);
    exigir(!r.valor.arquivado, 409, "Restaure o cliente antes de editar.");
    exigir(r.tx === d.versao, 409, conflito);
    const { versao: _, ...campos } = d;
    const responsavel = await escolherResponsavel(ctx, eu, campos.responsavel, r.valor.responsavel);
    const valor: Cliente = { ...r.valor, ...campos, responsavel, alteradoEm: new Date().toISOString(), alteradoPor: eu.email };
    await ctx.db.gravar({ chave: r.chave, valor, tx: r.tx }, auditar(eu.email, "alterar cliente", valor.id, r.valor, valor));
    if (responsavel !== r.valor.responsavel && responsavel !== eu.email) await avisarCarteira(ctx, responsavel, [valor.nome]);
    return devolver(ctx, valor.id);
  }),

  rota("POST", "/api/clientes/:id/fase", { permissao: "clientes.editar" }, async ({ req, params, ctx, eu }) => {
    const d = await corpo(req, mudancaFase);
    const r = await buscarCliente(ctx, params.id);
    exigirCarteira(eu, r.valor);
    exigir(!r.valor.arquivado, 409, "Restaure o cliente antes de mudar a fase.");
    exigir(r.tx === d.versao, 409, conflito);
    exigir(r.valor.fase !== d.fase, 409, "O cliente já está nessa fase.");
    const valor: Cliente = { ...r.valor, fase: d.fase, alteradoEm: new Date().toISOString(), alteradoPor: eu.email };
    await ctx.db.gravar({ chave: r.chave, valor, tx: r.tx }, auditar(eu.email, "mudar fase", valor.id, r.valor, valor));
    return devolver(ctx, valor.id);
  }),

  rota("POST", "/api/clientes/transferir", { permissao: "clientes.distribuir" }, async ({ req, ctx, eu }) => {
    const d = await corpo(req, transferencia);
    exigir((await equipe(ctx)).some(m => m.email === d.para), 400, "Escolha uma pessoa ativa da equipe para receber a carteira.");
    const lista = (await ctx.db.listar<Cliente>(prefixoClientes)).filter(r => !r.valor.arquivado && r.valor.responsavel === d.de);
    exigir(lista.length, 404, "Essa pessoa não tem clientes ativos na carteira.");
    exigir(lista.length <= 200, 413, "Transfira no máximo 200 clientes por vez.");
    const agora = new Date().toISOString();
    const escritas: Escrita[] = lista.flatMap(r => {
      const valor: Cliente = { ...r.valor, responsavel: d.para, alteradoEm: agora, alteradoPor: eu.email };
      return [{ chave: r.chave, valor, tx: r.tx }, auditar(eu.email, "transferir cliente", valor.id, r.valor, valor)];
    });
    await ctx.db.gravar(...escritas);
    if (d.para !== eu.email) await avisarCarteira(ctx, d.para, lista.map(r => r.valor.nome));
    return json({ transferidos: lista.length });
  }),

  rota("POST", "/api/clientes/:id/arquivar", { permissao: "clientes.arquivar" }, async ({ req, params, ctx, eu }) =>
    marcar(ctx, eu.email, params.id, true, await corpo(req, versao))),

  rota("POST", "/api/clientes/:id/restaurar", { permissao: "clientes.arquivar" }, async ({ req, params, ctx, eu }) =>
    marcar(ctx, eu.email, params.id, false, await corpo(req, versao))),

  rota("GET", "/api/clientes/:id/historico", { permissao: "clientes.ver" }, async ({ params, ctx }) => {
    const r = await buscarCliente(ctx, params.id);
    return json(await ctx.db.historico<Cliente>(r.chave));
  }),
];

async function marcar(ctx: Contexto, por: string, id: string | undefined, arquivado: boolean, d: { versao: string }) {
  const r = await buscarCliente(ctx, id);
  exigir(r.tx === d.versao, 409, conflito);
  exigir(r.valor.arquivado !== arquivado, 409, arquivado ? "O cliente já está arquivado." : "O cliente não está arquivado.");
  const valor: Cliente = { ...r.valor, arquivado, alteradoEm: new Date().toISOString(), alteradoPor: por };
  await ctx.db.gravar({ chave: r.chave, valor, tx: r.tx }, auditar(por, arquivado ? "arquivar cliente" : "restaurar cliente", valor.id, r.valor, valor));
  return devolver(ctx, valor.id);
}

const tipos: Record<string, string> = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp" };
const assinaturas: Record<string, (b: Uint8Array) => boolean> = {
  png: b => b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47,
  jpg: b => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  jpeg: b => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  webp: b => String.fromCharCode(...b.slice(0, 4)) === "RIFF" && String.fromCharCode(...b.slice(8, 12)) === "WEBP",
};
const localLogo = (ctx: Contexto, id: string) => join(ctx.arquivos, "logos", id);

rotasClientes.push(
  rota("POST", "/api/clientes/:id/logo", { permissao: "clientes.editar" }, async ({ req, params, ctx, eu }) => {
    exigir(req.headers.get("content-type")?.toLowerCase().startsWith("multipart/form-data"), 415, "Envie a imagem como formulário.");
    exigir(Number(req.headers.get("content-length") ?? 0) <= 1_100_000, 413, "Escolha uma imagem PNG, JPG ou WEBP de até 1 MB.");
    const r = await buscarCliente(ctx, params.id);
    exigirCarteira(eu, r.valor);
    let arquivo: FormDataEntryValue | null;
    try { arquivo = (await req.formData()).get("logo"); } catch { throw new Falha(400, "Formulário inválido."); }
    let logo = "";
    if (arquivo instanceof File && arquivo.size > 0) {
      logo = arquivo.name.split(".").at(-1)?.toLowerCase() ?? "";
      const inicio = new Uint8Array(await arquivo.slice(0, 12).arrayBuffer());
      exigir(tipos[logo] && arquivo.size <= 1024 * 1024 && assinaturas[logo]!(inicio), 400, "Escolha uma imagem PNG, JPG ou WEBP de até 1 MB.");
      await mkdir(join(ctx.arquivos, "logos"), { recursive: true });
      await Bun.write(localLogo(ctx, r.valor.id), arquivo);
    }
    const { logo: _, ...resto } = r.valor;
    const valor: Cliente = { ...resto, ...(logo && { logo }), alteradoEm: new Date().toISOString(), alteradoPor: eu.email };
    await ctx.db.gravar({ chave: r.chave, valor, tx: r.tx },
      auditar(eu.email, logo ? "enviar logo" : "retirar logo", valor.id, { logo: r.valor.logo ? "definida" : "" }, { logo: logo ? "definida" : "" }));
    return devolver(ctx, valor.id);
  }),

  rota("GET", "/api/clientes/:id/logo", { permissao: "clientes.ver" }, async ({ params, ctx }) => {
    const c = (await buscarCliente(ctx, params.id)).valor;
    const arquivo = Bun.file(localLogo(ctx, c.id));
    exigir(c.logo && tipos[c.logo] && await arquivo.exists(), 404, "Imagem não encontrada.");
    return new Response(arquivo, { headers: { "content-type": tipos[c.logo]!, "cache-control": "private, no-cache", "x-content-type-options": "nosniff" } });
  }),
);
