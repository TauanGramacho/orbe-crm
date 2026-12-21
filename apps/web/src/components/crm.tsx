import { useState, type ComponentProps, type FormEvent, type ReactNode } from "react";
import { Banknote, Building2, CalendarRange, ContactRound, MessageSquareText, Plus, Trash2, UserCog, type LucideIcon } from "lucide-react";
import {
  fases, nomesFases, nomesSaudes, nomesSentimentos, nomesTipos, saudes, sentimentos, tiposInteracao,
  type ClienteNaCarteira, type Contato, type Fase, type Interacao, type Membro, type Saude, type Sentimento, type Versao,
} from "@codenity/shared";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { Campo, dataCurta, Erro, Esqueleto, Etiqueta, hoje, iniciais, LinhaDoTempo, type Tom } from "@/components/comum";
import { lerFormulario, useAcao, useConsulta } from "@/lib/api";
import { cn } from "@/lib/utils";
import { usePessoa, usePode } from "@/lib/sessao";

export type InteracaoVersao = Interacao & { versao: string };

const tonsFase: Record<Fase, Tom> = { onboarding: "azul", implantacao: "roxo", adocao: "verde", renovacao: "verde", risco: "ambar", cancelado: "cinza" };
const tonsSaude: Record<Saude, Tom> = { saudavel: "verde", atencao: "ambar", critica: "vermelho" };
const tonsSentimento: Record<Sentimento, Tom> = { positivo: "verde", neutro: "cinza", negativo: "vermelho" };

export const EtiquetaFase = ({ fase }: { fase: Fase }) => <Etiqueta tom={tonsFase[fase]}>{nomesFases[fase]}</Etiqueta>;
export const EtiquetaSaude = ({ saude }: { saude: Saude }) => <Etiqueta tom={tonsSaude[saude]}>{nomesSaudes[saude]}</Etiqueta>;
export const EtiquetaSentimento = ({ sentimento }: { sentimento: Sentimento }) => <Etiqueta tom={tonsSentimento[sentimento]} ponto={false}>{nomesSentimentos[sentimento]}</Etiqueta>;

export function LogoCliente({ cliente, tamanho = "sm" }: { cliente: Pick<ClienteNaCarteira, "id" | "nome" | "logo" | "alteradoEm">; tamanho?: "sm" | "lg" }) {
  const caixa = tamanho === "lg" ? "size-14 rounded-2xl text-lg" : "size-9 rounded-full text-xs";
  if (cliente.logo) return <img src={"/api/clientes/" + cliente.id + "/logo?v=" + encodeURIComponent(cliente.alteradoEm)} alt=""
    className={cn("shrink-0 border bg-white object-contain p-1", caixa)} />;
  return <span aria-hidden="true" className={cn("grid shrink-0 place-items-center font-bold text-white gradiente-marca", caixa, tamanho === "lg" && "shadow-botao")}>{iniciais(cliente.nome)}</span>;
}

export function useEquipe() {
  const equipe = useConsulta<Membro[]>("equipe");
  const nomes = new Map((equipe.data ?? []).map(m => [m.email, m.nome]));
  return { lista: equipe.data ?? [], nome: (email: string) => nomes.get(email) ?? (email || "—") };
}

export function Selecao({ opcoes, nomes, className, ...props }: { opcoes: readonly string[]; nomes?: Record<string, string> } & Omit<ComponentProps<"select">, "size">) {
  return <NativeSelect className={cn("w-full", className)} {...props}>
    {opcoes.map(o => <NativeSelectOption key={o} value={o}>{nomes?.[o] ?? o}</NativeSelectOption>)}
  </NativeSelect>;
}

