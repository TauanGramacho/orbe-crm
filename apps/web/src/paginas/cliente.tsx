import { useState, type ReactNode } from "react";
import { Link, useParams } from "@tanstack/react-router";
import { Archive, ArchiveRestore, ArrowLeft, Check, History, ImageUp, MessageSquarePlus, Pencil, RotateCcw } from "lucide-react";
import { fases, nomesFases, nomesSaudes, nomesTipos, type Cliente, type ClienteNaCarteira, type Fase, type Versao } from "@codenity/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { dataCurta, dataHora, Erro, moeda, quando } from "@/components/comum";
import {
  EtiquetaFase, EtiquetaSaude, camposInteracao, FormCliente, FormInteracao, Historico, LogoCliente, LogoForm, EtiquetaSentimento, useEquipe, type InteracaoVersao,
} from "@/components/crm";
import { useAcao, useConsulta } from "@/lib/api";
import { cn } from "@/lib/utils";
import { usePessoa, usePode } from "@/lib/sessao";

const camposBase: [keyof Cliente & string, string, ((v: Cliente) => ReactNode)?][] = [
  ["nome", "Nome"], ["responsavel", "Responsável"], ["fase", "Fase", v => nomesFases[v.fase]], ["saude", "Saúde", v => nomesSaudes[v.saude]],
  ["valorMensal", "Valor mensal", v => moeda(v.valorMensal)], ["segmento", "Segmento"], ["documento", "CNPJ ou CPF"], ["email", "E-mail"], ["telefone", "Telefone"],
  ["inicio", "Cliente desde", v => dataCurta(v.inicio)], ["renovacao", "Renovação", v => dataCurta(v.renovacao)],
  ["contatos", "Contatos", v => v.contatos.map(c => c.nome).join(", ")], ["observacoes", "Observações"], ["logo", "Logo", v => v.logo ? "definida" : "—"],
];
const camposCliente = camposBase.map(([c, r, f]) => [c, r, f ?? ((v: Cliente) => String(v[c] ?? "—"))] as const);

