export const perfis = ["administrador", "gestor", "usuario"] as const;
export type Perfil = (typeof perfis)[number];

export const nomesPerfis: Record<Perfil, string> = {
  administrador: "Administrador",
  gestor: "Gestor de CS",
  usuario: "Analista de CS",
};

export const permissoes = {
  "usuarios.ver": ["administrador", "gestor"],
  "usuarios.editar": ["administrador"],
  "auditoria.ver": ["administrador"],
  "clientes.ver": ["administrador", "gestor", "usuario"],
  "clientes.editar": ["administrador", "gestor", "usuario"],
  "clientes.arquivar": ["administrador", "gestor"],
  "clientes.distribuir": ["administrador", "gestor"],
  "interacoes.registrar": ["administrador", "gestor", "usuario"],
  "responsaveis.ver": ["administrador", "gestor"],
  "seguranca.editar": ["administrador"],
} as const satisfies Record<string, readonly Perfil[]>;

export type Permissao = keyof typeof permissoes;

export const equipeInterna: readonly Perfil[] = ["administrador", "gestor"];

export const alcances = ["desligada", "equipe", "todos"] as const;
export type Alcance = (typeof alcances)[number];
export const nomesAlcances: Record<Alcance, string> = {
  desligada: "Ninguém (cada pessoa decide)",
  equipe: "Equipe interna (administradores e gestores)",
  todos: "Todas as contas",
};

export const pode = (perfil: Perfil | undefined, permissao: Permissao) =>
  perfil !== undefined && (permissoes[permissao] as readonly Perfil[]).includes(perfil);
