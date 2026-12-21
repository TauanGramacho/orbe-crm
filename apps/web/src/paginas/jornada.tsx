import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { fases, nomesFases, type ClienteNaCarteira, type Fase } from "@codenity/shared";
import { Button } from "@/components/ui/button";
import { Cabecalho, Erro, moeda, quando } from "@/components/comum";
import { EtiquetaSaude, LogoCliente, SeletorPessoa, useEquipe } from "@/components/crm";
import { useAcao, useConsulta } from "@/lib/api";
import { usePessoa, usePode } from "@/lib/sessao";

export function Jornada() {
  const eu = usePessoa();
  const distribuir = usePode("clientes.distribuir");
  const { nome } = useEquipe();
  const [responsavel, setResponsavel] = useState("");
  const lista = useConsulta<ClienteNaCarteira[]>("clientes");
  const mover = useAcao<ClienteNaCarteira, { id: string; fase: Fase; versao: string }>(c => "clientes/" + c.id + "/fase");
  const clientes = (lista.data ?? []).filter(c => !responsavel || c.responsavel === responsavel);

  return <>
    <Cabecalho titulo="Jornada" descricao="Em que fase cada cliente está. Mover de fase fica registrado na auditoria e no histórico do cliente."
      acoes={<div className="w-56"><SeletorPessoa id="jornada-responsavel" valor={responsavel} aoMudar={setResponsavel} vazio="Todos os responsáveis" /></div>} />
    <Erro erro={lista.error ?? mover.error} />
    <div className="-mx-1 flex gap-3 overflow-x-auto px-1 pb-2">
      {fases.map((f, posicao) => {
        const daFase = clientes.filter(c => c.fase === f);
        return <section key={f} aria-label={nomesFases[f]} className="grid w-60 shrink-0 content-start gap-2 rounded-xl bg-muted/60 p-2">
          <header className="flex items-baseline justify-between px-1 pt-1">
            <h2 className="text-sm font-semibold">{nomesFases[f]}</h2>
            <span className="text-xs text-muted-foreground">{daFase.length} · {moeda(daFase.reduce((s, c) => s + c.valorMensal, 0))}</span>
          </header>
          {daFase.map(c => {
            const pode = distribuir || c.responsavel === eu.email;
            const anterior = fases[posicao - 1], proxima = fases[posicao + 1];
            return <article key={c.id} className="grid gap-2 rounded-lg border bg-card p-2.5 text-sm shadow-xs">
              <Link to="/carteira/$id" params={{ id: c.id }} className="flex items-center gap-2 font-medium hover:underline"><LogoCliente cliente={c} /><span className="min-w-0 break-words">{c.nome}</span></Link>
              <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground"><EtiquetaSaude saude={c.saude} /><span>{quando(c.ultimoContato)}</span></div>
              <div className="flex items-center justify-between gap-1 text-xs text-muted-foreground">
                <span className="truncate">{nome(c.responsavel)}</span>
                {pode && <span className="flex shrink-0">
                  {anterior && <Button variant="ghost" size="icon-xs" aria-label={"Voltar para " + nomesFases[anterior]} title={"Voltar para " + nomesFases[anterior]}
                    disabled={mover.isPending} onClick={() => mover.mutate({ id: c.id, fase: anterior, versao: c.versao })}><ChevronLeft /></Button>}
                  {proxima && <Button variant="ghost" size="icon-xs" aria-label={"Avançar para " + nomesFases[proxima]} title={"Avançar para " + nomesFases[proxima]}
                    disabled={mover.isPending} onClick={() => mover.mutate({ id: c.id, fase: proxima, versao: c.versao })}><ChevronRight /></Button>}
                </span>}
              </div>
            </article>;
          })}
          {!daFase.length && <p className="px-1 pb-2 text-xs text-muted-foreground">Nenhum cliente.</p>}
        </section>;
      })}
    </div>
  </>;
}