export function ClientePagina() {
  const { id } = useParams({ from: "/carteira/$id" });
  const eu = usePessoa();
  const distribuir = usePode("clientes.distribuir");
  const podeArquivar = usePode("clientes.arquivar");
  const { nome } = useEquipe();
  const cliente = useConsulta<ClienteNaCarteira>("clientes/" + id);
  const interacoes = useConsulta<InteracaoVersao[]>("interacoes?cliente=" + id);
  const versoes = useConsulta<Versao<Cliente>[]>("clientes/" + id + "/historico");
  const [aberto, setAberto] = useState<"editar" | "logo" | "historico" | "interacao" | null>(null);
  const [editando, setEditando] = useState<InteracaoVersao | null>(null);
  const [historicoInteracao, setHistoricoInteracao] = useState<InteracaoVersao | null>(null);
  const mudarFase = useAcao<ClienteNaCarteira, { fase: Fase; versao: string }>("clientes/" + id + "/fase");
  const arquivar = useAcao<ClienteNaCarteira, { versao: string }>(() => "clientes/" + id + (cliente.data?.arquivado ? "/restaurar" : "/arquivar"));
  const concluir = useAcao<InteracaoVersao, { id: string; versao: string; concluida: boolean }>(i => "interacoes/" + i.id + "/concluir");

  if (cliente.isPending) return <p className="text-muted-foreground">Carregando…</p>;
  if (!cliente.data) return <Erro erro={cliente.error} />;
  const c = cliente.data;
  const minha = distribuir || c.responsavel === eu.email;
  const editavel = minha && !c.arquivado;
  const jornada = (versoes.data ?? []).filter((v, i, todas) => v.valor && v.valor.fase !== todas[i + 1]?.valor?.fase).map(v => v.valor!);

  return <div className="grid gap-6">
    <Link to="/carteira" className="flex w-fit items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" />Carteira</Link>
    <div className="flex flex-wrap items-start justify-between gap-4">
      <div className="flex items-center gap-4">
        <LogoCliente cliente={c} tamanho="lg" />
        <div className="grid gap-1">
          <h1 className="text-2xl font-bold tracking-tight">{c.nome}</h1>
          <div className="flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
            <EtiquetaFase fase={c.fase} /><EtiquetaSaude saude={c.saude} /><span>Responsável: <strong className="text-foreground">{nome(c.responsavel)}</strong></span>
            {c.arquivado && <Badge variant="outline">arquivado</Badge>}
          </div>
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        {editavel && <Button onClick={() => setAberto("interacao")}><MessageSquarePlus />Registrar interação</Button>}
        {editavel && <Button variant="outline" onClick={() => setAberto("editar")}><Pencil />Editar</Button>}
        {editavel && <Button variant="outline" size="icon" aria-label="Logo" title="Logo" onClick={() => setAberto("logo")}><ImageUp /></Button>}
        <Button variant="outline" size="icon" aria-label="Histórico" title="Histórico" onClick={() => setAberto("historico")}><History /></Button>
        {podeArquivar && <Button variant="outline" size="icon" aria-label={c.arquivado ? "Restaurar" : "Arquivar"} title={c.arquivado ? "Restaurar" : "Arquivar"}
          disabled={arquivar.isPending} onClick={() => arquivar.mutate({ versao: c.versao })}>{c.arquivado ? <ArchiveRestore /> : <Archive />}</Button>}
      </div>
    </div>
    <Erro erro={mudarFase.error ?? arquivar.error ?? concluir.error ?? interacoes.error} />

    <div className="grid gap-6 lg:grid-cols-[1fr_1.4fr]">
      <div className="grid content-start gap-6">
        <Card>
          <CardHeader><CardTitle>Dados</CardTitle></CardHeader>
          <CardContent>
            <dl className="grid grid-cols-[8.5rem_1fr] gap-x-3 gap-y-2 text-sm">
              <Dado rotulo="Valor mensal">{moeda(c.valorMensal)}</Dado>
              <Dado rotulo="Segmento">{c.segmento || "—"}</Dado>
              <Dado rotulo="CNPJ ou CPF">{c.documento || "—"}</Dado>
              <Dado rotulo="E-mail">{c.email || "—"}</Dado>
              <Dado rotulo="Telefone">{c.telefone || "—"}</Dado>
              <Dado rotulo="Cliente desde">{dataCurta(c.inicio)}</Dado>
              <Dado rotulo="Renovação">{c.renovacao ? dataCurta(c.renovacao) + " (" + quando(c.renovacao) + ")" : "—"}</Dado>
              <Dado rotulo="Último contato">{c.ultimoContato ? dataCurta(c.ultimoContato) + " (" + quando(c.ultimoContato) + ")" : "nunca"}</Dado>
            </dl>
            {c.observacoes && <p className="mt-4 text-sm whitespace-pre-wrap text-muted-foreground">{c.observacoes}</p>}
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Contatos</CardTitle></CardHeader>
          <CardContent>{c.contatos.length ? <ul className="grid gap-3 text-sm">{c.contatos.map((p, i) => <li key={i}>
            <div className="font-medium">{p.nome}{p.cargo && <span className="font-normal text-muted-foreground"> · {p.cargo}</span>}</div>
            <div className="text-muted-foreground">{[p.email, p.telefone].filter(Boolean).join(" · ") || "Sem e-mail ou telefone"}</div>
          </li>)}</ul> : <p className="text-sm text-muted-foreground">Nenhum contato cadastrado.</p>}</CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-2"><CardTitle>Jornada</CardTitle>
            {editavel && <NativeSelect size="sm" aria-label="Mudar fase" value="" disabled={mudarFase.isPending}
              onChange={e => e.target.value && mudarFase.mutate({ fase: e.target.value as Fase, versao: c.versao })}>
              <NativeSelectOption value="">Mudar fase…</NativeSelectOption>
              {fases.filter(f => f !== c.fase).map(f => <NativeSelectOption key={f} value={f}>{nomesFases[f]}</NativeSelectOption>)}
            </NativeSelect>}
          </CardHeader>
          <CardContent>
            <ol className="flex flex-wrap gap-1.5 pb-4" aria-label="Fases">
              {fases.map(f => <li key={f} className={cn("rounded-full px-2.5 py-1 text-xs", f === c.fase ? "bg-primary font-semibold text-primary-foreground" : "bg-muted text-muted-foreground")}>{nomesFases[f]}</li>)}
            </ol>
            <ol className="grid gap-2 border-l pl-4 text-sm">
              {jornada.map((v, i) => <li key={i} className="relative"><span className="absolute top-1.5 -left-[1.3rem] size-2 rounded-full bg-marca" aria-hidden="true" />
                <strong>{nomesFases[v.fase]}</strong> <span className="text-muted-foreground">desde {dataHora(v.alteradoEm)} · {nome(v.alteradoPor)}</span></li>)}
            </ol>
          </CardContent>
        </Card>
      </div>

      <Card className="content-start">
        <CardHeader><CardTitle>Interações</CardTitle></CardHeader>
        <CardContent>
          {interacoes.data?.length ? <ol className="grid gap-4">{interacoes.data.map(i => <li key={i.id} className="grid gap-1.5 rounded-lg border p-3 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="secondary">{nomesTipos[i.tipo]}</Badge>
              <span className="font-medium">{dataCurta(i.data)}</span>
              <span className="text-muted-foreground">· {nome(i.responsavel)}</span>
              <EtiquetaSentimento sentimento={i.sentimento} />
              <span className="ml-auto flex gap-1">
                {(distribuir || i.responsavel === eu.email) && <Button variant="ghost" size="icon-sm" aria-label="Editar" title="Editar" onClick={() => setEditando(i)}><Pencil /></Button>}
                <Button variant="ghost" size="icon-sm" aria-label="Histórico" title="Histórico" onClick={() => setHistoricoInteracao(i)}><History /></Button>
              </span>
            </div>
            <p className="whitespace-pre-wrap">{i.resumo}</p>
            {i.proximaAcao && <div className={cn("flex flex-wrap items-center gap-2 rounded-md px-2 py-1.5", i.concluida ? "bg-muted text-muted-foreground line-through" : "bg-accent")}>
              <span>Próxima ação: {i.proximaAcao}{i.proximaData && " · até " + dataCurta(i.proximaData)}</span>
              {(distribuir || i.responsavel === eu.email) && <Button variant="ghost" size="xs" className="ml-auto no-underline" disabled={concluir.isPending}
                onClick={() => concluir.mutate({ id: i.id, versao: i.versao, concluida: !i.concluida })}>{i.concluida ? <><RotateCcw />Reabrir</> : <><Check />Concluir</>}</Button>}
            </div>}
          </li>)}</ol> : <p className="text-sm text-muted-foreground">Nenhuma interação registrada ainda.</p>}
        </CardContent>
      </Card>
    </div>

    {aberto === "editar" && <FormCliente cliente={c} fechar={() => setAberto(null)} />}
    {aberto === "logo" && <LogoForm cliente={c} fechar={() => setAberto(null)} />}
    {aberto === "interacao" && <FormInteracao clienteId={c.id} fechar={() => setAberto(null)} />}
    {aberto === "historico" && <Historico<Cliente> titulo={"Histórico de " + c.nome} rota={"clientes/" + c.id + "/historico"} campos={camposCliente} fechar={() => setAberto(null)} />}
    {editando && <FormInteracao interacao={editando} fechar={() => setEditando(null)} />}
    {historicoInteracao && <Historico titulo="Histórico da interação" rota={"interacoes/" + historicoInteracao.id + "/historico"} campos={camposInteracao} fechar={() => setHistoricoInteracao(null)} />}
  </div>;
}

const Dado = ({ rotulo, children }: { rotulo: string; children: ReactNode }) => <><dt className="text-muted-foreground">{rotulo}</dt><dd>{children}</dd></>;