export function SeletorPessoa({ id, valor, aoMudar, vazio, disabled, className }: { id: string; valor: string; aoMudar?: (v: string) => void; vazio?: string; disabled?: boolean; className?: string }) {
  const { lista } = useEquipe();
  const opcoes = lista.some(m => m.email === valor) || !valor ? lista : [{ email: valor, nome: valor, perfil: "" }, ...lista];
  return <NativeSelect id={id} aria-label={vazio} className={cn("w-full", className)} value={valor} disabled={disabled} onChange={e => aoMudar?.(e.target.value)}>
    {vazio !== undefined && <NativeSelectOption value="">{vazio}</NativeSelectOption>}
    {opcoes.map(m => <NativeSelectOption key={m.email} value={m.email}>{m.nome}</NativeSelectOption>)}
  </NativeSelect>;
}

export function Janela({ titulo, descricao, fechar, largo, children }: { titulo: string; descricao?: string; fechar: () => void; largo?: boolean; children: ReactNode }) {
  return <Dialog open onOpenChange={aberto => { if (!aberto) fechar(); }}>
    <DialogContent className={cn("max-h-[92svh] overflow-y-auto", largo ? "sm:max-w-3xl" : "sm:max-w-lg")}>
      <DialogHeader><DialogTitle>{titulo}</DialogTitle>{descricao && <DialogDescription>{descricao}</DialogDescription>}</DialogHeader>
      {children}
    </DialogContent>
  </Dialog>;
}

export function Rodape({ fechar, ocupado, rotulo = "Salvar", erro }: { fechar: () => void; ocupado: boolean; rotulo?: string; erro: unknown }) {
  return <>
    <Erro erro={erro} />
    <DialogFooter><Button type="button" variant="outline" onClick={fechar}>Cancelar</Button><Button type="submit" disabled={ocupado}>{rotulo}</Button></DialogFooter>
  </>;
}

function Grupo({ titulo, icone: Icone, children }: { titulo: string; icone: LucideIcon; children: ReactNode }) {
  return <fieldset className="grid gap-4 rounded-2xl border bg-muted/25 p-4 sm:p-5">
    <legend className="flex items-center gap-2 rounded-full border bg-card px-3 py-1 text-[0.8rem] font-bold shadow-xs"><Icone className="size-3.5 text-marca-escura" />{titulo}</legend>
    {children}
  </fieldset>;
}

