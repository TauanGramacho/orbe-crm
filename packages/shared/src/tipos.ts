import type { Perfil } from "./perfis";

export type Pessoa = {
  id: string;
  email: string;
  nome: string;
  perfil: Perfil;
  ativo: boolean;
  trocarSenha?: boolean;
  duasEtapas?: boolean;
};

export type Desafio = { duasEtapas: true; desafio: string; destino: string };

export type DuasEtapas = { disponivel: boolean; exigida: boolean; ativa: boolean };

export type Versao<T> = { tx: string; valor: T | null; removido: boolean };

export type Auditoria = {
  id: string;
  acao: string;
  alvo: string;
  por: string;
  em: string;
  mudancas: { campo: string; antes: string; depois: string }[];
};
