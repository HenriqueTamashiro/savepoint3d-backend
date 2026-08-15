# Contexto da configuração PostgreSQL, Docker e Prisma

Este documento registra o contexto da conversa sobre a preparação do PostgreSQL para o projeto `portfolio-cms`. O assunto anterior sobre Blender foi deliberadamente excluído. Senhas reais também não foram registradas.

## Objetivo

Configurar um PostgreSQL em Docker para o backend NestJS/Prisma, criar um banco e usuários com níveis de privilégio separados e fazer o projeto usar uma credencial limitada durante sua execução normal.

## Ambiente observado

- Servidor Linux: Debian 13, codinome `trixie`.
- Host exibido no terminal: `savepoint3d`.
- Docker Engine instalado no Debian.
- Imagem utilizada: PostgreSQL 18 (`postgres:18`; inicialmente foi usado `postgres:latest`).
- Projeto local: `C:\Users\henri\Documentos\Projetos\portfolio-cms`.
- Backend: NestJS 11.
- Persistência: Prisma 7 com `@prisma/adapter-pg` e `pg`.
- A porta `127.0.0.1:5433` respondeu com sucesso a partir do Windows durante a inspeção.

## Correção dos repositórios do Debian

O `apt update` inicialmente apresentava erros 404 porque os repositórios do Docker e do NGINX estavam configurados para Ubuntu, apesar de o sistema ser Debian trixie:

```text
https://download.docker.com/linux/ubuntu trixie
https://nginx.org/packages/ubuntu trixie
```

As URLs adequadas ao sistema são:

```text
https://download.docker.com/linux/debian
https://nginx.org/packages/debian
```

O repositório oficial do Docker foi configurado com:

```text
Types: deb
URIs: https://download.docker.com/linux/debian
Suites: trixie
Components: stable
Architectures: amd64
Signed-By: /etc/apt/keyrings/docker.asc
```

Também foi observado que uma linha de comentário não deve ser escrita como `sudo # comentário`, pois isso executa `sudo` sem um comando. Comentários no shell começam diretamente com `#`.

## Criação do contêiner PostgreSQL

A primeira tentativa publicou a porta `5432` do contêiner na porta `5432` do host:

```bash
-p 5432:5432
```

Ela falhou porque já existia um PostgreSQL instalado diretamente no Debian escutando nessa porta:

```text
0.0.0.0:5432
[::]:5432
processo postgres, PID observado: 174798
```

Para manter o PostgreSQL do host e o PostgreSQL do Docker simultaneamente, o contêiner passou a usar:

```text
127.0.0.1:5433 no host -> 5432 no contêiner
```

O uso de `127.0.0.1` limita a publicação da porta à própria máquina, em vez de expô-la em todas as interfaces de rede.

## Mudança de volume no PostgreSQL 18

A imagem `postgres:latest` passou a apontar para PostgreSQL 18. Nessa versão, montar um volume diretamente em `/var/lib/postgresql/data` provoca uma validação de layout, porque as imagens 18+ usam diretórios específicos por versão.

O destino correto do volume para PostgreSQL 18 é:

```text
/var/lib/postgresql
```

O contêiner funcional foi criado segundo este formato:

```bash
docker run \
  --name savepoint-postgres \
  -e POSTGRES_PASSWORD='SENHA_DO_POSTGRES' \
  -p 127.0.0.1:5433:5432 \
  -v savepoint-postgres18-data:/var/lib/postgresql \
  -d postgres:18
```

Estado conhecido após a correção:

- nome do contêiner: `savepoint-postgres`;
- imagem fixada: `postgres:18`;
- porta externa: `5433`;
- porta interna: `5432`;
- volume: `savepoint-postgres18-data`;
- destino do volume: `/var/lib/postgresql`;
- versão exibida pelo `psql`: PostgreSQL 18.6.

Comandos úteis:

```bash
docker ps
docker ps -a
docker logs savepoint-postgres
docker exec savepoint-postgres pg_isready -U postgres
```

## Uso do psql

Para abrir uma sessão administrativa interativa:

```bash
docker exec -it savepoint-postgres psql -U postgres
```

É necessário usar `-it`, não apenas `-t`, para manter a entrada padrão aberta e permitir a digitação no `psql`.

