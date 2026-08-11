# Rotas, parâmetros e relações entre NestJS e Prisma

## Objetivo

Este documento explica como uma requisição para criar um post percorre a aplicação: começa na URL, passa pelo controller e pelo service, chega ao Prisma e termina no banco de dados.

## De onde vem `this.prisma.user`

Considere:

```ts
return this.prisma.user.findMany();
```

Essa expressão pode ser separada em quatro partes:

```text
this
  └── prisma
        └── user
              └── findMany()
```

- `this` representa a instância atual do service.
- `prisma` é a propriedade criada pela injeção do `PrismaService` no construtor.
- `user` é uma propriedade gerada pelo Prisma Client a partir do model `User`.
- `findMany()` é uma operação gerada para consultar vários registros desse model.

No service:

```ts
constructor(private prisma: PrismaService) {}
```

o TypeScript transforma o parâmetro com `private` em uma propriedade da classe. Conceitualmente, isso equivale a:

```ts
private prisma: PrismaService;

constructor(prisma: PrismaService) {
  this.prisma = prisma;
}
```

O NestJS fornece uma instância de `PrismaService`, e ela fica disponível como:

```ts
this.prisma
```

Isso acontece por causa da injeção de dependência do NestJS. Para que o framework possa criar e fornecer essa instância, o `PrismaService` é marcado com:

```ts
@Injectable()
```

e registrado como provider no módulo:

```ts
@Module({
  providers: [PrismaService],
})
export class AppModule {}
```

Cada parte participa do processo:

- `@Injectable()` informa ao NestJS que a classe pode participar do sistema de injeção de dependência.
- `providers: [PrismaService]` registra a classe no container do NestJS.
- O container é o mecanismo que cria e guarda as dependências registradas.
- Quando encontra `constructor(private prisma: PrismaService)`, o NestJS procura esse provider e entrega uma instância.
- A variável local se chama `prisma`, por isso o service acessa a instância por `this.prisma`.

## Como o `PrismaService` herda do client gerado

O `PrismaService` herda do `PrismaClient`, que é gerado pelo Prisma por meio do comando:

```bash
npx prisma generate
```

A herança aparece nesta declaração:

```ts
export class PrismaService extends PrismaClient {}
```

Cada parte significa:

- `export` permite que a classe seja importada em outros arquivos.
- `class` declara uma classe em JavaScript/TypeScript.
- `PrismaService` é o nome da classe criada pelo projeto.
- `extends` significa “herda de”.
- `PrismaClient` é a classe base gerada pelo Prisma.
- `{}` delimita o corpo da classe.

Em linguagem natural:

> Declare e exporte uma classe chamada `PrismaService` que herda os recursos do `PrismaClient`.

Herança significa que `PrismaService` recebe os métodos e propriedades públicos disponibilizados por `PrismaClient`. Por isso, uma instância de `PrismaService` consegue acessar operações como:

```ts
this.prisma.user.findMany();
this.prisma.user.create({ data: dadosDoUsuario });
this.prisma.posts.findMany();
```

O import mostra de qual arquivo a classe gerada está vindo:

```ts
import { PrismaClient } from '../generated/prisma/client.js';
```

Neste projeto, o local de geração é definido no `schema.prisma`:

```prisma
generator client {
  provider     = "prisma-client"
  output       = "../src/generated/prisma"
  moduleFormat = "cjs"
}
```

- `generator client` declara uma configuração de geração chamada `client`.
- `provider = "prisma-client"` seleciona o gerador do Prisma Client.
- `output` define em qual pasta os arquivos gerados serão gravados.
- `moduleFormat = "cjs"` define o formato de módulos usado pelo código gerado.

Quando `npx prisma generate` é executado:

```text
schema.prisma
    → Prisma lê os models
    → gera PrismaClient e tipos TypeScript
    → grava em src/generated/prisma
    → PrismaService importa PrismaClient
    → PrismaService herda dele com extends
```

Ao encontrar no schema:

```prisma
model User {
  id String @id
}
```

o gerador do Prisma cria uma propriedade de acesso com a inicial minúscula:

```text
model User  → prisma.user
model Post  → prisma.post
model Posts → prisma.posts
```

Por isso, `.user` não foi declarado manualmente dentro do service de usuários. Ele veio do código produzido por `prisma generate`.

O comando pode ser lido assim:

- `npx` executa um pacote Node instalado no projeto.
- `prisma` seleciona a CLI do Prisma.
- `generate` manda a CLI gerar novamente o client a partir do schema atual.