export function FormCliente({ cliente, fechar, aoSalvar }: { cliente?: ClienteNaCarteira; fechar: () => void; aoSalvar?: (c: ClienteNaCarteira) => void }) {
  const eu = usePessoa();
  const distribuir = usePode("clientes.distribuir");
  const [responsavel, setResponsavel] = useState(cliente?.responsavel ?? eu.email);
  const [contatos, setContatos] = useState<Contato[]>(cliente?.contatos ?? []);
  const salvar = useAcao<ClienteNaCarteira, Record<string, unknown>>(cliente ? "clientes/" + cliente.id : "clientes", cliente ? "PUT" : "POST");
  const mudarContato = (i: number, campo: keyof Contato, valor: string) => setContatos(contatos.map((c, j) => j === i ? { ...c, [campo]: valor } : c));

  function enviar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    salvar.mutate({ ...lerFormulario(e.currentTarget), responsavel, contatos: contatos.filter(c => c.nome.trim()), ...(cliente && { versao: cliente.versao }) },
      { onSuccess: c => { aoSalvar?.(c); fechar(); } });
  }

  return <Janela titulo={cliente ? "Editar cliente" : "Novo cliente"} descricao={cliente ? undefined : "O cliente entra na carteira. A logo é opcional e pode ser enviada depois."} fechar={fechar} largo>
    <form className="grid gap-5" onSubmit={enviar}>
      <Grupo titulo="Empresa" icone={Building2}>
        <Campo rotulo="Nome da empresa" id="nome"><Input id="nome" name="nome" defaultValue={cliente?.nome} required maxLength={160} autoFocus /></Campo>
        <div className="grid gap-4 sm:grid-cols-2">
          <Campo rotulo="CNPJ ou CPF" id="documento"><Input id="documento" name="documento" defaultValue={cliente?.documento} maxLength={20} /></Campo>
          <Campo rotulo="Segmento" id="segmento"><Input id="segmento" name="segmento" defaultValue={cliente?.segmento} maxLength={80} placeholder="Indústria, saúde, varejo…" /></Campo>
          <Campo rotulo="E-mail" id="email"><Input id="email" name="email" type="email" defaultValue={cliente?.email} /></Campo>
          <Campo rotulo="Telefone" id="telefone"><Input id="telefone" name="telefone" defaultValue={cliente?.telefone} maxLength={30} /></Campo>
        </div>
      </Grupo>
      <Grupo titulo="Acompanhamento" icone={UserCog}>
        <div className="grid gap-4 sm:grid-cols-3">
          <Campo rotulo="Responsável" id="responsavel" dica={distribuir ? undefined : "Só um gestor escolhe outra pessoa."}>
            <SeletorPessoa id="responsavel" valor={responsavel} aoMudar={setResponsavel} disabled={!distribuir} />
          </Campo>
          <Campo rotulo="Fase da jornada" id="fase"><Selecao id="fase" name="fase" opcoes={fases} nomes={nomesFases} defaultValue={cliente?.fase ?? "onboarding"} /></Campo>
          <Campo rotulo="Saúde" id="saude"><Selecao id="saude" name="saude" opcoes={saudes} nomes={nomesSaudes} defaultValue={cliente?.saude ?? "saudavel"} /></Campo>
        </div>
      </Grupo>
      <Grupo titulo="Contrato" icone={Banknote}>
        <div className="grid gap-4 sm:grid-cols-3">
          <Campo rotulo="Valor mensal (R$)" id="valorMensal"><Input id="valorMensal" name="valorMensal" type="number" min={0} step="0.01" defaultValue={cliente?.valorMensal ?? 0} /></Campo>
          <Campo rotulo="Cliente desde" id="inicio"><Input id="inicio" name="inicio" type="date" defaultValue={cliente?.inicio} /></Campo>
          <Campo rotulo="Renovação" id="renovacao"><Input id="renovacao" name="renovacao" type="date" defaultValue={cliente?.renovacao} /></Campo>
        </div>
        <Campo rotulo="Observações" id="observacoes"><Textarea id="observacoes" name="observacoes" defaultValue={cliente?.observacoes} maxLength={2000} /></Campo>
      </Grupo>
      <Grupo titulo="Contatos" icone={ContactRound}>
        {contatos.map((c, i) => <div key={i} className="grid gap-2 rounded-xl border bg-card p-2 sm:grid-cols-[1fr_1fr_1fr_1fr_auto]">
          <Input aria-label="Nome do contato" placeholder="Nome" value={c.nome} maxLength={120} onChange={e => mudarContato(i, "nome", e.target.value)} />
          <Input aria-label="Cargo" placeholder="Cargo" value={c.cargo} maxLength={80} onChange={e => mudarContato(i, "cargo", e.target.value)} />
          <Input aria-label="E-mail do contato" placeholder="E-mail" type="email" value={c.email} onChange={e => mudarContato(i, "email", e.target.value)} />
          <Input aria-label="Telefone do contato" placeholder="Telefone" value={c.telefone} maxLength={30} onChange={e => mudarContato(i, "telefone", e.target.value)} />
          <Button type="button" variant="ghost" size="icon" aria-label="Tirar contato" title="Tirar contato" onClick={() => setContatos(contatos.filter((_, j) => j !== i))}><Trash2 /></Button>
        </div>)}
        {!contatos.length && <p className="text-sm text-muted-foreground">Nenhum contato ainda.</p>}
        {contatos.length < 20 && <Button type="button" variant="outline" size="sm" className="justify-self-start"
          onClick={() => setContatos([...contatos, { nome: "", cargo: "", email: "", telefone: "" }])}><Plus />Acrescentar contato</Button>}
      </Grupo>
      <Rodape fechar={fechar} ocupado={salvar.isPending} erro={salvar.error} />
    </form>
  </Janela>;
}