Comandos SQL e comandos internos do `psql` devem ser enviados separadamente. Exemplo:

```sql
CREATE ROLE app_user WITH LOGIN;
```

Depois:

```sql
\password app_user
```

Atalhos importantes:

- `Ctrl+C`: cancela a consulta atual ou descarta uma entrada incompleta, sem normalmente encerrar a conexão.
- `\r`: limpa o comando SQL que está sendo montado.
- `\q`: encerra o `psql`.
- `ROLLBACK`: desfaz alterações realizadas dentro de uma transação ainda não confirmada.
- `COMMIT`: confirma definitivamente uma transação.

O prompt `postgres-#` ou `app_db->` indica que o `psql` ainda considera o comando incompleto. Um prompt como `app_db=>` indica que ele está pronto para receber um comando novo como usuário comum.

## Banco e usuário já criados

Foram criados:

```text
banco: app_db
proprietário: app_user
```

Comandos utilizados:

```sql
CREATE ROLE app_user WITH LOGIN;
\password app_user
CREATE DATABASE app_db OWNER app_user;
```

A conexão abaixo foi confirmada com sucesso:

```bash
docker exec -it savepoint-postgres psql -U app_user -d app_db
```

O prompt obtido foi:

```text
app_db=>
```

Isso confirma uma conexão ao banco `app_db` como a role comum `app_user`.

Sem `-h`, o `psql` executado dentro do contêiner usa um socket Unix local e pode não solicitar senha. Para testar autenticação TCP por senha dentro do contêiner:

```bash
docker exec -it savepoint-postgres \
  psql -h 127.0.0.1 -U app_user -d app_db -W
```

Para uma aplicação executada no host, os parâmetros são:

```text
host: 127.0.0.1
porta: 5433
banco: app_db
usuário: conforme a finalidade
senha: não registrada neste documento
```

## Separação recomendada de papéis

Não é necessário criar um usuário PostgreSQL para cada usuário humano ou para cada tela da aplicação. As roles do PostgreSQL devem representar serviços e responsabilidades técnicas.

Separação recomendada:

| Role | Finalidade | Nível de acesso |
| --- | --- | --- |
| `postgres` | Administração emergencial | Superusuário |
| `app_user` | Propriedade do banco e migrations | Cria e altera estruturas |
| `app_runtime` | Backend NestJS em execução | Lê e modifica registros, sem migrations |
| `app_readonly` | Relatórios e suporte | Somente leitura |

`app_user` já existe e é proprietário de `app_db`. A criação efetiva de `app_runtime` e `app_readonly` foi recomendada, mas não foi confirmada na conversa. Antes de repetir os comandos, deve-se conferir com `\du`.

Para criar `app_runtime`, se ainda não existir:

```sql
CREATE ROLE app_runtime WITH LOGIN;
\password app_runtime
GRANT CONNECT ON DATABASE app_db TO app_runtime;
```

No banco `app_db`:

```sql
\c app_db

GRANT USAGE ON SCHEMA public TO app_runtime;

GRANT SELECT, INSERT, UPDATE, DELETE
ON ALL TABLES IN SCHEMA public
TO app_runtime;

GRANT USAGE, SELECT
ON ALL SEQUENCES IN SCHEMA public
TO app_runtime;
```

Permissões padrão para tabelas e sequências que `app_user` criar no futuro:

```sql
ALTER DEFAULT PRIVILEGES FOR ROLE app_user
IN SCHEMA public
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO app_runtime;

ALTER DEFAULT PRIVILEGES FOR ROLE app_user
IN SCHEMA public
GRANT USAGE, SELECT ON SEQUENCES TO app_runtime;
```

Para criar uma role de leitura, se necessária:

```sql
CREATE ROLE app_readonly WITH LOGIN;
\password app_readonly
GRANT CONNECT ON DATABASE app_db TO app_readonly;

\c app_db

GRANT USAGE ON SCHEMA public TO app_readonly;
GRANT SELECT ON ALL TABLES IN SCHEMA public TO app_readonly;

ALTER DEFAULT PRIVILEGES FOR ROLE app_user
IN SCHEMA public
GRANT SELECT ON TABLES TO app_readonly;
```

