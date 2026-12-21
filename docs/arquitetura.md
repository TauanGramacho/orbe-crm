# Arquitetura

```
Navegador ──HTTPS──> nginx/Caddy ──> app (Bun)
                                      ├── /api/*  rotas (apps/api)
                                      ├── resto   front compilado (apps/web/dist)
                                      ├──> immudb   dados do sistema (imutável)
                                      └──> Postgres estado das tarefas do DBOS
                                             └── DBOS ──> SMTP, integrações...
```

## Por que immudb

O immudb não apaga nem sobrescreve. Cada gravação vira uma versão nova, e as antigas continuam disponíveis no histórico. Se alguém estragar um dado pela tela, dá para ver e recuperar o que estava antes (veja o histórico na ficha do cliente). A auditoria registra quem fez cada mudança.

O immudb é chave-valor: não tem SQL nem JOIN. Os registros ficam em chaves com prefixo (`app/cliente/<id>`) e são lidos por prefixo. Para buscas frequentes, crie chaves de índice (veja `docs/receitas.md`).

## Por que DBOS (e o Postgres)

O DBOS guarda no Postgres o andamento de cada tarefa (workflow) e de cada etapa. Se o servidor cair no meio de um envio de e-mail ou de uma integração, a tarefa continua de onde parou quando ele voltar, e as etapas que falham são repetidas com espera crescente. O Postgres é **só** do DBOS: os dados do sistema ficam no immudb.

## Segurança que já vem pronta

| Proteção | Onde |
|---|---|
| Senhas com argon2id; mesmo tempo de resposta com ou sem conta | `packages/auth/src/contas.ts` |
| Sessão em cookie HttpOnly + SameSite=Strict (+ Secure com HTTPS); banco guarda só o hash do token | `packages/auth/src/sessoes.ts` |
| Limite de tentativas por IP e por e-mail | `packages/auth/src/limitador.ts` |
| Bloqueio de escrita vinda de outro site (Origin e Sec-Fetch-Site) | `apps/api/src/app.ts` |
| IP real atrás de proxy só de proxies confiáveis | `apps/api/src/rede.ts` |
| Cabeçalhos CSP, nosniff, frame DENY | `apps/api/src/index.ts` |
| Trocar senha, mudar perfil ou desativar derruba as sessões da pessoa | `apps/api/src/rotas/usuarios.ts` |
| Links de senha de uso único, com validade, e token fora do banco do DBOS | `packages/auth/src/contas.ts`, `apps/api/src/tarefas/email.ts` |
| Senha definida por outra pessoa obriga troca no primeiro acesso | `apps/api/src/app.ts` |
| Verificação em duas etapas: código de 6 dígitos por e-mail (10 minutos, 5 tentativas), dispositivo confiável por 30 dias até a senha mudar, exigida pela administração para a equipe ou para todos | `packages/auth/src/verificacao.ts`, `apps/api/src/rotas/auth.ts` |
| Troca de senha em Minha conta só por link no e-mail da própria pessoa | `apps/api/src/rotas/auth.ts` |
| Logo do cliente opcional, reduzida a 160 px no navegador e conferida pelo conteúdo do arquivo (não só pela extensão), até 1 MB, só para quem entrou | `apps/api/src/rotas/clientes.ts`, `apps/web/src/components/crm.tsx` |
| Analista só altera clientes e interações dos quais é responsável; o responsável de uma interação nova é quem está logado, definido no servidor | `apps/api/src/rotas/clientes.ts`, `apps/api/src/rotas/interacoes.ts` |

## Módulos do Orbe

| Módulo | Chave no immudb | Rotas | Tela |
|---|---|---|---|
| Carteira (clientes, contatos, fase, saúde, valor mensal, renovação, logo) | `app/cliente/<id>` | `apps/api/src/rotas/clientes.ts` | `carteira.tsx`, `cliente.tsx` |
| Jornada (mudança de fase com auditoria e histórico) | `app/cliente/<id>` | `POST /api/clientes/:id/fase` | `jornada.tsx` |
| Interações (tipo, data, resumo, sentimento, próxima ação) | `app/interacao/<id>` | `apps/api/src/rotas/interacoes.ts` | `interacoes.tsx` |
| Painel e responsáveis (números calculados na hora, sem gravar) | | `apps/api/src/rotas/painel.ts` | `painel.tsx`, `responsaveis.tsx` |

Quando um cliente passa para outra pessoa (cadastro, edição ou transferência de carteira), ela recebe um aviso por e-mail, enviado por um workflow do DBOS (`apps/api/src/tarefas/carteira.ts`). A logo fica no volume `arquivos`; o registro do cliente guarda só a extensão. Sem contato: cliente ativo sem interação nos últimos 30 dias.

## Deploy

O CI publica a imagem no `ghcr.io`, e o workflow Deploy leva a versão ao servidor por SSH, sobe com `docker compose` e volta para a anterior se a nova não responder. Veja `docs/deploy.md`.

## Perfis

| Perfil | Pode |
|---|---|
| Administrador | Tudo, inclusive usuários, auditoria e segurança (verificação em duas etapas) |
| Gestor de CS (`gestor`) | Ver usuários; toda a carteira, escolher responsáveis, transferir carteiras, arquivar e ver a tela de responsáveis |
| Analista de CS (`usuario`) | Ver toda a carteira; cadastrar clientes (ficam no nome dele); editar, mudar fase e registrar interações só nos clientes dele |

Mude em `packages/shared/src/perfis.ts`.
