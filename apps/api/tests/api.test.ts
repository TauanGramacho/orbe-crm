import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DBOS } from "@dbos-inc/dbos-sdk";
import { Contas, Limitador, Sessoes, Verificacao } from "@codenity/auth";
import { conectarImmudb, iniciarMigracoes, type Conexao } from "@codenity/db";
import { Correio } from "@codenity/email";
import { criarApp } from "../src/app";
import type { Contexto } from "../src/contexto";
import { instalacao, passos } from "../src/migracoes";
import { configurarEmails, filaEmails } from "../src/tarefas/email";

const env = process.env;
const disponivel = Boolean((env.IMMUDB_EXE || env.IMMUDB_URL) && env.DBOS_SYSTEM_DATABASE_URL);
const origem = "http://teste.local";
const enviados: { to: string; subject: string; text: string }[] = [];
let conexao: Conexao;
let pasta = "";
let app: ReturnType<typeof criarApp>;

function bancoDeTeste(url: string) {
  const u = new URL(url);
  u.pathname = "/" + (u.pathname.slice(1) || "dbos") + "_teste";
  return u.toString();
}

function navegador(ip = "10.0.0." + Math.floor(Math.random() * 200 + 1)) {
  const cookies = new Map<string, string>();
  return async (metodo: string, rota: string, dados?: unknown, extras: Record<string, string> = {}) => {
    const headers: Record<string, string> = { origin: origem, ...extras };
    if (cookies.size) headers.cookie = [...cookies].map(([k, v]) => k + "=" + v).join("; ");
    const formulario = dados instanceof FormData;
    if (dados !== undefined && !formulario) headers["content-type"] = "application/json";
    const body = dados === undefined ? undefined : formulario ? dados : JSON.stringify(dados);
    const r = await app(new Request(origem + "/api/" + rota, { method: metodo, headers, body }), ip);
    for (const c of r.headers.getSetCookie()) {
      const [nome = "", valor = ""] = c.split(";")[0]!.split("=");
      if (valor) cookies.set(nome, valor); else cookies.delete(nome);
    }
    const tipo = r.headers.get("content-type") ?? "";
    return { status: r.status, tipo, corpo: tipo.includes("json") ? await r.json().catch(() => null) as any : await r.arrayBuffer() as any };
  };
}

async function esperarEmail(para: string, assunto: string) {
  for (let i = 0; i < 100; i++) {
    const e = enviados.find(m => m.to === para && m.subject.includes(assunto));
    if (e) return e;
    await Bun.sleep(100);
  }
  throw new Error("E-mail não chegou: " + para + " " + assunto);
}

