# Orbe

CRM de sucesso do cliente (Customer Success) da Codenity. O time acompanha cada cliente da entrada à renovação: carteira, jornada, interações com próxima ação, carga por responsável e um painel do dia. Nada é apagado: toda mudança fica no histórico e na auditoria.

Feito sobre o boilerplate da Codenity. As regras para quem escreve código estão em [`AGENTS.md`](AGENTS.md) e os passos em [`docs/receitas.md`](docs/receitas.md).

| Tela | O que faz |
|---|---|
| Painel | Clientes ativos, valor mensal, interações em 30 dias, saúde, fases, ações vencidas, clientes sem contato e renovações próximas |
| Carteira | Lista de clientes com responsável, fase, saúde, valor mensal, último contato e renovação, com filtros |
| Ficha do cliente | Dados, contatos, logo opcional, linha do tempo da jornada, interações e versões antigas |
| Jornada | Quadro por fase: Onboarding, Implantação, Adoção, Renovação, Em risco e Cancelado |
| Interações | Reuniões, ligações, e-mails, visitas e mensagens, com próxima ação e prazo |
| Responsáveis | Carga de cada pessoa e transferência de carteira, com aviso por e-mail |
| Usuários, Auditoria, Segurança, Minha conta | Contas, perfis, trilha de mudanças e verificação em duas etapas |

| Parte | Tecnologia |
|---|---|
| Runtime | Bun 1.4.5 |
| Front | React 19, Vite, Tailwind 4, shadcn/ui (Base UI), TanStack Query, Router e Table |
| Dados | immudb (imutável, com histórico de tudo) |
| Tarefas duráveis | DBOS + Postgres |
| Validação | Zod, compartilhado entre API e front |

## Rodar no seu computador

Precisa de: Bun 1.4.5, o executável do [immudb 1.11.2](https://github.com/codenotary/immudb/releases/tag/v1.11.2) e um Postgres (só para o DBOS).

1. Instale as dependências: `bun install`
2. Copie `.env.example` para `.env` e preencha `IMMUDB_EXE`, `DBOS_SYSTEM_DATABASE_URL`, `ADMIN_EMAIL` e `ADMIN_SENHA`. O banco do DBOS é criado sozinho se o usuário do Postgres puder criar bancos. Se outro sistema já usa o immudb local, defina `IMMUDB_PORTA_WEB` e `IMMUDB_PORTA_RPC`.
3. Para ver os e-mails sem mandar de verdade, use o [Mailpit](https://mailpit.axllent.org/) com `SMTP_HOST=127.0.0.1` e `SMTP_PORTA=1025`.
4. Suba a API: `bun run dev` (abre em http://127.0.0.1:3300)
5. Suba o front com recarga automática: `bun run web` e abra http://127.0.0.1:5175. Nesse caso use `ORIGEM=http://127.0.0.1:5175` no `.env`.

## Comandos

| Comando | O que faz |
|---|---|
| `bun run dev` | Sobe a API (e o front compilado) recarregando ao salvar |
| `bun run web` | Front com recarga automática (Vite), usando a API da porta 3300 |
| `bun run check` | Checagem de tipos (TypeScript) |
| `bun test` | Testes. Os de ponta a ponta rodam se `IMMUDB_EXE` e `DBOS_SYSTEM_DATABASE_URL` estiverem definidos |
| `bun run build` | Compila o front em `apps/web/dist` |
| `bun run verificar` | Os três acima, em sequência |
| `bun run migrar situacao` | Mostra a versão dos dados; também `aplicar`, `desfazer` e `refazer` (com o sistema no ar) |

## Produção (Docker)

Cada push na `main` passa pelo CI (checagem, testes com immudb e Postgres de verdade, build) e publica a imagem em `ghcr.io/<conta>/orbe-crm`. Em seguida, o workflow Deploy leva a versão ao servidor por SSH e volta para a anterior se a nova falhar. Ele só roda depois de cadastrar os segredos `DEPLOY_*`. Veja [`docs/deploy.md`](docs/deploy.md).

## Documentação

- [`AGENTS.md`](AGENTS.md): regras para quem escreve código aqui (pessoas e IA)
- [`docs/arquitetura.md`](docs/arquitetura.md): como as peças se encaixam, os módulos do Orbe e a segurança
- [`docs/receitas.md`](docs/receitas.md): módulo novo, migração, tarefa durável, e-mail, componente
- [`docs/deploy.md`](docs/deploy.md): colocar no servidor
- [`docs/proximos-passos.md`](docs/proximos-passos.md): o que ficou para depois