export function FormInteracao({ interacao, clienteId, fechar }: { interacao?: InteracaoVersao; clienteId?: string; fechar: () => void }) {
  const eu = usePessoa();
  const distribuir = usePode("clientes.distribuir");
  const clientes = useConsulta<ClienteNaCarteira[]>("clientes", !clienteId && !interacao);
  const podeUsar = (c: ClienteNaCarteira) => distribuir || c.responsavel === eu.email;
  const [responsavel, setResponsavel] = useState(interacao?.responsavel ?? eu.email);
  const salvar = useAcao<InteracaoVersao, Record<string, unknown>>(interacao ? "interacoes/" + interacao.id : "interacoes", interacao ? "PUT" : "POST");

  function enviar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    salvar.mutate({ ...lerFormulario(e.currentTarget), responsavel, ...(interacao ? { clienteId: interacao.clienteId, versao: interacao.versao } : clienteId && { clienteId }) },
      { onSuccess: fechar });
  }

  return <Janela titulo={interacao ? "Editar interação" : "Registrar interação"} descricao={interacao ? undefined : "A interação fica no seu nome."} fechar={fechar} largo>
    <form className="grid gap-5" onSubmit={enviar}>
      <Grupo titulo="Conversa" icone={MessageSquareText}>
        {!clienteId && !interacao && <Campo rotulo="Cliente" id="clienteId">
          <NativeSelect id="clienteId" name="clienteId" className="w-full" required defaultValue="">
            <NativeSelectOption value="" disabled>Escolha o cliente</NativeSelectOption>
            {(clientes.data ?? []).filter(podeUsar).map(c => <NativeSelectOption key={c.id} value={c.id}>{c.nome}</NativeSelectOption>)}
          </NativeSelect>
        </Campo>}
        <div className="grid gap-4 sm:grid-cols-3">
          <Campo rotulo="Tipo" id="tipo"><Selecao id="tipo" name="tipo" opcoes={tiposInteracao} nomes={nomesTipos} defaultValue={interacao?.tipo ?? "reuniao"} /></Campo>
          <Campo rotulo="Data" id="data"><Input id="data" name="data" type="date" required defaultValue={interacao?.data ?? hoje()} /></Campo>
          <Campo rotulo="Sentimento" id="sentimento"><Selecao id="sentimento" name="sentimento" opcoes={sentimentos} nomes={nomesSentimentos} defaultValue={interacao?.sentimento ?? "neutro"} /></Campo>
        </div>
        <Campo rotulo="Resumo" id="resumo"><Textarea id="resumo" name="resumo" required maxLength={4000} rows={4} defaultValue={interacao?.resumo} placeholder="O que foi conversado e combinado" /></Campo>
      </Grupo>
      <Grupo titulo="Próxima ação" icone={CalendarRange}>
        <div className="grid gap-4 sm:grid-cols-[2fr_1fr]">
          <Campo rotulo="O que fazer" id="proximaAcao"><Input id="proximaAcao" name="proximaAcao" maxLength={300} defaultValue={interacao?.proximaAcao} placeholder="Opcional" /></Campo>
          <Campo rotulo="Até quando" id="proximaData"><Input id="proximaData" name="proximaData" type="date" defaultValue={interacao?.proximaData} /></Campo>
        </div>
        {distribuir && <Campo rotulo="Responsável pela interação" id="responsavelInteracao">
          <SeletorPessoa id="responsavelInteracao" valor={responsavel} aoMudar={setResponsavel} />
        </Campo>}
      </Grupo>
      <Rodape fechar={fechar} ocupado={salvar.isPending} erro={salvar.error ?? clientes.error} />
    </form>
  </Janela>;
}

export function Historico<T extends { alteradoEm: string; alteradoPor: string; arquivado?: boolean }>({ titulo, rota, campos, fechar }: {
  titulo: string; rota: string; campos: readonly (readonly [string, string, (v: T) => ReactNode])[]; fechar: () => void;
}) {
  const versoes = useConsulta<Versao<T>[]>(rota);
  return <Janela titulo={titulo} descricao="Todas as versões gravadas, da mais nova para a mais antiga." fechar={fechar} largo>
    <Erro erro={versoes.error} />
    {versoes.isPending && <Esqueleto className="h-40 rounded-xl" />}
    <LinhaDoTempo versoes={versoes.data ?? []} campos={campos} />
  </Janela>;
}