Para reduzir permissões genéricas:

```sql
REVOKE CONNECT ON DATABASE app_db FROM PUBLIC;
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
```

Depois de revogar `CONNECT` de `PUBLIC`, as roles autorizadas precisam recebê-lo explicitamente.

## Diferença entre roles do PostgreSQL e usuários do CMS

O schema Prisma contém o enum:

```prisma
enum RolesTypes {
  USER
  MOD
  ADMIN
}
```

Esses valores são papéis de pessoas dentro do CMS. Eles não devem se transformar em contas PostgreSQL individuais.

```text
Usuário do CMS
    -> autenticação JWT no NestJS
    -> autorização USER/MOD/ADMIN
    -> services do backend
    -> PrismaService
    -> conexão compartilhada como app_runtime
    -> PostgreSQL
```

Portanto:

- `USER`, `MOD` e `ADMIN` controlam o que uma pessoa pode fazer pelas rotas HTTP;
- `app_runtime` controla o que o processo backend inteiro pode fazer no PostgreSQL;
- `app_user` deve ficar fora do processo normal e ser usado somente para migrations;
- `postgres` não deve ser usado pela aplicação.

## Estado atual do projeto observado

O projeto já contém:

- `@nestjs/config`;
- `@prisma/client`;
- `@prisma/adapter-pg`;
- `pg`;
- um `DataBaseModule` global;
- um `PrismaService` que cria `PrismaPg`;
- migrations dentro de `prisma/migrations`;
- `.env` ignorado pelo Git.

Arquivos relevantes:

```text
prisma/schema.prisma
prisma.config.ts
src/database/database.module.ts
src/database/prisma.service.ts
src/app.module.ts
.env
.gitignore
```

O `.env` observado ainda estava configurado, sem registrar sua senha, desta maneira conceitual:

```text
usuário: postgres
host: localhost
porta: 5433
banco: users
```

Ele ainda precisa ser alterado para usar `app_runtime` e `app_db` durante a execução normal.

## Implementação recomendada no NestJS e Prisma

Use duas variáveis:

```env
# Backend em execução
DATABASE_URL="postgresql://app_runtime:SENHA_RUNTIME@127.0.0.1:5433/app_db?schema=public"

# Prisma CLI e migrations
MIGRATION_DATABASE_URL="postgresql://app_user:SENHA_APP_USER@127.0.0.1:5433/app_db?schema=public"
```

Senhas em URLs precisam de percent-encoding quando contêm caracteres reservados como `@`, `:`, `/`, `#` ou `%`.

O arquivo `prisma.config.ts` atualmente usa apenas `DATABASE_URL`. A alteração proposta é:

```ts
import 'dotenv/config';
import { defineConfig } from 'prisma/config';

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
  },
  datasource: {
    url:
      process.env['MIGRATION_DATABASE_URL'] ??
      process.env['DATABASE_URL'],
  },
});
```

Com isso:

```text
npm run start:dev
    -> src/database/prisma.service.ts
    -> DATABASE_URL
    -> app_runtime

npx prisma migrate deploy
    -> prisma.config.ts
    -> MIGRATION_DATABASE_URL
    -> app_user
```

O `PrismaService` recomendado é:

```ts
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client.js';

@Injectable()
export class PrismaService extends PrismaClient {
  constructor(config: ConfigService) {
    const connectionString =
      config.getOrThrow<string>('DATABASE_URL');

    const adapter = new PrismaPg({
      connectionString,
    });

    super({ adapter });
  }
}
```

O `ConfigModule` já é carregado globalmente em `src/app.module.ts`, então o NestJS pode injetar `ConfigService` no construtor.

## Aplicação das migrations

Como `app_db` é novo, as migrations existentes devem ser aplicadas usando a credencial proprietária:

```powershell
cd C:\Users\henri\Documentos\Projetos\portfolio-cms
npx prisma migrate deploy
npx prisma generate
```

Depois, reaplique as permissões sobre objetos existentes, porque os primeiros `GRANT ON ALL TABLES` não atingem tabelas que ainda não existiam:

```sql
\c app_db

GRANT SELECT, INSERT, UPDATE, DELETE
ON ALL TABLES IN SCHEMA public
TO app_runtime;

GRANT USAGE, SELECT
ON ALL SEQUENCES IN SCHEMA public
TO app_runtime;
```