Se um model for acrescentado ou renomeado no `schema.prisma`, o client deve ser gerado novamente para que os acessos e tipos correspondentes apareçam no código TypeScript.

## O que faltava no model de posts

Uma versão inicial como:

```prisma
model Posts {
  id       String @id @default(uuid())
  auhtorId String @unique
  author   User   @relation(fields: [auhtorId], references: [id])
}
```

é aceita sintaticamente pelo Prisma, mas possui problemas de modelagem:

1. `auhtorId` contém um erro de digitação; o nome esperado é `authorId`.
2. `@unique` em `authorId` permite apenas um post para cada usuário.
3. O model contém a autoria, mas não possui campos que representem o conteúdo do post.
4. O nome singular `Post` costuma representar melhor um registro do que o plural `Posts`.

Enquanto o schema continuar declarando:

```prisma
model Posts {}
```

o Prisma Client disponibilizará:

```ts
this.prisma.posts
```

Depois que o model for renomeado para:

```prisma
model Post {}
```

e `npx prisma generate` for executado novamente, o acesso gerado passará a ser:

```ts
this.prisma.post
```

Portanto, o nome utilizado depois de `this.prisma.` não é escolhido livremente no service: ele deriva do nome do model presente no `schema.prisma`.

O efeito de:

```prisma
authorId String @unique
```

é criar uma restrição no banco. Depois que o usuário `"01JXYZ"` possuir um post, uma segunda tentativa de inserir outro registro com o mesmo `authorId` falhará. Para a relação comum em que um usuário possui vários posts, o campo não deve ser único:

```prisma
authorId String
```

Uma versão mais completa é:

```prisma
model User {
  id             String @id @default(ulid())
  user           String @unique
  role           String
  hashedPassword String
  posts          Post[]
}

model Post {
  id       String @id @default(uuid())
  title    String
  content  String
  authorId String
  author   User   @relation(fields: [authorId], references: [id])
}
```

Algumas partes importantes dessa sintaxe são:

- `model User` declara um model chamado `User`.
- As chaves `{}` delimitam os campos pertencentes ao model.
- Em `id String`, `id` é o nome do campo e `String` é seu tipo.
- `@id` define o campo como chave primária.
- `@default(ulid())` pede ao banco/Prisma um valor padrão gerado por `ulid()`.
- `@unique` proíbe valores repetidos no campo.
- `Post[]` representa uma lista de posts e indica o lado “um para muitos” da relação.
- O `?` em um campo como `content String?` torna o valor opcional e permite `null`.

Depois de alterar o schema, é necessário atualizar o banco e regenerar o client:

```bash
npx prisma migrate dev --name create_posts
npx prisma generate
```

- `migrate dev` cria e aplica uma migration com as mudanças estruturais.
- `generate` recria as propriedades e os tipos TypeScript do Prisma Client.

O primeiro comando pode ser separado desta forma:

- `npx` executa uma ferramenta Node disponível no projeto.
- `prisma` abre a CLI do Prisma.
- `migrate` seleciona o conjunto de comandos de migrations.
- `dev` cria e aplica a migration no ambiente de desenvolvimento.
- `--name` declara que o próximo valor será o nome descritivo da migration.
- `create_posts` é o nome escolhido para identificar a mudança.

Uma migration altera a estrutura do banco. Já `generate` altera o código do client. São responsabilidades diferentes:

```text
schema.prisma
    ├── migrate dev → atualiza a estrutura do banco
    └── generate    → atualiza o Prisma Client e os tipos
```

## Exemplo completo da requisição

```http
POST /users/henrique/posts
Content-Type: application/json

{
  "title": "Meu primeiro post",
  "content": "Conteúdo do post"
}
```

Essa requisição possui duas fontes principais de dados:

- `henrique` vem da URL e identifica o usuário ao qual o post será relacionado.
- `title` e `content` vêm do body, ou corpo da requisição, e descrevem o post.

Na primeira linha:

```http
POST /users/henrique/posts
```

- `POST` é o método HTTP usado para solicitar a criação de um recurso.
- `/users/henrique/posts` é o caminho da requisição.
- As barras `/` separam os segmentos do caminho.

No header:

```http
Content-Type: application/json
```

- `Content-Type` informa o formato do corpo enviado.
- `application/json` informa que o body está codificado como JSON.

O fluxo é:

```text
POST /users/henrique/posts
          │
          └── @Param('user') produz "henrique"

Body JSON
   │
   └── @Body() produz { title, content }
                  │
                  ▼
        UserService.postUser()
                  │
                  ▼
      Prisma localiza User.user
                  │
                  ▼
         Post é criado e relacionado
```