async function reduzir(arquivo: File) {
  const imagem = await createImageBitmap(arquivo);
  const escala = Math.min(1, 160 / Math.max(imagem.width, imagem.height));
  const tela = document.createElement("canvas");
  tela.width = Math.max(1, Math.round(imagem.width * escala));
  tela.height = Math.max(1, Math.round(imagem.height * escala));
  tela.getContext("2d")!.drawImage(imagem, 0, 0, tela.width, tela.height);
  const blob = await new Promise<Blob | null>(ok => tela.toBlob(ok, "image/png"));
  if (!blob) throw new Error("Não foi possível ler a imagem.");
  return new File([blob], "logo.png", { type: "image/png" });
}

export function LogoForm({ cliente, fechar }: { cliente: ClienteNaCarteira; fechar: () => void }) {
  const enviar = useAcao<ClienteNaCarteira, FormData>("clientes/" + cliente.id + "/logo");
  const [erro, setErro] = useState<string>();
  async function escolher(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setErro(undefined);
    const arquivo = new FormData(e.currentTarget).get("logo");
    if (!(arquivo instanceof File) || !arquivo.size) return;
    if (!/^image\/(png|jpeg|webp)$/.test(arquivo.type) || arquivo.size > 5 * 1024 * 1024) { setErro("Escolha uma imagem PNG, JPG ou WEBP de até 5 MB."); return; }
    try {
      const dados = new FormData();
      dados.set("logo", await reduzir(arquivo));
      enviar.mutate(dados, { onSuccess: fechar });
    } catch { setErro("Não foi possível ler a imagem."); }
  }
  return <Janela titulo={"Logo de " + cliente.nome} descricao="Opcional. A imagem é reduzida para 160 pixels antes de ser enviada." fechar={fechar}>
    <div className="flex items-center gap-4 rounded-2xl border bg-muted/25 p-4"><LogoCliente cliente={cliente} tamanho="lg" />
      <span className="text-sm text-muted-foreground">{cliente.logo ? "Logo atual" : "Sem logo: mostramos as iniciais."}</span></div>
    <form className="grid gap-4" onSubmit={escolher}>
      <Campo rotulo="Imagem (PNG, JPG ou WEBP, até 5 MB)" id="logo"><Input id="logo" type="file" name="logo" accept="image/png,image/jpeg,image/webp" required /></Campo>
      <Erro erro={erro ? new Error(erro) : enviar.error} />
      <DialogFooter>
        {cliente.logo && <Button type="button" variant="ghost" disabled={enviar.isPending} onClick={() => enviar.mutate(new FormData(), { onSuccess: fechar })}>Tirar logo</Button>}
        <Button type="submit" disabled={enviar.isPending}>Salvar logo</Button>
      </DialogFooter>
    </form>
  </Janela>;
}

const texto = (v: unknown) => String(v ?? "") || "—";

export const camposInteracao = [
  ["tipo", "Tipo", (v: Interacao) => nomesTipos[v.tipo]], ["data", "Data", (v: Interacao) => dataCurta(v.data)], ["resumo", "Resumo", (v: Interacao) => texto(v.resumo)],
  ["sentimento", "Sentimento", (v: Interacao) => nomesSentimentos[v.sentimento]], ["responsavel", "Responsável", (v: Interacao) => texto(v.responsavel)],
  ["proximaAcao", "Próxima ação", (v: Interacao) => texto(v.proximaAcao)], ["proximaData", "Até", (v: Interacao) => dataCurta(v.proximaData)],
  ["concluida", "Concluída", (v: Interacao) => v.proximaAcao ? (v.concluida ? "Sim" : "Não") : "—"],
] as const;
