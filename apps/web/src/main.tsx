import { createRoot } from "react-dom/client";
import { QueryClientProvider } from "@tanstack/react-query";
import { createRootRoute, createRoute, createRouter, Link, Outlet, RouterProvider, useRouterState } from "@tanstack/react-router";
import { Briefcase, History, Home, KeyRound, LogOut, MessagesSquare, Route, ShieldCheck, UserCog, Users, type LucideIcon } from "lucide-react";
import { nomesPerfis, pode, type Permissao, type Pessoa } from "@codenity/shared";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Erro } from "@/components/comum";
import { cache, ErroApi, useAcao, useConsulta } from "@/lib/api";
import { ProvedorPessoa } from "@/lib/sessao";
import { Auditoria } from "@/paginas/auditoria";
import { Carteira } from "@/paginas/carteira";
import { ClientePagina } from "@/paginas/cliente";
import { Conta, Redefinir, TrocaSenha } from "@/paginas/conta";
import { Entrada } from "@/paginas/entrada";
import { Interacoes } from "@/paginas/interacoes";
import { Jornada } from "@/paginas/jornada";
import { Painel } from "@/paginas/painel";
import { Responsaveis } from "@/paginas/responsaveis";
import { Seguranca } from "@/paginas/seguranca";
import { Usuarios } from "@/paginas/usuarios";
import logoCodenity from "@/assets/codenity-logo.png";
import "./styles.css";

type ItemMenu = { para: string; rotulo: string; icone: LucideIcon; permissao?: Permissao };
const menu: ItemMenu[] = [
  { para: "/", rotulo: "Painel", icone: Home },
  { para: "/carteira", rotulo: "Carteira", icone: Briefcase, permissao: "clientes.ver" },
  { para: "/jornada", rotulo: "Jornada", icone: Route, permissao: "clientes.ver" },
  { para: "/interacoes", rotulo: "Interações", icone: MessagesSquare, permissao: "clientes.ver" },
  { para: "/responsaveis", rotulo: "Responsáveis", icone: UserCog, permissao: "responsaveis.ver" },
  { para: "/usuarios", rotulo: "Usuários", icone: Users, permissao: "usuarios.ver" },
  { para: "/auditoria", rotulo: "Auditoria", icone: History, permissao: "auditoria.ver" },
  { para: "/seguranca", rotulo: "Segurança", icone: ShieldCheck, permissao: "seguranca.editar" },
  { para: "/conta", rotulo: "Minha conta", icone: KeyRound },
];

function Layout() {
  const caminho = useRouterState({ select: s => s.location.pathname });
  const sessao = useConsulta<Pessoa>("sessao", caminho !== "/redefinir");
  const sair = useAcao("logout");
  if (caminho === "/redefinir") return <Outlet />;
  if (sessao.isPending) return <main className="grid min-h-svh place-items-center text-muted-foreground">Carregando…</main>;
  if (sessao.error instanceof ErroApi && sessao.error.status === 401) return <Entrada aoEntrar={p => cache.setQueryData(["sessao"], p)} />;
  if (!sessao.data) return <main className="grid min-h-svh place-items-center p-4"><div className="grid gap-3"><Erro erro={sessao.error} /><Button onClick={() => void sessao.refetch()}>Tentar de novo</Button></div></main>;
  const eu = sessao.data;
  const sairAgora = () => sair.mutate(undefined, { onSuccess: () => cache.clear() });
  if (eu.trocarSenha) return <main className="entrada">
    <Card className="w-full max-w-sm"><CardHeader><CardTitle>Crie sua senha</CardTitle><CardDescription>Sua senha foi definida por outra pessoa. Escolha uma só sua para continuar.</CardDescription></CardHeader>
      <CardContent className="grid gap-2"><ProvedorPessoa value={eu}><TrocaSenha aoTrocar={() => void sessao.refetch()} /></ProvedorPessoa><Button variant="link" onClick={sairAgora}>Sair</Button></CardContent></Card>
  </main>;
  return <ProvedorPessoa value={eu}>
    <div className="grid min-h-svh md:grid-cols-[232px_1fr]">
      <aside className="flex flex-col gap-6 bg-sidebar p-3 text-sidebar-foreground md:sticky md:top-0 md:h-svh">
        <Link to="/" className="flex items-center gap-2.5 px-2 pt-2" aria-label="Orbe · painel"><img src={logoCodenity} alt="" width={282} height={288} className="h-auto w-8" />
          <span className="grid leading-none"><span className="text-xl font-extrabold tracking-wide">Orbe</span><span className="mt-1 text-[0.65rem] tracking-widest text-sidebar-foreground/60">POR CODENITY</span></span></Link>
        <nav aria-label="Menu principal" className="flex flex-wrap gap-1 md:flex-col">
          {menu.filter(m => !m.permissao || pode(eu.perfil, m.permissao)).map(m => <Link key={m.para} to={m.para} activeOptions={{ exact: m.para === "/" }}
            className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm text-sidebar-foreground/80 hover:bg-sidebar-accent hover:text-sidebar-foreground data-[status=active]:bg-sidebar-accent data-[status=active]:text-sidebar-foreground">
            <m.icone className="size-4" />{m.rotulo}
          </Link>)}
        </nav>
        <div className="mt-auto flex items-center justify-between gap-2 rounded-lg bg-sidebar-accent p-2 text-sm">
          <div className="min-w-0"><div className="truncate font-medium">{eu.nome}</div><div className="text-xs text-sidebar-foreground/70">{nomesPerfis[eu.perfil]}</div></div>
          <Button variant="ghost" size="icon-sm" aria-label="Sair" title="Sair" className="text-sidebar-foreground hover:bg-sidebar hover:text-sidebar-foreground" onClick={sairAgora}><LogOut /></Button>
        </div>
      </aside>
      <main className="min-w-0 p-4 md:p-8"><Outlet /></main>
    </div>
  </ProvedorPessoa>;
}

const raiz = createRootRoute({ component: Layout, notFoundComponent: () => <p>Página não encontrada. <Link to="/" className="underline">Voltar ao início</Link></p> });
const rotas = [
  createRoute({ getParentRoute: () => raiz, path: "/", component: Painel }),
  createRoute({ getParentRoute: () => raiz, path: "/carteira", component: Carteira }),
  createRoute({ getParentRoute: () => raiz, path: "/carteira/$id", component: ClientePagina }),
  createRoute({ getParentRoute: () => raiz, path: "/jornada", component: Jornada }),
  createRoute({ getParentRoute: () => raiz, path: "/interacoes", component: Interacoes }),
  createRoute({ getParentRoute: () => raiz, path: "/responsaveis", component: Responsaveis }),
  createRoute({ getParentRoute: () => raiz, path: "/usuarios", component: Usuarios }),
  createRoute({ getParentRoute: () => raiz, path: "/auditoria", component: Auditoria }),
  createRoute({ getParentRoute: () => raiz, path: "/conta", component: Conta }),
  createRoute({ getParentRoute: () => raiz, path: "/seguranca", component: Seguranca }),
  createRoute({ getParentRoute: () => raiz, path: "/redefinir", component: Redefinir }),
];
const router = createRouter({ routeTree: raiz.addChildren(rotas) });
declare module "@tanstack/react-router" { interface Register { router: typeof router } }

createRoot(document.getElementById("root")!).render(<QueryClientProvider client={cache}>
  <TooltipProvider><RouterProvider router={router} /><Toaster position="top-right" /></TooltipProvider>
</QueryClientProvider>);
