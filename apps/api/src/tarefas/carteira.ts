import { mensagens } from "@codenity/email";
import type { Contexto } from "../contexto";
import { agendarEmail } from "./email";

export async function avisarCarteira(ctx: Contexto, para: string, clientes: string[]) {
  if (!ctx.origem || !clientes.length) return false;
  return agendarEmail(mensagens.carteira(para, clientes, ctx.origem + "/carteira", ctx.sistema));
}
