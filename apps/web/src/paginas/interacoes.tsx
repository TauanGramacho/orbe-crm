import { useState } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { Link } from "@tanstack/react-router";
import { Archive, Check, History, MessageSquarePlus, Pencil, RotateCcw } from "lucide-react";
import { nomesTipos, type ClienteNaCarteira } from "@codenity/shared";
import { Button } from "@/components/ui/button";
import { Cabecalho, dataCurta, diasAte, Erro } from "@/components/comum";
import { camposInteracao, FormInteracao, Historico, SeletorPessoa, EtiquetaSentimento, useEquipe, type InteracaoVersao } from "@/components/crm";
import { Tabela } from "@/components/tabela";
import { useAcao, useConsulta } from "@/lib/api";
import { cn } from "@/lib/utils";
import { Pode, usePessoa, usePode } from "@/lib/sessao";

export function Interacoes() {
  const eu = usePessoa();
  const distribuir = usePode("clientes.distribuir");
  const { nome } = useEquipe();
  const [responsavel, setResponsavel] = useState(distribuir ? "" : eu.email);
  const [pendentes, setPendentes] = useState(false);
  const [aberta, setAberta] = useState<InteracaoVersao | "nova" | null>(null);
  const [historico, setHistorico] = useState<InteracaoVersao | null>(null);
  const filtro = new URLSearchParams({ ...(responsavel && { responsavel }), ...(pendentes && { pendentes: "true" }) }).toString();
  const lista = useConsulta<InteracaoVersao[]>("interacoes" + (filtro ? "?" + filtro : ""));
  const clientes = useConsulta<ClienteNaCarteira[]>("clientes");
  const nomesClientes = new Map((clientes.data ?? []).map(c => [c.id, c.nome]));
  const concluir = useAcao<InteracaoVersao, { id: string; versao: string; concluida: boolean }>(i => "interacoes/" + i.id + "/concluir");
  const arquivar = useAcao<InteracaoVersao, { id: string; versao: string }>(i => "interacoes/" + i.id + "/arquivar");
  const dados = (lista.data ?? []).filter(i => nomesClientes.has(i.clienteId))
    .map(i => ({ ...i, cliente: nomesClientes.get(i.clienteId)!, nomeResponsavel: nome(i.responsavel), nomeTipo: nomesTipos[i.tipo] }));

  const colunas: ColumnDef<(typeof dados)[number]>[] = [
    { accessorKey: "data", header: "Data", cell: ({ row }) => dataCurta(row.original.data) },
    { accessorKey: "cliente", header: "Cliente", cell: ({ row }) => <Link to="/carteira/$id" params={{ id: row.original.clienteId }} className="font-medium hover:underline">{row.original.cliente}</Link> },
    { accessorKey: "nomeTipo", header: "Tipo" },
    { accessorKey: "resumo", header: "Resumo", enableSorting: false, cell: ({ row }) => <div className="max-w-md min-w-48 whitespace-normal">
      <p className="line-clamp-2 whitespace-pre-wrap">{row.original.resumo}</p><EtiquetaSentimento sentimento={row.original.sentimento} /></div> },
    { accessorKey: "proximaData", header: "Próxima ação", cell: ({ row }) => {
      const i = row.original;
      if (!i.proximaAcao) return <span className="text-muted-foreground">—</span>;
      const vencida = !i.concluida && i.proximaData && diasAte(i.proximaData) < 0;
      return <div className={cn("max-w-56 min-w-40 whitespace-normal", i.concluida && "text-muted-foreground line-through", vencida && "font-medium text-red-700")}>
        {i.proximaAcao}{i.proximaData && <span className="block text-xs">até {dataCurta(i.proximaData)}</span>}</div>;
    } },
    { accessorKey: "nomeResponsavel", header: "Responsável" },
    { id: "acoes", header: "", enableSorting: false, cell: ({ row }) => {
      const i = row.original, minha = distribuir || i.responsavel === eu.email;
      return <div className="flex justify-end gap-1">
        {minha && i.proximaAcao && <Button variant="ghost" size="icon-sm" aria-label={i.concluida ? "Reabrir próxima ação" : "Concluir próxima ação"} title={i.concluida ? "Reabrir próxima ação" : "Concluir próxima ação"}
          disabled={concluir.isPending} onClick={() => concluir.mutate({ id: i.id, versao: i.versao, concluida: !i.concluida })}>{i.concluida ? <RotateCcw /> : <Check />}</Button>}
        {minha && <Button variant="ghost" size="icon-sm" aria-label="Editar" title="Editar" onClick={() => setAberta(i)}><Pencil /></Button>}
        <Button variant="ghost" size="icon-sm" aria-label="Histórico" title="Histórico" onClick={() => setHistorico(i)}><History /></Button>
        {minha && <Button variant="ghost" size="icon-sm" aria-label="Arquivar" title="Arquivar" disabled={arquivar.isPending} onClick={() => arquivar.mutate({ id: i.id, versao: i.versao })}><Archive /></Button>}
      </div>;
    } },
  ];

  return <>
    <Cabecalho titulo="Interações" descricao="Reuniões, ligações, e-mails e visitas com os clientes, com a próxima ação combinada."
      acoes={<Pode permissao="interacoes.registrar"><Button onClick={() => setAberta("nova")}><MessageSquarePlus />Registrar interação</Button></Pode>} />
    <div className="mb-3 flex flex-wrap items-center gap-2">
      <div className="w-56"><SeletorPessoa id="interacoes-responsavel" valor={responsavel} aoMudar={setResponsavel} vazio="Todos os responsáveis" /></div>
      <Button variant={pendentes ? "secondary" : "ghost"} size="sm" onClick={() => setPendentes(!pendentes)}>Só próximas ações abertas</Button>
    </div>
    <Erro erro={lista.error ?? clientes.error ?? concluir.error ?? arquivar.error} />
    {lista.isPending ? <p className="text-muted-foreground">Carregando…</p>
      : <Tabela dados={dados} colunas={colunas} busca="Buscar interações" vazio="Nenhuma interação com esses filtros." />}
    {aberta && <FormInteracao interacao={aberta === "nova" ? undefined : aberta} fechar={() => setAberta(null)} />}
    {historico && <Historico titulo="Histórico da interação" rota={"interacoes/" + historico.id + "/historico"} campos={camposInteracao} fechar={() => setHistorico(null)} />}
  </>;
}
