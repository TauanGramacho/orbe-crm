import { useState, type FormEvent } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { ArrowRightLeft } from "lucide-react";
import { nomesPerfis, type Carga, type Perfil } from "@codenity/shared";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Cabecalho, Campo, Erro, moeda } from "@/components/comum";
import { SeletorPessoa } from "@/components/crm";
import { Tabela } from "@/components/tabela";
import { useAcao, useConsulta } from "@/lib/api";
import { cn } from "@/lib/utils";

const alerta = (n: number, cor: string) => <span className={cn(n > 0 && "font-semibold " + cor)}>{n}</span>;

export function Responsaveis() {
  const lista = useConsulta<Carga[]>("responsaveis");
  const [transferindo, setTransferindo] = useState<Carga | null>(null);

  const colunas: ColumnDef<Carga>[] = [
    { accessorKey: "nome", header: "Pessoa", cell: ({ row }) => <div><div className="font-medium">{row.original.nome}</div>
      <div className="text-xs text-muted-foreground">{nomesPerfis[row.original.perfil as Perfil] ?? "Conta inativa"}</div></div> },
    { accessorKey: "clientes", header: "Clientes" },
    { accessorKey: "valorMensal", header: "Valor mensal", cell: ({ row }) => moeda(row.original.valorMensal) },
    { accessorKey: "interacoes30", header: "Interações (30 dias)" },
    { accessorKey: "semContato", header: "Sem contato", cell: ({ row }) => alerta(row.original.semContato, "text-amber-700") },
    { accessorKey: "vencidas", header: "Ações vencidas", cell: ({ row }) => alerta(row.original.vencidas, "text-red-700") },
    { accessorKey: "emRisco", header: "Em risco", cell: ({ row }) => alerta(row.original.emRisco, "text-red-700") },
    { id: "acoes", header: "", enableSorting: false, cell: ({ row }) => row.original.clientes > 0 && <div className="flex justify-end">
      <Button variant="outline" size="sm" onClick={() => setTransferindo(row.original)}><ArrowRightLeft />Transferir carteira</Button></div> },
  ];

  return <>
    <Cabecalho titulo="Responsáveis" descricao="A carga de cada pessoa do time. Sem contato: clientes ativos sem interação nos últimos 30 dias." />
    <Erro erro={lista.error} />
    {lista.isPending ? <p className="text-muted-foreground">Carregando…</p> : <Tabela dados={lista.data ?? []} colunas={colunas} busca="Buscar pessoas" vazio="Nenhuma pessoa na equipe." />}
    {transferindo && <Transferir de={transferindo} fechar={() => setTransferindo(null)} />}
  </>;
}

function Transferir({ de, fechar }: { de: Carga; fechar: () => void }) {
  const [para, setPara] = useState("");
  const enviar = useAcao<{ transferidos: number }, { de: string; para: string }>("clientes/transferir");
  function confirmar(e: FormEvent) {
    e.preventDefault();
    enviar.mutate({ de: de.email, para }, { onSuccess: fechar });
  }
  return <Dialog open onOpenChange={aberto => { if (!aberto) fechar(); }}>
    <DialogContent>
      <DialogHeader><DialogTitle>Transferir a carteira de {de.nome}</DialogTitle>
        <DialogDescription>Os {de.clientes} clientes ativos passam para a pessoa escolhida, que recebe um aviso por e-mail. As interações antigas continuam no nome de quem as registrou.</DialogDescription></DialogHeader>
      <form className="grid gap-4" onSubmit={confirmar}>
        <Campo rotulo="Passar para" id="para"><SeletorPessoa id="para" valor={para} aoMudar={setPara} vazio="Escolha a pessoa" /></Campo>
        <Erro erro={enviar.error} />
        <DialogFooter><Button type="button" variant="outline" onClick={fechar}>Cancelar</Button>
          <Button type="submit" disabled={!para || para === de.email || enviar.isPending}>Transferir</Button></DialogFooter>
      </form>
    </DialogContent>
  </Dialog>;
}
