import { useState } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { Link, useNavigate } from "@tanstack/react-router";
import { Plus } from "lucide-react";
import { diasSemContato, fases, nomesFases, nomesSaudes, saudes, type ClienteNaCarteira, type Fase, type Saude } from "@codenity/shared";
import { Button } from "@/components/ui/button";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Cabecalho, dataCurta, diasAte, Erro, moeda, quando } from "@/components/comum";
import { EtiquetaFase, EtiquetaSaude, FormCliente, LogoCliente, SeletorPessoa, useEquipe } from "@/components/crm";
import { Tabela } from "@/components/tabela";
import { useConsulta } from "@/lib/api";
import { cn } from "@/lib/utils";
import { Pode, usePessoa } from "@/lib/sessao";

export function Carteira() {
  const eu = usePessoa();
  const navegar = useNavigate();
  const { nome } = useEquipe();
  const [arquivados, setArquivados] = useState(false);
  const [fase, setFase] = useState<Fase | "">("");
  const [saude, setSaude] = useState<Saude | "">("");
  const [responsavel, setResponsavel] = useState("");
  const [novo, setNovo] = useState(false);
  const lista = useConsulta<ClienteNaCarteira[]>("clientes" + (arquivados ? "?arquivados=true" : ""));
  const dados = (lista.data ?? []).filter(c => (!fase || c.fase === fase) && (!saude || c.saude === saude) && (!responsavel || c.responsavel === responsavel))
    .map(c => ({ ...c, nomeResponsavel: nome(c.responsavel) }));

  const colunas: ColumnDef<(typeof dados)[number]>[] = [
    { accessorKey: "nome", header: "Cliente", cell: ({ row }) => <Link to="/carteira/$id" params={{ id: row.original.id }} className="flex items-center gap-3 font-medium hover:underline">
      <LogoCliente cliente={row.original} /><span><span className="block">{row.original.nome}</span>
        {row.original.segmento && <span className="block text-xs font-normal text-muted-foreground">{row.original.segmento}</span>}</span>
    </Link> },
    { accessorKey: "nomeResponsavel", header: "Responsável" },
    { accessorKey: "fase", header: "Fase", sortingFn: (a, b) => fases.indexOf(a.original.fase) - fases.indexOf(b.original.fase), cell: ({ row }) => <EtiquetaFase fase={row.original.fase} /> },
    { accessorKey: "saude", header: "Saúde", sortingFn: (a, b) => saudes.indexOf(a.original.saude) - saudes.indexOf(b.original.saude), cell: ({ row }) => <EtiquetaSaude saude={row.original.saude} /> },
    { accessorKey: "valorMensal", header: "Valor mensal", cell: ({ row }) => moeda(row.original.valorMensal) },
    { accessorKey: "ultimoContato", header: "Último contato", cell: ({ row }) => {
      const atrasado = row.original.fase !== "cancelado" && (!row.original.ultimoContato || diasAte(row.original.ultimoContato) < -diasSemContato);
      return <span className={cn(atrasado && "font-medium text-amber-700")} title={dataCurta(row.original.ultimoContato)}>{quando(row.original.ultimoContato)}</span>;
    } },
    { accessorKey: "renovacao", header: "Renovação", cell: ({ row }) => dataCurta(row.original.renovacao) },
  ];

  return <>
    <Cabecalho titulo="Carteira" descricao="Todos os clientes acompanhados pelo time de sucesso do cliente."
      acoes={<>
        <Button variant="outline" onClick={() => setArquivados(!arquivados)}>{arquivados ? "Ver ativos" : "Ver arquivados"}</Button>
        <Pode permissao="clientes.editar"><Button onClick={() => setNovo(true)}><Plus />Novo cliente</Button></Pode>
      </>} />
    <div className="mb-3 flex flex-wrap items-center gap-2">
      <NativeSelect aria-label="Filtrar por fase" value={fase} onChange={e => setFase(e.target.value as Fase | "")}>
        <NativeSelectOption value="">Todas as fases</NativeSelectOption>
        {fases.map(f => <NativeSelectOption key={f} value={f}>{nomesFases[f]}</NativeSelectOption>)}
      </NativeSelect>
      <NativeSelect aria-label="Filtrar por saúde" value={saude} onChange={e => setSaude(e.target.value as Saude | "")}>
        <NativeSelectOption value="">Toda saúde</NativeSelectOption>
        {saudes.map(s => <NativeSelectOption key={s} value={s}>{nomesSaudes[s]}</NativeSelectOption>)}
      </NativeSelect>
      <div className="w-52"><SeletorPessoa id="filtro-responsavel" valor={responsavel} aoMudar={setResponsavel} vazio="Todos os responsáveis" /></div>
      <Button variant={responsavel === eu.email ? "secondary" : "ghost"} size="sm" onClick={() => setResponsavel(responsavel === eu.email ? "" : eu.email)}>Só os meus</Button>
    </div>
    <Erro erro={lista.error} />
    {lista.isPending ? <p className="text-muted-foreground">Carregando…</p>
      : <Tabela dados={dados} colunas={colunas} busca="Buscar clientes" vazio={arquivados ? "Nenhum cliente arquivado." : "Nenhum cliente com esses filtros."} />}
    {novo && <FormCliente fechar={() => setNovo(false)} aoSalvar={c => void navegar({ to: "/carteira/$id", params: { id: c.id } })} />}
  </>;
}