## Como a rota declara um parâmetro

```ts
@Post('users/:user/posts')
```

Cada parte possui uma função:

- `@Post` é um decorator do NestJS que registra uma rota para requisições HTTP do tipo `POST`.
- `users/:user/posts` é o padrão que a URL precisa seguir.
- Os dois-pontos em `:user` declaram que esse segmento da URL é variável.
- `user` é o nome atribuído ao parâmetro variável.

Assim, nesta URL:

```http
POST /users/henrique/posts
```

o parâmetro `user` recebe:

```ts
"henrique"
```

Em:

```http
POST /users/maria/posts
```

o mesmo parâmetro recebe:

```ts
"maria"
```

Sem os dois-pontos:

```ts
@Post('users/user/posts')
```

`user` seria um texto fixo. Somente `/users/user/posts` corresponderia à rota. Portanto, `:` é o que transforma o segmento em um espaço capaz de receber valores diferentes.

## Como o controller recupera o parâmetro

```ts
@Post('users/:user/posts')
postUser(
  @Param('user') user: string,
  @Body() body: { title: string; content: string },
) {
  return this.userService.postUser(user, body);
}
```

O decorator `@Param` vem do NestJS:

```ts
import { Body, Controller, Param, Post } from '@nestjs/common';
```

Nesta expressão:

```ts
@Param('user') user: string
```

- `@Param('user')` pede ao NestJS o parâmetro de rota chamado `user`.
- Esse nome precisa corresponder ao `:user` declarado na rota.
- O segundo `user` é o nome da variável local que receberá o valor.
- `: string` é a anotação TypeScript que informa que a variável é uma string.

A correspondência é:

```text
users/:user/posts
       └─────── nome declarado na rota

@Param('user')
        └────── nome procurado pelo NestJS
```

Já:

```ts
@Body() body: { title: string; content: string }
```

pede ao NestJS o JSON presente no corpo da requisição.

Para o exemplo completo, o NestJS obtém:

```ts
user === "henrique"

body === {
  title: "Meu primeiro post",
  content: "Conteúdo do post",
}
```

Conceitualmente, o controller faz esta chamada:

```ts
this.userService.postUser("henrique", {
  title: "Meu primeiro post",
  content: "Conteúdo do post",
});
```

A linha que encaminha os valores também pode ser dividida:

```ts
return this.userService.postUser(user, body);
```

- `return` devolve o resultado da chamada para o NestJS, que o transforma na resposta HTTP.
- `this` representa a instância atual do controller.
- `userService` é a dependência injetada no controller.
- `.postUser` seleciona o método que será executado no service.
- Os parênteses `()` realizam a chamada do método.
- `user` é enviado como primeiro argumento.
- `body` é enviado como segundo argumento.
- A vírgula separa os argumentos.

Os argumentos chegam aos parâmetros pela posição:

```text
postUser(user, body)
         │     │
         │     └── segundo argumento → parâmetro data
         └──────── primeiro argumento → parâmetro user
```

## Por que o controller envia ao service

O controller trata a fronteira HTTP:

- registra a rota;
- lê parâmetros da URL;
- lê o body;
- encaminha os valores para a regra de negócio.

O service:

- aplica regras da aplicação;
- monta a operação do Prisma;
- conecta o usuário;
- solicita a criação do post.

Essa separação evita colocar regras de banco e de negócio diretamente no controller.

## Como o service cria a relação

Considerando estes models:

```prisma
model User {
  id             String @id @default(ulid())
  user           String @unique
  role           String
  hashedPassword String
  posts          Post[]
}

model Post {
  id       String @id @default(uuid())
  title    String
  content  String
  authorId String
  author   User   @relation(fields: [authorId], references: [id])
}
```

O service pode receber os dados desta forma:

```ts
async postUser(
  user: string,
  data: { title: string; content: string },
) {
  return this.prisma.post.create({
    data: {
      ...data,
      author: {
        connect: { user },
      },
    },
  });
}
```

Cada parte do método possui um papel:

- `async` declara que o método executa uma operação assíncrona e retorna uma `Promise`.
- `postUser` é o nome do método.
- `user: string` é o primeiro parâmetro e recebe o identificador vindo da rota.
- `data: { title: string; content: string }` é o segundo parâmetro e recebe os dados vindos do body.
- `return` devolve o resultado produzido pelo Prisma.
- `this.prisma` acessa a instância injetada do `PrismaService`.
- `.post` acessa as operações do model `Post` geradas pelo Prisma.
- `.create(...)` solicita a criação de um registro.

A cadeia:

```ts
this.prisma.post.create(...)
```

pode ser lida como:

> Nesta instância do service, acesse o Prisma, selecione o model `Post` e execute a operação de criação.

O objeto externo entregue a `create` possui uma propriedade `data`:

```ts
create({
  data: {
    // campos do novo registro
  },
});
```

O primeiro `data` é o nome exigido pela API do Prisma. Ele indica onde estão os valores usados para criar o registro. A variável `data`, recebida como parâmetro do método, é outra coisa, embora tenha o mesmo nome.

Na versão completa:

```ts
create({
  data: {
    ...data,
  },
});
```

- `data:` à esquerda é a propriedade esperada pelo Prisma.
- `...data` à direita espalha os campos da variável recebida pelo service.

## O significado de `...data`

Se `data` possui:

```ts
{
  title: "Meu primeiro post",
  content: "Conteúdo do post",
}
```

então:

```ts
{
  ...data,
}
```

copia essas propriedades para o novo objeto. A operação enviada ao Prisma equivale a:

```ts
data: {
  title: data.title,
  content: data.content,
  author: {
    connect: {
      user: user,
    },
  },
}
```

Da mesma forma, a abreviação:

```ts
{ user }
```

equivale a:

```ts
{ user: user }
```

A propriedade à esquerda se chama `user`; a variável à direita contém, neste exemplo, `"henrique"`.

## Por que é necessário usar `connect`

No model `Post`, existem dois conceitos relacionados:

```prisma
authorId String
author   User @relation(fields: [authorId], references: [id])
```

- `authorId` é o campo escalar armazenado na tabela `Post`. Ele contém a chave estrangeira.
- `author` é o campo de relação usado pelo Prisma para representar o objeto `User`.
- `fields: [authorId]` informa qual campo local guarda a chave estrangeira.
- `references: [id]` informa que essa chave aponta para o campo `id` de `User`.

Por isso, isto não funciona:

```ts
author: "henrique"
```

`author` não é uma string; ele representa uma relação. O Prisma espera uma instrução de relacionamento:

```ts
author: {
  connect: {
    user: "henrique",
  },
}
```

Em linguagem natural:

> Localize o registro de `User` cujo campo único `user` seja igual a `"henrique"` e use esse registro como autor do novo post.

O campo `user` pode ser usado porque foi declarado com `@unique`:

```prisma
user String @unique
```

O Prisma precisa de um campo único em `connect`, pois deve localizar exatamente um registro.

O caminho completo do valor é:

```text
URL: /users/henrique/posts
    → :user captura "henrique"
    → @Param('user') coloca o valor na variável user
    → controller passa user ao service
    → service monta connect: { user: "henrique" }
    → Prisma procura User.user = "henrique"
    → Prisma encontra o id "01JXYZ"
    → Prisma grava "01JXYZ" em Post.authorId
```

`connect` não cria um novo usuário. Ele conecta o novo post a um usuário que já precisa existir. Isso o diferencia de `create`, que criaria um novo registro relacionado.

## Resultado no banco

Suponha que o banco já contenha:

```text
User
id:   "01JXYZ"
user: "henrique"
```

O Prisma encontra esse usuário e cria aproximadamente:

```text
Post
id:       "uuid-gerado"
title:    "Meu primeiro post"
content:  "Conteúdo do post"
authorId: "01JXYZ"
```

O cliente enviou o nome `henrique`, mas o valor armazenado como chave estrangeira é o `id` correspondente. O Prisma preenche `authorId` por causa do `connect`.

Se o usuário não existir, a conexão falha e o post não é criado.

## Alternativa usando o ID

Também é possível declarar:

```ts
@Post('users/:userId/posts')
```

Aqui:

- `:userId` é o segmento variável;
- `@Param('userId')` recupera seu valor;
- o service conecta diretamente pelo campo `id`.

```ts
author: {
  connect: {
    id: userId,
  },
}
```

Usar o ID costuma ser mais estável, porque um nome de usuário pode ser alterado.

## Consideração de segurança

O parâmetro de rota é útil para compreender e testar o relacionamento, mas não deve ser considerado automaticamente confiável.

Em uma aplicação autenticada, permitir que o cliente escolha:

```http
POST /users/outra-pessoa/posts
```

pode possibilitar a tentativa de publicar em nome de outro usuário. Para criação de conteúdo próprio, o autor normalmente deve ser obtido da identidade autenticada:

```ts
const authenticatedUserId = request.user.id;
```

Assim, a URL e o body descrevem a operação e o conteúdo, enquanto a autenticação determina com segurança quem é o autor.