Para usar `prisma migrate dev`, deve-se considerar o shadow database do Prisma. Uma configuração segura é criar um banco separado, de propriedade de `app_user`, e configurar uma `SHADOW_DATABASE_URL`. Isso evita conceder `CREATEDB` à role da aplicação de migrations.

Exemplo administrativo:

```sql
CREATE DATABASE app_db_shadow OWNER app_user;
REVOKE CONNECT ON DATABASE app_db_shadow FROM PUBLIC;
```

No `.env`:

```env
SHADOW_DATABASE_URL="postgresql://app_user:SENHA_APP_USER@127.0.0.1:5433/app_db_shadow?schema=public"
```

E no datasource do `prisma.config.ts`:

```ts
datasource: {
  url:
    process.env['MIGRATION_DATABASE_URL'] ??
    process.env['DATABASE_URL'],
  shadowDatabaseUrl: process.env['SHADOW_DATABASE_URL'],
},
```

## Fluxo de dados no backend

Exemplo conceitual de uma requisição:

```text
POST /auth/register
    -> AuthController recebe body
    -> AuthService valida e gera o hash da senha
    -> PrismaService executa a operação
    -> PrismaPg abre/reutiliza conexão como app_runtime
    -> registro é gravado em app_db
```

O backend não precisa receber a credencial PostgreSQL em controllers ou services. Ela é lida uma vez pelo `PrismaService` a partir de `DATABASE_URL`.

As consultas feitas por `this.prisma.user`, `this.prisma.posts` e demais propriedades do client utilizam a mesma conexão limitada de `app_runtime`.

## Segurança no código da aplicação

- Nunca enviar `DATABASE_URL` ao frontend.
- Nunca registrar a URL completa em logs.
- Nunca versionar `.env`.
- Usar `app_runtime`, não `postgres`, durante a execução normal.
- Usar `app_user` somente em comandos de migration.
- Manter senhas diferentes para `postgres`, `app_user` e `app_runtime`.
- Manter queries parametrizadas; o Prisma já parametriza as operações comuns.
- Armazenar senhas de usuários do CMS apenas como hash Argon2id, nunca em texto puro.
- Em produção, usar TLS, armazenamento seguro de segredos e regras de firewall apropriadas.

## Verificações sugeridas

Conferir roles e banco:

```sql
\du
\l app_db
```

Testar a role de execução:

```bash
docker exec -it savepoint-postgres \
  psql -h 127.0.0.1 -U app_runtime -d app_db -W
```

Confirmar a identidade:

```sql
SELECT current_user, current_database();
```

Resultado esperado:

```text
current_user     = app_runtime
current_database = app_db
```

Depois de existirem tabelas, `app_runtime` deve conseguir executar `SELECT`, `INSERT`, `UPDATE` e `DELETE`, mas uma tentativa de criar uma tabela deve falhar:

```sql
CREATE TABLE nao_deveria_funcionar (id integer);
```

Resultado esperado:

```text
permission denied
```

## Pendências para a próxima sessão

1. Conferir com `\du` se `app_runtime` e `app_readonly` já foram criados.
2. Criar/configurar `app_runtime`, caso ainda não exista.
3. Atualizar o `.env` para `app_runtime@app_db`, sem expor senhas.
4. Alterar `prisma.config.ts` para usar `MIGRATION_DATABASE_URL`.
5. Opcionalmente alterar `PrismaService` para usar `ConfigService.getOrThrow()`.
6. Aplicar as migrations em `app_db` com `npx prisma migrate deploy`.
7. Reaplicar privilégios nas tabelas e sequências existentes.
8. Iniciar o backend e confirmar que ele conecta como `app_runtime`.
9. Se `prisma migrate dev` for utilizado, configurar `app_db_shadow` e `SHADOW_DATABASE_URL`.

## Nota sobre alterações locais

Durante a inspeção, o repositório já possuía diversas alterações rastreadas e arquivos novos não relacionados exclusivamente a esta configuração. Essas mudanças pertencem ao trabalho existente e não devem ser descartadas ou sobrescritas sem revisão.