describe.skipIf(!disponivel)("API de ponta a ponta", () => {
  beforeAll(async () => {
    pasta = await mkdtemp(join(tmpdir(), "orbe-api-"));
    conexao = await conectarImmudb({ ...env, IMMUDB_PORTA_WEB: "8342", IMMUDB_PORTA_RPC: "3342" }, pasta);
    const { db } = conexao;
    await iniciarMigracoes(db, passos, instalacao());
    const contas = new Contas(db);
    await contas.prepararAdmin("admin@teste.local", "Senha-Admin-123!");
    const correio = new Correio({ host: "x", porta: 587, usuario: "", senha: "", remetente: "nao-responda@teste.local", nome: "Teste" },
      { sendMail: async (m: any) => { enviados.push(m); } });
    const ctx: Contexto = {
      db, contas, sessoes: new Sessoes(db, false), limitador: new Limitador(), verificacao: new Verificacao(db, false),
      arquivos: join(pasta, "arquivos"), origem, sistema: "Teste", email: true, correio,
    };
    configurarEmails(correio, ctx);
    DBOS.setConfig({ name: "orbe-teste", systemDatabaseUrl: bancoDeTeste(env.DBOS_SYSTEM_DATABASE_URL!), logLevel: "error" });
    await DBOS.launch();
    await DBOS.registerQueue(filaEmails, { workerConcurrency: 2 });
    app = criarApp(ctx);
  }, 60_000);

  afterAll(async () => {
    if (DBOS.isInitialized()) await DBOS.shutdown();
    await conexao?.parar();
    if (pasta) await rm(pasta, { recursive: true, force: true }).catch(() => {});
  });

  test("saúde e rotas desconhecidas", async () => {
    const n = navegador();
    expect((await n("GET", "saude")).status).toBe(200);
    expect((await n("GET", "nao-existe")).status).toBe(404);
    expect((await n("DELETE", "saude")).status).toBe(405);
  });

  test("login, sessão e logout", async () => {
    const n = navegador();
    expect((await n("GET", "sessao")).status).toBe(401);
    expect((await n("POST", "login", { email: "admin@teste.local", senha: "errada" })).status).toBe(401);
    const ok = await n("POST", "login", { email: "ADMIN@teste.local", senha: "Senha-Admin-123!" });
    expect(ok.status).toBe(200);
    expect(ok.corpo.senha).toBeUndefined();
    expect((await n("GET", "sessao")).corpo.perfil).toBe("administrador");
    await n("POST", "logout");
    expect((await n("GET", "sessao")).status).toBe(401);
  });

  test("bloqueia depois de muitas tentativas de senha", async () => {
    const n = navegador("10.9.9.9");
    for (let i = 0; i < 10; i++) await n("POST", "login", { email: "ninguem@teste.local", senha: "x" });
    expect((await n("POST", "login", { email: "ninguem@teste.local", senha: "x" })).status).toBe(429);
  });

  test("recusa escrita vinda de outro site (CSRF)", async () => {
    const n = navegador();
    expect((await n("POST", "login", { email: "admin@teste.local", senha: "Senha-Admin-123!" }, { origin: "https://malicioso.example" })).status).toBe(403);
    expect((await n("POST", "login", { email: "admin@teste.local", senha: "Senha-Admin-123!" }, { "sec-fetch-site": "cross-site" })).status).toBe(403);
  });

  test("valida a entrada e responde qual campo está errado", async () => {
    const n = navegador();
    expect((await n("POST", "login", { email: "nao-e-email", senha: "x" })).corpo.erro).toContain("email");
  });

  test("convite por e-mail (DBOS), criação da senha e perfis", async () => {
    const admin = navegador();
    await admin("POST", "login", { email: "admin@teste.local", senha: "Senha-Admin-123!" });
    const criado = await admin("POST", "usuarios", { email: "gestor@teste.local", nome: "Gestora", perfil: "gestor" });
    expect(criado.status).toBe(201);
    expect(criado.corpo.convite).toBe(true);
    expect((await admin("POST", "usuarios", { email: "gestor@teste.local", nome: "De novo", perfil: "gestor" })).status).toBe(409);

    const email = await esperarEmail("gestor@teste.local", "Crie sua senha");
    const token = email.text.match(/redefinir#([a-f0-9]{64})/)?.[1];
    expect(token).toBeDefined();
    const g = navegador();
    expect((await g("POST", "senha/redefinir", { token, nova: "curta" })).status).toBe(400);
    expect((await g("POST", "senha/redefinir", { token, nova: "Senha-Gestor-123!" })).status).toBe(200);
    expect((await g("POST", "senha/redefinir", { token, nova: "Senha-Gestor-456!" })).status).toBe(400);
    expect((await g("POST", "login", { email: "gestor@teste.local", senha: "Senha-Gestor-123!" })).status).toBe(200);

    expect((await g("GET", "usuarios")).status).toBe(200);
    expect((await g("POST", "usuarios", { email: "x@teste.local", nome: "X", perfil: "administrador", senha: "Senha-Qualquer-123" })).status).toBe(403);
    expect((await g("GET", "auditoria")).status).toBe(403);

    expect((await admin("PUT", "usuarios/gestor@teste.local", { email: "gestor@teste.local", nome: "Gestora", perfil: "gestor", ativo: false })).status).toBe(200);
    expect((await g("GET", "sessao")).status).toBe(401);

    expect((await admin("PUT", "usuarios/admin@teste.local", { email: "admin@teste.local", nome: "Admin", perfil: "usuario" })).status).toBe(409);
  }, 30_000);

  test("senha definida pelo admin obriga a pessoa a trocar", async () => {
    const admin = navegador();
    await admin("POST", "login", { email: "admin@teste.local", senha: "Senha-Admin-123!" });
    await admin("POST", "usuarios", { email: "usuario@teste.local", nome: "Usuário", perfil: "usuario", senha: "Senha-Inicial-123" });
    const u = navegador();
    const entrou = await u("POST", "login", { email: "usuario@teste.local", senha: "Senha-Inicial-123" });
    expect(entrou.corpo.trocarSenha).toBe(true);
    expect((await u("GET", "clientes")).status).toBe(403);
    expect((await u("PUT", "senha", { atual: "Senha-Inicial-123", nova: "Senha-Minha-1234" })).status).toBe(200);
    expect((await u("GET", "clientes")).status).toBe(200);
    expect((await u("POST", "clientes/transferir", { de: "admin@teste.local", para: "usuario@teste.local" })).status).toBe(403);
  });

  test("clientes: versão, conflito, arquivar e histórico", async () => {
    const admin = navegador();
    await admin("POST", "login", { email: "admin@teste.local", senha: "Senha-Admin-123!" });
    const novo = await admin("POST", "clientes", { nome: "Prefeitura Modelo", email: "contato@pm.gov.br" });
    expect(novo.status).toBe(201);
    const { id, versao } = novo.corpo;

    const editado = await admin("PUT", "clientes/" + id, { nome: "Prefeitura Modelo 2", versao });
    expect(editado.status).toBe(200);
    expect((await admin("PUT", "clientes/" + id, { nome: "Sobrescrevendo", versao })).status).toBe(409);

    expect((await admin("POST", "clientes/" + id + "/arquivar", { versao: editado.corpo.versao })).status).toBe(200);
    expect((await admin("GET", "clientes")).corpo.some((c: any) => c.id === id)).toBe(false);
    expect((await admin("GET", "clientes?arquivados=true")).corpo.some((c: any) => c.id === id)).toBe(true);

    const historico = await admin("GET", "clientes/" + id + "/historico");
    expect(historico.corpo.map((v: any) => v.valor.nome)).toEqual(["Prefeitura Modelo 2", "Prefeitura Modelo 2", "Prefeitura Modelo"]);
    expect((await admin("GET", "clientes/nao-e-uuid")).status).toBe(404);

    const auditoria = await admin("GET", "auditoria");
    expect(auditoria.corpo.slice(0, 3).map((a: any) => a.acao)).toEqual(["arquivar cliente", "alterar cliente", "criar cliente"]);
  });

  test("verificação em duas etapas: política, código por e-mail e dispositivo confiável", async () => {
    const admin = navegador();
    await admin("POST", "login", { email: "admin@teste.local", senha: "Senha-Admin-123!" });
    expect((await admin("POST", "usuarios", { email: "gestora@teste.local", nome: "Gestora", perfil: "gestor", senha: "Senha-Gestora-123" })).status).toBe(201);
    expect((await admin("POST", "usuarios", { email: "comum@teste.local", nome: "Comum", perfil: "usuario", senha: "Senha-Comum-1234" })).status).toBe(201);
    expect((await admin("PUT", "seguranca", { duasEtapas: "equipe" })).status).toBe(200);

    expect((await navegador()("POST", "login", { email: "comum@teste.local", senha: "Senha-Comum-1234" })).corpo.email).toBe("comum@teste.local");

    const g = navegador();
    const desafio = await g("POST", "login", { email: "gestora@teste.local", senha: "Senha-Gestora-123" });
    expect(desafio.corpo).toMatchObject({ duasEtapas: true, destino: "ge•••@teste.local" });
    expect((await g("GET", "sessao")).status).toBe(401);
    const email = await esperarEmail("gestora@teste.local", "Código de acesso");
    const codigo = email.subject.match(/(\d{6})$/)![1]!;
    expect(email.text).toContain(codigo);
    const errado = codigo === "000000" ? "111111" : "000000";
    expect((await g("POST", "login/codigo", { desafio: desafio.corpo.desafio, codigo: errado })).corpo.erro).toContain("incorreto");
    const certo = await g("POST", "login/codigo", { desafio: desafio.corpo.desafio, codigo, confiar: true });
    expect(certo.status).toBe(200);
    expect((await g("GET", "sessao")).corpo.email).toBe("gestora@teste.local");
    expect((await g("POST", "login/codigo", { desafio: desafio.corpo.desafio, codigo })).status).toBe(400);

    await g("POST", "logout");
    expect((await g("POST", "login", { email: "gestora@teste.local", senha: "Senha-Gestora-123" })).corpo.email).toBe("gestora@teste.local");
    expect((await g("PUT", "senha", { atual: "Senha-Gestora-123", nova: "Senha-Gestora-456" })).status).toBe(200);
    await g("POST", "logout");
    expect((await g("POST", "login", { email: "gestora@teste.local", senha: "Senha-Gestora-456" })).corpo.duasEtapas).toBe(true);

    const conta = await admin("GET", "conta/duas-etapas");
    expect(conta.corpo).toEqual({ disponivel: true, exigida: true, ativa: true });

    expect((await admin("PUT", "seguranca", { duasEtapas: "desligada" })).status).toBe(200);
    const c = navegador();
    await c("POST", "login", { email: "comum@teste.local", senha: "Senha-Comum-1234" });
    expect((await c("PUT", "senha", { atual: "Senha-Comum-1234", nova: "Senha-Comum-5678" })).status).toBe(200);
    expect((await c("PUT", "conta/duas-etapas", { ativo: true })).corpo).toEqual({ disponivel: true, exigida: false, ativa: true });
    await c("POST", "logout");
    expect((await c("POST", "login", { email: "comum@teste.local", senha: "Senha-Comum-5678" })).corpo.duasEtapas).toBe(true);
    const d2 = (await c("POST", "login", { email: "comum@teste.local", senha: "Senha-Comum-5678" })).corpo.desafio;
    expect((await c("POST", "login/reenviar", { desafio: d2 })).status).toBe(200);
    expect((await c("POST", "login/reenviar", { desafio: d2 })).status).toBe(200);
    expect((await c("POST", "login/reenviar", { desafio: d2 })).status).toBe(429);

    expect((await c("GET", "seguranca")).status).toBe(401);
    const auditoria = await admin("GET", "auditoria");
    expect(auditoria.corpo.some((a: any) => a.acao === "verificação em duas etapas")).toBe(true);
    expect(auditoria.corpo.some((a: any) => a.acao === "duas etapas" && a.por === "comum@teste.local")).toBe(true);
  });

  test("logo do cliente: opcional, conferida pelo conteúdo e só para quem entrou", async () => {
    const admin = navegador();
    await admin("POST", "login", { email: "admin@teste.local", senha: "Senha-Admin-123!" });
    const novo = await admin("POST", "clientes", { nome: "Cliente Logo" });
    expect(novo.status).toBe(201);
    expect(novo.corpo.logo).toBeUndefined();
    const { id } = novo.corpo;

    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
    const falso = new FormData();
    falso.set("logo", new File([new TextEncoder().encode("<svg/>")], "logo.png", { type: "image/png" }));
    expect((await admin("POST", "clientes/" + id + "/logo", falso)).status).toBe(400);
    const certo = new FormData();
    certo.set("logo", new File([png], "logo.png", { type: "image/png" }));
    expect((await admin("POST", "clientes/" + id + "/logo", certo)).corpo.logo).toBe("png");
    const imagem = await admin("GET", "clientes/" + id + "/logo");
    expect(imagem.tipo).toBe("image/png");
    expect(new Uint8Array(imagem.corpo)).toEqual(png);
    expect((await navegador()("GET", "clientes/" + id + "/logo")).status).toBe(401);

    const atual = (await admin("GET", "clientes/" + id)).corpo;
    expect((await admin("PUT", "clientes/" + id, { nome: "Cliente Logo 2", versao: atual.versao })).corpo.logo).toBe("png");
    expect((await admin("POST", "clientes/" + id + "/logo", new FormData())).corpo.logo).toBeUndefined();
    expect((await admin("GET", "clientes/" + id + "/logo")).status).toBe(404);
  });

  test("carteira: responsável, analista só mexe nos dele, fase e transferência com aviso", async () => {
    const admin = navegador();
    await admin("POST", "login", { email: "admin@teste.local", senha: "Senha-Admin-123!" });
    await admin("POST", "usuarios", { email: "ana@teste.local", nome: "Ana Analista", perfil: "usuario", senha: "Senha-Ana-12345" });
    await admin("POST", "usuarios", { email: "bia@teste.local", nome: "Bia Analista", perfil: "usuario", senha: "Senha-Bia-12345" });
    const entrar = async (email: string, senha: string, nova: string) => {
      const n = navegador();
      await n("POST", "login", { email, senha });
      await n("PUT", "senha", { atual: senha, nova });
      return n;
    };
    const ana = await entrar("ana@teste.local", "Senha-Ana-12345", "Senha-Ana-67890");
    const bia = await entrar("bia@teste.local", "Senha-Bia-12345", "Senha-Bia-67890");

    const meu = await ana("POST", "clientes", { nome: "Metalúrgica Norte", valorMensal: "1500.5", fase: "implantacao", contatos: [{ nome: "Rui", cargo: "TI" }] });
    expect(meu.status).toBe(201);
    expect(meu.corpo).toMatchObject({ responsavel: "ana@teste.local", valorMensal: 1500.5, fase: "implantacao", saude: "saudavel", ultimoContato: "", pendentes: 0 });
    expect((await ana("POST", "clientes", { nome: "Outro dono", responsavel: "bia@teste.local" })).status).toBe(403);
    expect((await ana("POST", "clientes", { nome: "Data ruim", renovacao: "2026-02-31x" })).status).toBe(400);
    expect((await bia("PUT", "clientes/" + meu.corpo.id, { nome: "Tomando", versao: meu.corpo.versao })).status).toBe(403);
    expect((await bia("POST", "clientes/" + meu.corpo.id + "/fase", { fase: "adocao", versao: meu.corpo.versao })).status).toBe(403);
    expect((await ana("POST", "clientes/" + meu.corpo.id + "/arquivar", { versao: meu.corpo.versao })).status).toBe(403);
    expect((await ana("GET", "responsaveis")).status).toBe(403);
    expect((await ana("POST", "clientes/transferir", { de: "ana@teste.local", para: "bia@teste.local" })).status).toBe(403);

    const fase = await ana("POST", "clientes/" + meu.corpo.id + "/fase", { fase: "adocao", versao: meu.corpo.versao });
    expect(fase.corpo.fase).toBe("adocao");
    expect((await ana("POST", "clientes/" + meu.corpo.id + "/fase", { fase: "renovacao", versao: meu.corpo.versao })).status).toBe(409);
    const versoes = await ana("GET", "clientes/" + meu.corpo.id + "/historico");
    expect(versoes.corpo.map((v: any) => v.valor.fase)).toEqual(["adocao", "implantacao"]);

    const dela = await admin("POST", "clientes", { nome: "Construtora Sul", responsavel: "ana@teste.local", fase: "risco", saude: "critica", valorMensal: 900 });
    expect(dela.corpo.responsavel).toBe("ana@teste.local");
    expect((await esperarEmail("ana@teste.local", "Construtora Sul")).text).toContain(origem + "/carteira");
    expect((await admin("POST", "clientes", { nome: "Ninguém", responsavel: "nao-existe@teste.local" })).status).toBe(400);

    const cargas = await admin("GET", "responsaveis");
    expect(cargas.corpo.find((c: any) => c.email === "ana@teste.local")).toMatchObject({ clientes: 2, valorMensal: 2400.5, emRisco: 1, semContato: 2 });

    const t = await admin("POST", "clientes/transferir", { de: "ana@teste.local", para: "bia@teste.local" });
    expect(t.corpo.transferidos).toBe(2);
    const aviso = await esperarEmail("bia@teste.local", "2 clientes novos");
    expect(aviso.text).toContain("Metalúrgica Norte");
    expect((await admin("POST", "clientes/transferir", { de: "ana@teste.local", para: "bia@teste.local" })).status).toBe(404);
    expect((await bia("GET", "clientes/" + meu.corpo.id)).corpo.responsavel).toBe("bia@teste.local");
    const auditoria = await admin("GET", "auditoria");
    expect(auditoria.corpo.filter((a: any) => a.acao === "transferir cliente").length).toBe(2);
    expect(auditoria.corpo.some((a: any) => a.acao === "mudar fase" && a.por === "ana@teste.local")).toBe(true);
  }, 30_000);

  test("interações: responsável é quem registra, próxima ação, painel e histórico", async () => {
    const admin = navegador();
    await admin("POST", "login", { email: "admin@teste.local", senha: "Senha-Admin-123!" });
    await admin("POST", "usuarios", { email: "caio@teste.local", nome: "Caio Analista", perfil: "usuario", senha: "Senha-Caio-12345" });
    const caio = navegador();
    await caio("POST", "login", { email: "caio@teste.local", senha: "Senha-Caio-12345" });
    await caio("PUT", "senha", { atual: "Senha-Caio-12345", nova: "Senha-Caio-67890" });
    const c = (await caio("POST", "clientes", { nome: "Hospital Leste", renovacao: new Date(Date.now() + 10 * 86_400_000).toISOString().slice(0, 10) })).corpo;
    const outro = (await admin("POST", "clientes", { nome: "De outra pessoa" })).corpo;

    const antes = (await caio("GET", "painel?responsavel=caio@teste.local")).corpo;
    expect(antes).toMatchObject({ clientes: 1, interacoes30: 0 });
    expect(antes.semContato.map((s: any) => s.nome)).toEqual(["Hospital Leste"]);
    expect(antes.renovacoes.map((s: any) => s.nome)).toEqual(["Hospital Leste"]);

    const base = { clienteId: c.id, tipo: "reuniao", data: new Date().toISOString().slice(0, 10), resumo: "Kickoff do projeto" };
    expect((await caio("POST", "interacoes", { ...base, responsavel: "admin@teste.local" })).status).toBe(403);
    expect((await caio("POST", "interacoes", { ...base, clienteId: outro.id })).status).toBe(403);
    expect((await caio("POST", "interacoes", { ...base, proximaData: "2020-01-01" })).corpo.erro).toContain("proximaAcao");
    const i = await caio("POST", "interacoes", { ...base, sentimento: "positivo", proximaAcao: "Enviar ata", proximaData: "2020-01-01" });
    expect(i.status).toBe(201);
    expect(i.corpo).toMatchObject({ responsavel: "caio@teste.local", concluida: false, sentimento: "positivo" });

    const depois = (await caio("GET", "painel?responsavel=caio@teste.local")).corpo;
    expect(depois).toMatchObject({ interacoes30: 1, semContato: [] });
    expect(depois.vencidas.map((v: any) => v.cliente)).toEqual(["Hospital Leste"]);
    expect((await caio("GET", "clientes/" + c.id)).corpo).toMatchObject({ ultimoContato: base.data, pendentes: 1 });
    expect((await caio("GET", "interacoes?pendentes=true&responsavel=caio@teste.local")).corpo.length).toBe(1);

    const feita = await caio("POST", "interacoes/" + i.corpo.id + "/concluir", { versao: i.corpo.versao });
    expect(feita.corpo.concluida).toBe(true);
    expect((await caio("POST", "interacoes/" + i.corpo.id + "/concluir", { versao: i.corpo.versao })).status).toBe(409);
    expect((await caio("GET", "painel?responsavel=caio@teste.local")).corpo.vencidas).toEqual([]);

    const editada = await admin("PUT", "interacoes/" + i.corpo.id, { ...base, resumo: "Kickoff com a diretoria", responsavel: "admin@teste.local", versao: feita.corpo.versao });
    expect(editada.corpo).toMatchObject({ resumo: "Kickoff com a diretoria", responsavel: "admin@teste.local" });
    const arquivada = await admin("POST", "interacoes/" + i.corpo.id + "/arquivar", { versao: editada.corpo.versao });
    expect(arquivada.corpo.arquivado).toBe(true);
    expect((await caio("GET", "interacoes?cliente=" + c.id)).corpo).toEqual([]);
    const versoes = await admin("GET", "interacoes/" + i.corpo.id + "/historico");
    expect(versoes.corpo.length).toBe(4);
    const acoes = (await admin("GET", "auditoria")).corpo.slice(0, 4).map((a: any) => a.acao);
    expect(acoes).toEqual(["arquivar interação", "alterar interação", "concluir próxima ação", "registrar interação"]);
  }, 30_000);

  test("minha conta: link para trocar a senha por e-mail", async () => {
    const u = navegador();
    await u("POST", "login", { email: "admin@teste.local", senha: "Senha-Admin-123!" });
    expect((await u("POST", "senha/link")).status).toBe(200);
    const email = await esperarEmail("admin@teste.local", "Redefinir senha");
    expect(email.text).toContain(origem + "/redefinir#");
  });
});
