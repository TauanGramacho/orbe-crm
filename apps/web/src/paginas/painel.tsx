import { useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { diasSemContato, fases, nomesFases, nomesSaudes, saudes, type Painel as DadosPainel } from "@codenity/shared";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { dataCurta, Erro, moeda, quando } from "@/components/comum";
import { EtiquetaSaude, useEquipe } from "@/components/crm";
import { useConsulta } from "@/lib/api";
import { cn } from "@/lib/utils";
import { usePessoa, usePode } from "@/lib/sessao";

function Numero({ rotulo, valor, detalhe }: { rotulo: string; valor: ReactNode; detalhe?: string }) {
  return <Card size="sm"><CardContent className="grid gap-1">
    <span className="text-sm text-muted-foreground">{rotulo}</span>
    <span className="text-3xl font-bold tracking-tight">{valor}</span>
    {detalhe && <span className="text-xs text-muted-foreground">{detalhe}</span>}
  </CardContent></Card>;
}

function Lista<T>({ titulo, itens, vazio, linha }: { titulo: string; itens: T[]; vazio: string; linha: (i: T) => ReactNode }) {
  return <Card>
    <CardHeader><CardTitle>{titulo} <span className="font-normal text-muted-foreground">({itens.length})</span></CardTitle></CardHeader>
    <CardContent>{itens.length ? <ul className="grid gap-2 text-sm">{itens.slice(0, 8).map(linha)}</ul> : <p className="text-sm text-muted-foreground">{vazio}</p>}
      {itens.length > 8 && <p className="mt-2 text-xs text-muted-foreground">E mais {itens.length - 8}.</p>}</CardContent>
  </Card>;
}

export function Painel() {
  const eu = usePessoa();
  const gestor = usePode("clientes.distribuir");
  const { nome } = useEquipe();
  const [meus, setMeus] = useState(!gestor);
  const painel = useConsulta<DadosPainel>("painel" + (meus ? "?responsavel=" + encodeURIComponent(eu.email) : ""));
  const p = painel.data;
  const maior = p ? Math.max(1, ...fases.map(f => p.porFase[f])) : 1;
  const ativos = p ? saudes.reduce((s, x) => s + p.porSaude[x], 0) : 0;

  return <div className="grid gap-6">
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Olá, {eu.nome.split(" ")[0]}!</h1>
        <p className="text-sm text-muted-foreground">Como está {meus ? "a sua carteira" : "a carteira do time"} hoje.</p>
      </div>
      <div className="flex gap-1 rounded-lg bg-muted p-1" role="group" aria-label="Ver carteira">
        <Button size="sm" variant="ghost" className={cn(!meus && "bg-card shadow-xs hover:bg-card")} aria-pressed={!meus} onClick={() => setMeus(false)}>Time todo</Button>
        <Button size="sm" variant="ghost" className={cn(meus && "bg-card shadow-xs hover:bg-card")} aria-pressed={meus} onClick={() => setMeus(true)}>Só os meus</Button>
      </div>
    </div>
    <Erro erro={painel.error} />
    {p && <>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Numero rotulo="Clientes ativos" valor={p.clientes} detalhe="Sem contar os cancelados" />
        <Numero rotulo="Valor mensal da carteira" valor={moeda(p.valorMensal)} />
        <Numero rotulo="Interações nos últimos 30 dias" valor={p.interacoes30} />
        <Numero rotulo="Próximas ações vencidas" valor={p.vencidas.length} detalhe={p.vencidas.length ? "Veja a lista abaixo" : "Tudo em dia"} />
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>Clientes por fase da jornada</CardTitle></CardHeader>
          <CardContent>
            <ul className="grid gap-2.5">
              {fases.map(f => <li key={f} className="grid grid-cols-[7rem_1fr_2.5rem] items-center gap-3 text-sm" title={nomesFases[f] + ": " + p.porFase[f] + " clientes"}>
                <Link to="/jornada" className="hover:underline">{nomesFases[f]}</Link>
                <span className="h-3 rounded-r bg-muted"><span className="block h-3 rounded-r bg-primary" style={{ width: (p.porFase[f] / maior) * 100 + "%" }} /></span>
                <span className="text-right font-medium tabular-nums">{p.porFase[f]}</span>
              </li>)}
            </ul>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Saúde dos clientes ativos</CardTitle></CardHeader>
          <CardContent className="grid gap-4">
            <div className="flex h-3 gap-0.5 overflow-hidden rounded" aria-hidden="true">
              {saudes.filter(s => p.porSaude[s]).map(s => <span key={s} title={nomesSaudes[s] + ": " + p.porSaude[s]}
                className={s === "saudavel" ? "bg-green-600" : s === "atencao" ? "bg-amber-500" : "bg-red-600"} style={{ flexGrow: p.porSaude[s] }} />)}
              {!ativos && <span className="grow bg-muted" />}
            </div>
            <table className="text-sm">
              <caption className="sr-only">Clientes ativos por saúde</caption>
              <tbody>{saudes.map(s => <tr key={s}>
                <th scope="row" className="py-1 text-left font-normal"><EtiquetaSaude saude={s} /></th>
                <td className="py-1 text-right font-medium tabular-nums">{p.porSaude[s]}</td>
                <td className="w-16 py-1 text-right text-muted-foreground tabular-nums">{ativos ? Math.round((p.porSaude[s] / ativos) * 100) + "%" : "—"}</td>
              </tr>)}</tbody>
            </table>
          </CardContent>
        </Card>
      </div>
      <div className="grid gap-6 lg:grid-cols-3">
        <Lista titulo="Próximas ações vencidas" itens={p.vencidas} vazio="Nenhuma ação vencida." linha={v => <li key={v.id} className="grid">
          <Link to="/carteira/$id" params={{ id: v.clienteId }} className="font-medium hover:underline">{v.cliente}</Link>
          <span className="text-muted-foreground">{v.proximaAcao}</span>
          <span className="text-xs font-medium text-red-700">venceu {quando(v.proximaData)} · {nome(v.responsavel)}</span>
        </li>} />
        <Lista titulo={"Sem contato há mais de " + diasSemContato + " dias"} itens={p.semContato} vazio="Todos os clientes tiveram contato recente." linha={c => <li key={c.id} className="grid">
          <Link to="/carteira/$id" params={{ id: c.id }} className="font-medium hover:underline">{c.nome}</Link>
          <span className="text-xs text-muted-foreground">{c.ultimoContato ? quando(c.ultimoContato) : "nunca"} · {nome(c.responsavel)}</span>
        </li>} />
        <Lista titulo="Renovações nos próximos 60 dias" itens={p.renovacoes} vazio="Nenhuma renovação próxima." linha={c => <li key={c.id} className="grid">
          <Link to="/carteira/$id" params={{ id: c.id }} className="font-medium hover:underline">{c.nome}</Link>
          <span className="text-xs text-muted-foreground">{dataCurta(c.renovacao)} ({quando(c.renovacao)})</span>
        </li>} />
      </div>
    </>}
  </div>;
}
