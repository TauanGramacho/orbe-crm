import { z } from "zod";
import { email, opcional, texto } from "./validacao";

export const fases = ["onboarding", "implantacao", "adocao", "renovacao", "risco", "cancelado"] as const;
export type Fase = (typeof fases)[number];
export const nomesFases: Record<Fase, string> = {
  onboarding: "Onboarding",
  implantacao: "Implantação",
  adocao: "Adoção",
  renovacao: "Renovação",
  risco: "Em risco",
  cancelado: "Cancelado",
};

export const saudes = ["saudavel", "atencao", "critica"] as const;
export type Saude = (typeof saudes)[number];
export const nomesSaudes: Record<Saude, string> = { saudavel: "Saudável", atencao: "Atenção", critica: "Crítica" };

export const tiposInteracao = ["reuniao", "ligacao", "email", "visita", "mensagem"] as const;
export type TipoInteracao = (typeof tiposInteracao)[number];
export const nomesTipos: Record<TipoInteracao, string> = { reuniao: "Reunião", ligacao: "Ligação", email: "E-mail", visita: "Visita", mensagem: "Mensagem" };

export const sentimentos = ["positivo", "neutro", "negativo"] as const;
export type Sentimento = (typeof sentimentos)[number];
export const nomesSentimentos: Record<Sentimento, string> = { positivo: "Positivo", neutro: "Neutro", negativo: "Negativo" };

export const diasSemContato = 30;

const dia = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use uma data válida.").refine(d => !Number.isNaN(Date.parse(d + "T00:00:00Z")), "Use uma data válida.");
const diaOpcional = z.union([z.literal(""), dia]).default("");
const valor = z.coerce.number().min(0).max(100_000_000).transform(v => Math.round(v * 100) / 100);

export const contato = z.object({
  nome: texto(120),
  cargo: opcional(80).default(""),
  email: z.union([z.literal(""), email]).default(""),
  telefone: opcional(30).default(""),
});

export const cliente = z.object({
  nome: texto(160),
  documento: opcional(20).default(""),
  email: z.union([z.literal(""), email]).default(""),
  telefone: opcional(30).default(""),
  segmento: opcional(80).default(""),
  observacoes: opcional(2000).default(""),
  responsavel: z.union([z.literal(""), email]).default(""),
  fase: z.enum(fases).default("onboarding"),
  saude: z.enum(saudes).default("saudavel"),
  valorMensal: valor.default(0),
  inicio: diaOpcional,
  renovacao: diaOpcional,
  contatos: z.array(contato).max(20).default([]),
});

export const mudancaFase = z.object({ fase: z.enum(fases), versao: z.string().regex(/^\d+$/) });
export const transferencia = z.object({ de: email, para: email }).refine(t => t.de !== t.para, { message: "Escolha outra pessoa.", path: ["para"] });

export const interacao = z.object({
  clienteId: z.uuid(),
  tipo: z.enum(tiposInteracao),
  data: dia,
  resumo: texto(4000),
  sentimento: z.enum(sentimentos).default("neutro"),
  responsavel: z.union([z.literal(""), email]).default(""),
  proximaAcao: opcional(300).default(""),
  proximaData: diaOpcional,
}).refine(i => !i.proximaData || i.proximaAcao, { message: "Descreva a próxima ação.", path: ["proximaAcao"] });

export type Contato = z.output<typeof contato>;
export type EntradaCliente = z.input<typeof cliente>;
export type EntradaInteracao = z.input<typeof interacao>;

type Rastro = { arquivado: boolean; criadoEm: string; criadoPor: string; alteradoEm: string; alteradoPor: string };

export type Cliente = z.output<typeof cliente> & Rastro & { id: string; logo?: string };

export type Interacao = Omit<z.output<typeof interacao>, "responsavel"> & Rastro & {
  id: string;
  responsavel: string;
  concluida: boolean;
};

export type Membro = { email: string; nome: string; perfil: string };

export type ClienteNaCarteira = Cliente & { versao: string; ultimoContato: string; pendentes: number };

export type Painel = {
  clientes: number;
  valorMensal: number;
  porFase: Record<Fase, number>;
  porSaude: Record<Saude, number>;
  interacoes30: number;
  semContato: { id: string; nome: string; responsavel: string; ultimoContato: string }[];
  vencidas: { id: string; clienteId: string; cliente: string; proximaAcao: string; proximaData: string; responsavel: string }[];
  renovacoes: { id: string; nome: string; renovacao: string; responsavel: string }[];
};

export type Carga = Membro & { clientes: number; valorMensal: number; interacoes30: number; semContato: number; vencidas: number; emRisco: number };
