# Correções da auditoria: arquitetura, contratos e rastreamento de dados

## 1. Objetivo e estado deste documento

Este documento descreve, de forma didática e detalhada, os seis grupos de correções levantados na auditoria do backend Save Point3D. Ele explica não apenas **o que** deve mudar, mas também **de onde cada valor vem**, **quem o recebe**, **como ele é transformado**, **para onde é enviado** e **em qual coluna ou relação do PostgreSQL ele termina**.

> **Estado da integração:** este documento foi revisado depois da consolidação da branch `fix/audit-priorities`. Os nomes de rotas, campos, DTOs, limites e migrations descritos como implementados correspondem ao código da branch. Recomendações futuras e limitações remanescentes são identificadas explicitamente como tais.

O fluxo básico usado em todo o projeto é:

```text
Cliente HTTP
    → Controller do NestJS
    → DTO + ValidationPipe
    → Guard de autenticação/autorização
    → Service com regras de negócio
    → Prisma Client / PrismaService
    → adapter PrismaPg
    → PostgreSQL
```

O Controller traduz HTTP para chamadas de métodos. O Service aplica regras de negócio. O Prisma traduz objetos TypeScript para SQL parametrizado. O PostgreSQL aplica constraints, transações, índices e persistência.

## 2. Vocabulário de sintaxe usado no projeto

Antes das correções, é útil entender os símbolos que aparecem repetidamente.

### 2.1 Decorators do NestJS

Um decorator começa com `@`. Ele adiciona metadados que o NestJS lê durante a inicialização ou durante o tratamento da requisição.

```ts
@Controller('orders')
export class OrdersController {}
```

- `@Controller('orders')` informa que as rotas da classe começam com `/orders`.
- `export` permite que a classe seja importada em outro arquivo.
- `class` declara uma classe.
- `{}` delimita o corpo da classe.

```ts
@Post(':orderId/cancel')
cancel(@Param('orderId') orderId: string) {}
```

- `@Post(...)` registra uma rota HTTP do tipo `POST`.
- `:orderId` declara uma parte variável da URL. Os dois-pontos `:` significam “capture este segmento”.
- Em `/orders/01K3ABC/cancel`, o valor capturado para `orderId` é `01K3ABC`.
- `@Param('orderId')` lê exatamente o parâmetro chamado `orderId`.
- O texto de `@Param('orderId')` precisa coincidir com o nome escrito depois de `:` em `:orderId`.
- `orderId: string` usa o primeiro `:` como separador entre o nome da variável e seu tipo TypeScript. Esse `:` não representa parâmetro de URL.

Outros decorators importantes:

- `@Get('items')`: registra uma rota HTTP `GET /items`.
- `@Patch('users/:userId')`: registra uma alteração parcial via HTTP `PATCH`.
- `@Body() dto`: recebe o corpo JSON já convertido/validado pelo NestJS.
- `@Query('page') page`: recebe `page` da query string, por exemplo `?page=2`.
- `@Headers('idempotency-key') key`: lê um header HTTP específico.
- `@Req() request`: entrega o objeto completo da requisição Express.
- `@Res({ passthrough: true }) response`: permite configurar cookie/header sem impedir que o NestJS serialize o valor retornado.
- `@UseGuards(JwtAuthGuard)`: exige que o guard autorize a requisição.
- `@Roles(RolesTypes.ADMIN)`: registra que a rota requer a role `ADMIN`; o `RolesGuard` é quem lê esse metadado.
- `@CurrentUser() user`: decorator próprio que recupera o payload JWT colocado na requisição pelo guard.

### 2.2 Objetos, spread e shorthand

```ts
const filters = { type, category };
```

É uma abreviação de:

```ts
const filters = {
  type: type,
  category: category,
};
```

Quando nome da propriedade e nome da variável são iguais, JavaScript permite escrever apenas uma vez. Isso se chama *property shorthand*.

```ts
data: { ...dto, postId }
```

É conceitualmente equivalente a:

```ts
data: {
  category: dto.category,
  categoryLabel: dto.categoryLabel,
  name: dto.name,
  price: dto.price,
  // demais propriedades copiadas de dto
  postId: postId,
}
```

`...dto` é o operador spread: copia as propriedades enumeráveis de `dto` para o novo objeto. Propriedades escritas depois do spread vencem em caso de repetição. Por segurança, não se deve espalhar um objeto não validado diretamente no Prisma.

### 2.3 Operadores frequentes

- `?.` é *optional chaining*: interrompe o acesso e retorna `undefined` se o lado esquerdo não existir.
- `??` usa o valor da direita somente quando o da esquerda é `null` ou `undefined`.
- `?` depois de uma propriedade, como `couponCode?: string`, torna a propriedade opcional no TypeScript.
- `!` em `name!: string` informa ao TypeScript que a propriedade será inicializada pelo framework.
- `=>` declara uma função seta.
- `async` declara que a função retorna uma `Promise`.
- `await` aguarda uma `Promise` terminar antes de continuar naquela função.
- `===` compara valor e tipo sem conversão implícita.
- `!==` significa “estritamente diferente”.
- `&&` exige que ambas as condições sejam verdadeiras.
- `||` aceita que pelo menos uma condição seja verdadeira.

### 2.4 Campos escalares, chaves estrangeiras e relações no Prisma

Exemplo simplificado:

```prisma
model Order {
  id     String      @id @default(ulid())
  userId String
  total  Decimal
  user   User        @relation(fields: [userId], references: [id])
  items  OrderItem[]
}
```

- `id`, `userId` e `total` são campos escalares: guardam diretamente texto ou número no registro.
- `userId` também é chave estrangeira: contém o `id` de um `User`.
- `user` é campo de relação do Prisma. Ele facilita navegar até o usuário, mas não é uma segunda coluna `user` na tabela.
- `fields: [userId]` diz qual campo local armazena a chave estrangeira.
- `references: [id]` diz qual campo da tabela relacionada é referenciado.
- `items OrderItem[]` representa a coleção de itens ligados ao pedido.
- `@id` marca a chave primária.
- `@default(ulid())` pede um ULID automaticamente.
- `[]` indica lista; não significa que o PostgreSQL grava necessariamente um array nessa coluna.

## 3. Grupo 1 — visibilidade pública, produtos compráveis e cancelamento

### 3.1 Regra de visibilidade de posts

Uma rota pública nunca deve devolver um post cujo `show` não seja explicitamente `true`. No schema observado, `show` era `Boolean?`, portanto possui três estados possíveis: `true`, `false` e `null`. Usar `show: true` é deliberado: tanto `false` quanto `null` ficam ocultos.

Exemplo de entrada:

```http
GET /posts?type=PRODUCT&category=CATALOGO HTTP/1.1
Host: api.savepoint3d.exemplo
Accept: application/json
```

Fontes dos dados:

| Valor | Exemplo | Origem | Primeiro receptor | Destino |
| --- | --- | --- | --- | --- |
| `type` | `PRODUCT` | query string | `@Query('type')` | filtro `Posts.type` |
| `category` | `CATALOGO` | query string | `@Query('category')` | filtro `Posts.tag` |
| `show` | `true` | regra interna, não vem do cliente | `PostService` | filtro `Posts.show` |

O cliente não pode escolher `show=false` numa rota pública para enxergar rascunhos. A condição de visibilidade nasce no Service porque é uma regra invariável da aplicação.

Implementação conceitual:

```ts
@Get('posts')
getPublicPosts(
  @Query('type') type?: string,
  @Query('category') category?: string,
) {
  return this.postService.showPublicPosts({
    type: type ? parseType(type) : undefined,
    category,
  });
}
```

Para a URL do exemplo, o NestJS realiza conceitualmente:

```ts
controller.getPublicPosts('PRODUCT', 'CATALOGO');
```

O Controller transforma a string `PRODUCT` no enum `PostType.PRODUCT`. Em seguida chama conceitualmente:

```ts
postService.showPublicPosts({
  type: PostType.PRODUCT,
  category: 'CATALOGO',
});
```

No Service, o filtro desejado é:

```ts
where: {
  show: true,
  type: filters.type,
  tag: filters.category,
}
```

O Prisma normalmente ignora propriedades `undefined` em filtros. Assim, se `category` não vier na URL, não se filtra por `tag`; porém `show: true` continua obrigatório.

Fluxo:

```text
GET /posts?type=PRODUCT&category=CATALOGO
    → PostController captura type/category
    → parseType valida e converte PRODUCT
    → PostService acrescenta show=true
    → prisma.posts.findMany(...)
    → SELECT na tabela Posts
    → somente registros publicados na resposta 200
```

Resultado esperado:

```http
HTTP/1.1 200 OK
Content-Type: application/json

[
  {
    "id": "7ccb31d2-5169-40fb-a9be-866949eec072",
    "title": "Catálogo de produtos",
    "type": "PRODUCT",
    "tag": "CATALOGO",
    "show": true
  }
]
```

Erros e segurança:

- Tipo desconhecido deve resultar em `400 Bad Request`, não ser silenciosamente ignorado.
- O Service precisa aplicar a regra mesmo que outro Controller passe a reutilizá-lo.
- As rotas públicas `GET /:user/post` e `GET /:user/post/items` continuam disponíveis e agora também aplicam os filtros de publicação e atividade.
- Se itens forem incluídos junto do post, também devem respeitar `active: true`.

### 3.2 Regra de produto publicamente visível e comprável

Um `PostItem` só deve aparecer no catálogo público e entrar num novo pedido se:

1. `PostItem.active` for `true`;
2. o post pai possuir `Posts.show = true`;
3. o item solicitado realmente existir;
4. houver estoque suficiente quando `stock` não for `null`.

O filtro relacional esperado tem esta forma:

```ts
where: {
  active: true,
  post: {
    show: true,
  },
}
```

`active` é um campo escalar de `PostItem`. `post` é um campo de relação. Por meio dele, o Prisma constrói uma condição que alcança o registro pai usando a FK escalar `postId`.

Exemplo de pedido:

```http
POST /orders HTTP/1.1
Host: api.savepoint3d.exemplo
Authorization: Bearer eyJhbGciOiJIUzI1NiJ9.exemplo
Content-Type: application/json

{
  "items": [
    {
      "productId": "81aab569-89fb-44ab-93ce-7e17923d0800",
      "quantity": 2
    }
  ],
  "couponCode": "SAVE10"
}
```

Fontes dos dados:

| Valor | Exemplo | Origem confiável? | Caminho |
| --- | --- | --- | --- |
| usuário | `01K3USERHENRIQUE` | sim, depois de validar o JWT | header → guard → `authenticatedUser.sub` → `Order.userId` |
| `productId` | UUID acima | não; corpo controlado pelo cliente | body → DTO → consulta `PostItem.id` → `OrderItem.productId` |
| `quantity` | `2` | não; precisa validação | body → DTO → cálculo/decremento → `OrderItem.quantity` |
| cupom | `SAVE10` | não; precisa regra no servidor | body → Service → cálculo de desconto |
| preço | `129.90` | sim, lido do banco | `PostItem.price` → snapshot `OrderItem.unitPrice` |

O `userId` não deve ser aceito no body. Se um cliente pudesse enviar `"userId": "id-de-outra-pessoa"`, conseguiria criar pedidos em nome alheio. O identificador correto vem de `authenticatedUser.sub`, ou seja, do claim `sub` de um JWT cuja assinatura foi validada.

O Service consulta os produtos com o filtro de comprabilidade. Se algum ID não retornar, produz `400 Bad Request` sem revelar se o item está apenas oculto, inativo ou não existe.

### 3.3 Estoque e transação

Para um produto com `stock = 5` e quantidade solicitada `2`, o decremento condicional é conceitualmente:

```ts
await transaction.postItem.updateMany({
  where: {
    id: product.id,
    active: true,
    stock: { gte: quantity },
  },
  data: {
    stock: { decrement: quantity },
  },
});
```

- `gte` significa *greater than or equal*, “maior ou igual”.
- `decrement` produz uma atualização atômica no banco.
- `transaction` é o Prisma Client limitado à transação atual.
- `updated.count === 1` significa que exatamente um produto satisfez as condições.
- `stock = null` continua representando estoque não controlado/ilimitado no modelo implementado.

Resultado esperado no banco:

```text
PostItem.stock: 5 → 3
Order.userId: 01K3USERHENRIQUE
Order.status: PENDING
Order.subtotal: 259.80
Order.discount: 25.98
Order.total: 233.82
OrderItem.productId: 81aab...
OrderItem.unitPrice: 129.90
OrderItem.quantity: 2
OrderItem.lineTotal: 259.80
```

Se o estoque cair entre a leitura inicial e o decremento, `updateMany` atualiza zero linhas. O Service lança uma exceção dentro da transação; o Prisma desfaz também os decrementos anteriores e não cria um pedido parcial.

### 3.4 Cancelamento e reposição de estoque

Exemplo administrativo:

```http
PATCH /admin/orders/01K3ORDER9 HTTP/1.1
Host: api.savepoint3d.exemplo
Authorization: Bearer JWT_DE_UM_ADMIN
Content-Type: application/json

{
  "status": "CANCELLED"
}
```

- `01K3ORDER9` vem do segmento variável `:orderId`.
- `CANCELLED` vem de `@Body()` e deve passar por `@IsEnum(OrderStatus)`.
- a identidade e a role vêm do JWT, nunca do body.

As transições devem ser explícitas. Um mapa conceitual possível é:

```ts
const allowedTransitions = {
  PENDING: ['CONFIRMED', 'CANCELLED'],
  CONFIRMED: ['PRODUCING', 'CANCELLED'],
  PRODUCING: ['SHIPPED', 'CANCELLED'],
  SHIPPED: ['DELIVERED'],
  DELIVERED: [],
  CANCELLED: [],
};
```

Os detalhes exatos dessa máquina de estados devem ser **confirmados na integração**, especialmente se `PRODUCING → CANCELLED` pode repor itens já consumidos fisicamente.

Ao passar pela primeira vez para `CANCELLED`, a mesma transação deve:

1. reler o pedido e seus itens;
2. impedir cancelamento repetido;
3. incrementar o estoque apenas dos produtos que usam estoque finito;
4. atualizar `Order.status` para `CANCELLED`;
5. confirmar tudo junto.

```text
PATCH de cancelamento
    → AdminController captura orderId e body.status
    → JwtAuthGuard valida identidade
    → RolesGuard exige ADMIN
    → AdminService valida a transição
    → prisma.$transaction
        → incrementa PostItem.stock usando cada OrderItem.quantity
        → altera Order.status
    → COMMIT
    → resposta 200
```

Não se deve usar o preço ou a quantidade recebidos do cliente no cancelamento. As quantidades confiáveis são os snapshots de `OrderItem` já gravados.

Riscos importantes:

- dois cancelamentos simultâneos podem repor estoque duas vezes se a condição de status não for atômica;
- produto removido fisicamente quebraria a FK e a reposição; a estratégia atual de desativação evita isso;
- `DELIVERED → CANCELLED` não deve acontecer sem uma regra específica de devolução;
- uma exceção no meio exige rollback integral.

## 4. Grupo 2 — idempotência de pedidos e rate limiting

### 4.1 Por que idempotência é necessária

Imagine que o servidor cria o pedido, mas a conexão cai antes da resposta. O aplicativo repete o `POST`. Sem idempotência, surgem dois pedidos e dois débitos de estoque.

Requisição implementada:

```http
POST /orders HTTP/1.1
Host: api.savepoint3d.exemplo
Authorization: Bearer JWT_VALIDO
Idempotency-Key: checkout-henrique-20260817-0001
Content-Type: application/json

{
  "items": [
    { "productId": "81aab569-89fb-44ab-93ce-7e17923d0800", "quantity": 2 }
  ]
}
```

No Controller:

```ts
create(
  @CurrentUser() authenticatedUser: JwtPayload,
  @Headers('idempotency-key') idempotencyKey: string,
  @Body() dto: CreateOrderDto,
) {
  return this.ordersService.create(
    authenticatedUser.sub,
    idempotencyKey,
    dto,
  );
}
```

Para o exemplo, o NestJS faz conceitualmente:

```ts
ordersService.create(
  '01K3USERHENRIQUE',
  'checkout-henrique-20260817-0001',
  {
    items: [
      {
        productId: '81aab569-89fb-44ab-93ce-7e17923d0800',
        quantity: 2,
      },
    ],
  },
);
```

`@Headers('idempotency-key')` lê o header sem diferenciar maiúsculas/minúsculas, conforme a semântica HTTP. O valor deve ter tamanho e caracteres limitados. Não deve ser um segredo.

### 4.2 Persistência e escopo da chave

A chave precisa ser única por usuário, não necessariamente global. Dois usuários podem gerar a mesma string sem compartilhar pedido.

Modelo implementado:

```prisma
model Order {
  id             String @id @default(ulid())
  userId         String
  idempotencyKey String
  // demais campos

  @@unique([userId, idempotencyKey])
}
```

- `idempotencyKey` é um campo escalar.
- `userId` é campo escalar e FK.
- `@@unique([userId, idempotencyKey])` é uma constraint composta: o par não pode se repetir.
- A constraint no PostgreSQL é indispensável porque uma verificação “consultar e depois criar” isolada sofre corrida.

Fluxo da primeira chamada:

```text
header Idempotency-Key
    → @Headers
    → OrdersService
    → Order.idempotencyKey
    → índice UNIQUE (userId, idempotencyKey)
    → pedido criado e estoque debitado
```

Fluxo da repetição:

```text
mesmo usuário + mesma chave
    → busca pedido existente
    → não debita estoque novamente
    → devolve o mesmo pedido
```

Idealmente deve ser armazenado também um hash canônico da requisição. Assim, reutilizar a chave com um carrinho diferente retorna `409 Conflict`, em vez de devolver silenciosamente o pedido antigo. Exemplo:

```text
chave igual + payload igual     → resposta do pedido original
chave igual + payload diferente → 409 Conflict
```

A implementação atual não armazena `requestHash`: a mesma chave reutilizada com outro body devolve o pedido original. Portanto, o cliente deve gerar uma chave nova para cada intenção de checkout. Persistir e comparar um hash canônico do body permanece como evolução recomendada para transformar reutilização divergente em `409 Conflict`. Tanto a primeira chamada quanto a repetição passam pelo mesmo endpoint `POST`, cuja resposta padrão do NestJS é `201 Created`.

### 4.3 Rate limiting

Rate limiting limita a frequência de chamadas dentro de uma janela. Ele deve proteger especialmente:

- `POST /auth/login` contra força bruta;
- `POST /auth/register` contra criação massiva;
- `POST /auth/refresh` contra abuso de sessão e CPU/rede;
- opcionalmente upload e criação de pedidos.

Exemplo de excesso:

```http
POST /auth/login HTTP/1.1
Host: api.savepoint3d.exemplo
Content-Type: application/json

{ "user": "henrique", "password": "tentativa-incorreta" }
```

Resposta esperada após atingir o limite:

```http
HTTP/1.1 429 Too Many Requests
Content-Type: application/json
Retry-After: 60

{
  "statusCode": 429,
  "message": "Muitas tentativas. Tente novamente mais tarde."
}
```

No NestJS, `ThrottlerModule` configura armazenamento, janela e limite; `ThrottlerGuard` executa a decisão. Um decorator por rota pode tornar login mais restritivo que rotas comuns. Os números exatos — por exemplo, 5 tentativas por minuto — precisam ser **confirmados na integração**.

Segurança e operação:

- limitar apenas por IP pode punir vários usuários atrás de um NAT;
- limitar apenas por username permite distribuir ataques usando nomes diferentes;
- uma estratégia madura combina IP, identidade quando autenticada e observabilidade;
- atrás de NGINX/proxy, `trust proxy` precisa ser configurado com precisão; confiar cegamente em `X-Forwarded-For` permite falsificação;
- a resposta de login deve continuar genérica para não revelar se o username existe;
- rate limiting não substitui senhas fortes, Argon2, monitoramento ou bloqueio adaptativo.

## 5. Grupo 3 — cookie/prefixo e separação das credenciais Prisma

### 5.1 Cookie de refresh e prefixo global

O cookie de refresh usa a opção `path`. O navegador só envia o cookie quando o caminho da requisição começa com esse valor.

```ts
response.cookie('savepoint3d_refresh', refreshToken, {
  httpOnly: true,
  secure: true,
  sameSite: 'strict',
  path: '/api/auth',
});
```

Se a aplicação expuser `POST /auth/refresh`, mas o cookie estiver restrito a `/api/auth`, o navegador não o enviará. Há duas soluções coerentes:

1. configurar `app.setGlobalPrefix('api')`, tornando as rotas `/api/auth/...`;
2. manter rotas sem prefixo e mudar o cookie para `path: '/auth'`.

A implementação adotou o prefixo global como fonte de verdade:

```ts
app.setGlobalPrefix('api');
```

Com `@Controller('auth')` e `@Post('refresh')`, a URL final torna-se:

```text
/api + /auth + /refresh = /api/auth/refresh
```

Exemplo completo:

```http
POST /api/auth/refresh HTTP/1.1
Host: api.savepoint3d.exemplo
Cookie: savepoint3d_refresh=VALOR_OPACO
```

Origem e destino:

- o navegador lê sua própria jarra de cookies;
- o atributo `Path=/api/auth` autoriza o envio nessa URL;
- `@Req()` fornece `request.headers.cookie` ao Controller;
- `readRefreshCookie` separa os pares e decodifica o valor;
- o Service calcula SHA-256;
- o hash procura `RefreshSession.tokenHash`;
- um novo refresh token é gerado e o hash armazenado é rotacionado;
- o token puro volta apenas em `Set-Cookie`, nunca em JSON ou no banco.

`httpOnly: true` bloqueia leitura por JavaScript do navegador. `secure: true` exige HTTPS. `sameSite: 'strict'` reduz envio em navegação entre sites e ajuda contra CSRF, mas pode afetar integrações em domínios distintos. Esses atributos não substituem CORS correto.

### 5.2 Duas identidades técnicas do PostgreSQL

Conforme `docs/contexto-postgresql-docker-codex.md`, as identidades da aplicação são diferentes das roles `USER`, `MOD` e `ADMIN` do CMS.

```text
Pessoa henrique / role ADMIN no CMS
    → JWT validado pelo NestJS
    → PrismaService
    → conexão compartilhada como app_runtime
    → PostgreSQL
```

Separação recomendada:

| Credencial | Variável | Uso | Pode alterar schema? |
| --- | --- | --- | --- |
| `app_runtime` | `DATABASE_URL` | backend rodando | não |
| `app_user` | `MIGRATION_DATABASE_URL` | Prisma CLI/migrations | sim |
| `app_user` em shadow DB | `SHADOW_DATABASE_URL` | `migrate dev` | apenas no banco shadow |

Exemplo sem senha real:

```env
DATABASE_URL="postgresql://app_runtime:SENHA_RUNTIME@127.0.0.1:5433/app_db?schema=public"
MIGRATION_DATABASE_URL="postgresql://app_user:SENHA_MIGRATION@127.0.0.1:5433/app_db?schema=public"
SHADOW_DATABASE_URL="postgresql://app_user:SENHA_MIGRATION@127.0.0.1:5433/app_db_shadow?schema=public"
```

Nunca copie valores reais para documentação, commit, logs, prints ou respostas. Caracteres reservados da senha precisam de percent-encoding na URL.

O backend em runtime faz:

```ts
const connectionString = config.getOrThrow<string>('DATABASE_URL');
const adapter = new PrismaPg({ connectionString });
super({ adapter });
```

- `getOrThrow<string>` lê a variável e falha cedo se estiver ausente.
- `<string>` é um parâmetro genérico TypeScript: descreve o tipo esperado.
- `new PrismaPg(...)` cria o adapter PostgreSQL.
- `super({ adapter })` chama o construtor da classe pai `PrismaClient`.

Já o CLI deve preferir migration:

```ts
url:
  process.env['MIGRATION_DATABASE_URL'] ??
  process.env['DATABASE_URL'],
```

`??` permite fallback para desenvolvimento, mas produção deve fornecer explicitamente a variável de migration. O risco auditado estava em scripts com `prisma.config.dev.ts` lendo somente `DATABASE_URL`. A integração precisa garantir que um comando de migration não use por engano a role limitada — ou, pior, que runtime use a role proprietária.

### 5.3 Migration e privilégios

Uma migration é uma alteração versionada da estrutura do banco: criar coluna, índice, constraint ou tabela. Ela não é uma alteração de dados comum feita por uma requisição HTTP.

Fluxo:

```text
npx prisma migrate deploy
    → prisma.config.ts
    → MIGRATION_DATABASE_URL
    → login PostgreSQL como app_user
    → executa SQL em prisma/migrations
    → registra migration aplicada
```

Depois de uma migration criar objetos, `app_runtime` precisa receber os privilégios previstos. O contexto recomenda `ALTER DEFAULT PRIVILEGES` para objetos futuros e reaplicação de `GRANT` nos existentes.

Checklist sem revelar segredos:

```sql
SELECT current_user, current_database();
```

Esperado no backend:

```text
current_user     = app_runtime
current_database = app_db
```

Uma tentativa de `CREATE TABLE` com `app_runtime` deve falhar com `permission denied`. Isso prova que uma exploração do backend não ganha automaticamente poder para alterar o schema.

## 6. Grupo 4 — username case-insensitive e valores monetários

### 6.1 Normalização de username

Registro, login e edição administrativa aplicam a mesma transformação. Para o valor concreto `Henrique_3D`, a representação canônica é `henrique_3d`.

Exemplo:

```http
PATCH /api/admin/users/01K3USER9 HTTP/1.1
Host: api.savepoint3d.exemplo
Authorization: Bearer JWT_DE_ADMIN
Content-Type: application/json

{
  "user": "Henrique_3D"
}
```

Rastreamento:

```text
"Henrique_3D" no body
    → @Body() UpdateAdminUserDto
    → ValidationPipe valida tamanho/caracteres
    → AdminService normaliza com trim/lowercase
    → "henrique_3d"
    → consulta de duplicidade
    → User.user no PostgreSQL
```

`trim()` remove espaços no começo/fim. `toLowerCase()` converte as letras para minúsculas. A ordem e a política Unicode devem ser uniformes.

Somente consultar com `mode: 'insensitive'` não basta contra concorrência:

```text
requisição A consulta e não encontra
requisição B consulta e não encontra
A insere
B tenta inserir
```

Por isso o banco precisa de uma garantia de unicidade compatível com a normalização. Se todos os caminhos sempre gravarem minúsculas, `@unique` em `User.user` protege a forma canônica. Alternativas incluem índice único sobre `lower(user)` ou `citext`; essas opções exigem migration e a escolha final deve ser **confirmada na integração**.

Quando o PostgreSQL rejeitar uma corrida com Prisma `P2002`, a API deve converter o erro para:

```http
HTTP/1.1 409 Conflict

{
  "statusCode": 409,
  "message": "Nome de usuário indisponível"
}
```

Não se deve transformar isso em `500 Internal Server Error`, porque é um conflito esperado do domínio.

### 6.2 Valores monetários

Dinheiro não deve depender de ponto flutuante binário. JavaScript representa `0.1 + 0.2` de maneira que pode não ser exatamente `0.3`. O Prisma usa `Decimal` no modelo, mas converter cedo para `Number` pode perder a garantia.

Entrada administrativa:

```http
POST /api/admin/products HTTP/1.1
Authorization: Bearer JWT_DE_ADMIN
Content-Type: application/json

{
  "category": "miniaturas",
  "categoryLabel": "Miniaturas",
  "name": "Dragão articulado",
  "price": "129.90",
  "stock": 5
}
```

O preço é string de propósito: JSON não possui tipo decimal exato. A validação precisa garantir:

- formato decimal válido;
- no máximo duas casas decimais;
- valor estritamente maior que zero ou mínimo definido pelo domínio;
- teto coerente para evitar overflow e abuso;
- ausência de notação científica se não for suportada;
- escala compatível com a coluna `Decimal` do Prisma.

Exemplo de destino:

```text
"129.90" (HTTP string)
    → DTO valida formato e faixa
    → Prisma.Decimal ou string aceita pelo Prisma
    → PostItem.price DECIMAL no PostgreSQL
    → snapshot OrderItem.unitPrice DECIMAL
```

O cálculo pode seguir uma destas estratégias:

1. manter `Prisma.Decimal` durante toda a operação;
2. converter uma string validada para centavos inteiros sem passar por ponto flutuante.

Exemplo em centavos:

```text
"129.90" → 12990 centavos
12990 × 2 → 25980 centavos
10% → 2598 centavos
total → 23382 centavos → "233.82"
```

Se a integração mantiver `Math.round(Number(price) * 100)`, deve haver testes de borda. A opção Decimal é preferível para valores arbitrários. Deve ser definida também uma política de arredondamento para desconto; por exemplo, meia unidade arredondada para cima. **Confirmar na integração** limites e estratégia final.

Campos:

- `PostItem.price`: preço corrente do catálogo;
- `OrderItem.unitPrice`: snapshot do preço no momento da compra;
- `OrderItem.lineTotal`: `unitPrice × quantity` daquele item;
- `Order.subtotal`: soma das linhas antes do desconto;
- `Order.discount`: desconto concedido;
- `Order.total`: `subtotal - discount`.

O pedido não deve ser recalculado com o preço atual do produto em leituras futuras; o snapshot preserva o histórico.

## 7. Grupo 5 — testes unitários, e2e e invariantes

### 7.1 O que cada tipo de teste prova

- **Unitário:** testa um Service isolado com Prisma simulado. É rápido e explica decisões de negócio.
- **Integração:** usa banco real ou isolado para provar constraints, transações e comportamento Prisma/PostgreSQL.
- **E2E:** sobe a aplicação NestJS e envia HTTP com `supertest`, cobrindo Controller, pipes, guards, Services e resposta.

O teste e2e inicial de `GET /` comprova apenas a rota básica. Ele não protege as regras críticas.

### 7.2 Configuração que precisa existir

O script:

```json
"test:e2e": "jest --config ./test/jest-e2e.json"
```

manda o Jest carregar uma configuração separada. Nela:

```json
    "testRegex": ".*\\\\.e2e-spec\\\\.ts$"
```

significa: execute arquivos cujo nome termina em `.e2e-spec.ts`. Os pontos estão escapados como `\\.` porque, em expressão regular, um ponto sem escape significa “qualquer caractere”.

Existe também um risco de compatibilidade entre Jest 30 e `ts-jest` 29; alinhar versões ou usar um transformador oficialmente compatível evita falhas estranhas que não vêm da regra de negócio.

### 7.3 Invariantes obrigatórios

Um invariante é uma condição que precisa permanecer verdadeira em qualquer caminho válido.

1. Rota pública nunca devolve `Posts.show != true`.
2. Rota pública nunca devolve `PostItem.active = false` nem item de post oculto.
3. Pedido nunca aceita produto inativo/oculto.
4. Pedido pertence ao `sub` do JWT, não a um ID enviado pelo cliente.
5. Estoque nunca fica negativo.
6. Falha durante pedido desfaz todos os decrementos.
7. Mesma chave idempotente não cria segundo pedido.
8. Mesma chave com payload diferente é rejeitada.
9. Cancelamento válido repõe estoque exatamente uma vez.
10. Transição de status inválida é rejeitada.
11. Usuário comum não acessa rota administrativa.
12. Username é único independentemente de maiúsculas/minúsculas.
13. Refresh token rotacionado não pode ser reutilizado.
14. Usuário bloqueado/deletado não renova sessão.
15. Dinheiro conserva subtotal, desconto e total segundo a política de arredondamento.

### 7.4 Exemplo e2e de autorização e autoria

```ts
await request(app.getHttpServer())
  .post('/api/orders')
  .set('Authorization', `Bearer ${accessTokenDeHenrique}`)
  .set('Idempotency-Key', 'checkout-001')
  .send({
    userId: 'id-de-outra-pessoa',
    items: [{ productId, quantity: 1 }],
  })
  .expect(400);
```

- `.post(...)` escolhe método e URL.
- `.set(...)` adiciona headers.
- crases em `` `Bearer ${token}` `` criam uma *template string*; `${...}` insere o valor da variável.
- `.send(...)` serializa o objeto como JSON.
- `.expect(400)` afirma o status esperado.

Como o `ValidationPipe` usa `whitelist: true` e `forbidNonWhitelisted: true`, o campo extra `userId` deve ser rejeitado. Em outro teste, sem esse campo, deve-se consultar o banco e confirmar que `Order.userId` é o `sub` de Henrique.

### 7.5 Exemplo de concorrência

Com `stock = 1`, dispare duas compras ao mesmo tempo:

```ts
const [first, second] = await Promise.all([
  createOrder('key-a'),
  createOrder('key-b'),
]);
```

- `Promise.all` inicia/aguarda as duas Promises em conjunto.
- `[first, second]` é desestruturação de array: associa a primeira resposta a `first` e a segunda a `second`.

Resultado esperado:

```text
uma compra bem-sucedida
uma compra rejeitada por estoque
PostItem.stock = 0
quantidade de Order criada = 1
```

Um mock unitário não prova concorrência SQL; este caso deve rodar contra PostgreSQL de teste.

### 7.6 Isolamento do banco de testes

Nunca rode testes destrutivos no banco de desenvolvimento ou produção. Use URL e banco próprios, por exemplo `app_db_test`, sem registrar a senha. A preparação pode aplicar migrations, semear dados conhecidos e limpar somente esse banco validado.

Cada teste deve controlar seus dados:

```text
arrange: cria Henrique, produto publicado e estoque 5
act: envia POST /api/orders
assert: verifica HTTP, Order, OrderItem e estoque
cleanup: remove dados apenas do banco de teste
```

`beforeAll` serve para preparação uma vez por suíte; `beforeEach`, antes de cada teste; `afterEach`, limpeza individual; `afterAll`, encerramento da aplicação e conexão.

## 8. Grupo 6 — paginação, uploads, lifecycle, módulos e documentação operacional

### 8.1 Paginação

Listagens sem limite permitem respostas cada vez maiores. Contrato sugerido:

```http
GET /api/admin/orders?page=2&pageSize=20 HTTP/1.1
Authorization: Bearer JWT_DE_ADMIN
Accept: application/json
```

Fontes:

| Valor | Exemplo | Captura | Transformação | Prisma |
| --- | --- | --- | --- | --- |
| `page` | `2` | `@Query('page')` | string → inteiro validado | cálculo de `skip` |
| `pageSize` | `20` | `@Query('pageSize')` | string → inteiro, máximo aplicado | `take` |

Com páginas baseadas em 1:

```text
skip = (page - 1) × pageSize
skip = (2 - 1) × 20 = 20
take = 20
```

Consulta conceitual:

```ts
await prisma.$transaction([
  prisma.order.findMany({
    skip: 20,
    take: 20,
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
  }),
  prisma.order.count(),
]);
```

O segundo critério `id` estabiliza a ordenação quando dois registros possuem o mesmo `createdAt`. Para grande volume ou dados muito mutáveis, paginação por cursor é preferível; para o painel atual, offset pode ser suficiente. Confirmar estratégia e limites (`pageSize` padrão/máximo) na integração.

Resposta sugerida:

```json
{
  "data": [],
  "meta": {
    "page": 2,
    "pageSize": 20,
    "total": 57,
    "totalPages": 3
  }
}
```

### 8.2 Upload seguro

Exemplo:

```http
POST /api/uploads/images HTTP/1.1
Host: api.savepoint3d.exemplo
Authorization: Bearer JWT_DE_ADMIN
Content-Type: multipart/form-data; boundary=----SavePointBoundary

------SavePointBoundary
Content-Disposition: form-data; name="image"; filename="dragao.png"
Content-Type: image/png

[bytes do arquivo]
------SavePointBoundary--
```

`FileInterceptor('image')` procura o campo multipart chamado exatamente `image`. `@UploadedFile()` recebe o arquivo processado pelo Multer. O nome precisa coincidir, assim como `:user` precisa coincidir com `@Param('user')`.

O MIME `image/png` enviado pelo cliente não é confiável: ele é apenas uma declaração. A correção precisa verificar a assinatura mágica dos bytes, por exemplo os bytes iniciais próprios de PNG, JPEG, WebP ou GIF. A extensão final deve ser derivada do tipo detectado, nunca do nome original.

Fluxo seguro:

```text
multipart + JWT
    → JwtAuthGuard
    → RolesGuard exige ADMIN
    → limite de bytes antes/de durante armazenamento
    → inspeção real do conteúdo
    → nome aleatório com randomUUID
    → armazenamento fora de caminhos executáveis
    → URL pública controlada
```

Cuidados:

- limite de 5 MiB deve ser aplicado também na infraestrutura/proxy;
- nome original não deve virar caminho de destino, evitando path traversal;
- SVG merece tratamento separado por conter scripts/links;
- imagens podem conter payloads maliciosos e metadados; reprocessar com biblioteca de imagem oferece defesa adicional;
- servir `/uploads` diretamente torna o conteúdo público; isso deve ser uma decisão consciente;
- em múltiplas instâncias, disco local não é armazenamento compartilhado;
- remover arquivo órfão e fazer backup exigem política operacional.

### 8.3 Lifecycle do Prisma

O PrismaService deve encerrar o pool ao finalizar a aplicação. Conceitualmente:

```ts
@Injectable()
export class PrismaService
  extends PrismaClient
  implements OnModuleDestroy
{
  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }
}
```

- `extends PrismaClient` herda os métodos gerados, como `user.findMany`.
- `implements OnModuleDestroy` obriga a classe a cumprir a interface do NestJS.
- `onModuleDestroy` é chamado no encerramento controlado do módulo.
- `$disconnect()` fecha conexões do pool.
- `Promise<void>` significa que a função é assíncrona e não devolve um valor útil.

O bootstrap deve habilitar shutdown hooks:

```ts
app.enableShutdownHooks();
```

Assim, sinais de encerramento podem iniciar a sequência de limpeza. Confirmar comportamento no ambiente Windows, Docker e processo de produção.

Também é recomendável que falha ao ocupar todas as portas encerre com erro, em vez de terminar silenciosamente. Incrementar a porta automaticamente pode ser conveniente localmente, mas é perigoso em produção porque health checks e proxy esperam uma porta fixa.

### 8.4 Módulos por domínio

O `AppModule` observado registra diretamente vários controllers/services. A organização recomendada é:

```text
AppModule
├── DataBaseModule (global ou importado explicitamente)
├── AuthModule
├── PostsModule
├── OrdersModule
├── AdminModule
└── UploadsModule
```

Exemplo:

```ts
@Module({
  controllers: [OrdersController],
  providers: [OrdersService],
  exports: [OrdersService],
})
export class OrdersModule {}
```

- `controllers` lista classes que recebem HTTP.
- `providers` lista dependências gerenciadas pelo container de injeção.
- `exports` torna um provider disponível a módulos que importem `OrdersModule`; deve ser omitido se ninguém precisar dele fora.
- `imports` declara módulos dos quais este módulo depende.

Separar módulos não é apenas estética: torna fronteiras e dependências visíveis, facilita testes e evita que um Controller esquecido seja registrado sem guards. O antigo `UserController`, por exemplo, precisa ser revisado antes de qualquer registro.

### 8.5 Documentação operacional mínima

O README e documentos operacionais devem registrar, sem segredos:

- versão do Node e comandos de instalação;
- variáveis obrigatórias e finalidade de cada uma;
- prefixo HTTP adotado;
- como gerar/aplicar migrations;
- diferença entre `app_runtime`, `app_user` e roles do CMS;
- como executar lint, build, unitários e e2e;
- dependência de um banco exclusivo de testes;
- política de upload e diretório persistente;
- limites de rate limiting e comportamento atrás de proxy;
- estratégia de backup e restauração;
- endpoints de saúde, se existirem.

Não documentar valores reais de JWT secret, URLs com senha, refresh tokens ou credenciais PostgreSQL.

## 9. Exemplo completo integrando os seis grupos

### 9.1 Entrada

```http
POST /api/orders HTTP/1.1
Host: api.savepoint3d.exemplo
Authorization: Bearer JWT_VALIDADO
Idempotency-Key: checkout-henrique-20260817-0001
Content-Type: application/json

{
  "items": [
    {
      "productId": "81aab569-89fb-44ab-93ce-7e17923d0800",
      "quantity": 2
    }
  ],
  "couponCode": "SAVE10"
}
```

### 9.2 Separação das fontes

- URL: `/api/orders` seleciona `OrdersController.create`.
- Path params: nenhum.
- Query string: nenhuma.
- Headers: JWT e chave idempotente.
- Body: itens e cupom.
- Usuário autenticado: `sub = 01K3USERHENRIQUE`, produzido pela validação do JWT.
- Banco: preço, atividade, publicação e estoque vêm do PostgreSQL.

### 9.3 Caminho de cada valor

```text
JWT
  → JwtAuthGuard valida assinatura/usuário
  → CurrentUser entrega payload
  → payload.sub
  → OrdersService.create(userId, ...)
  → Order.userId (FK para User.id)

Idempotency-Key
  → @Headers
  → validação de formato/tamanho
  → OrdersService
  → Order.idempotencyKey
  → UNIQUE(userId, idempotencyKey)

productId + quantity
  → @Body
  → ValidationPipe/CreateOrderDto
  → busca PostItem ativo e de post publicado
  → decremento condicional de PostItem.stock
  → snapshots em OrderItem

couponCode
  → @Body
  → normalização trim/uppercase
  → regra de cupom no servidor
  → Order.discount
```

### 9.4 Resposta e estado final

```http
HTTP/1.1 201 Created
Content-Type: application/json

{
  "id": "01K3ORDER9",
  "status": "PENDING",
  "subtotal": "259.80",
  "discount": "25.98",
  "total": "233.82",
  "items": [
    {
      "productId": "81aab569-89fb-44ab-93ce-7e17923d0800",
      "unitPrice": "129.90",
      "quantity": 2,
      "lineTotal": "259.80"
    }
  ]
}
```

No banco, pedido, itens, chave idempotente e decremento de estoque são confirmados na mesma transação. Uma repetição retorna o pedido existente sem novo decremento. Na implementação atual, uma repetição com payload diferente também retorna o pedido original; a comparação por hash do payload está registrada como evolução de segurança. Um cancelamento autorizado e válido repõe o estoque exatamente uma vez.

## 10. Checklist de confirmação após integração

- [ ] Todas as consultas públicas exigem `show: true`; itens também exigem `active: true` e post publicado.
- [ ] Criação de pedido recusa item inativo/oculto dentro de uma regra resistente a concorrência.
- [ ] Máquina de estados está documentada e cancelamento repõe estoque uma única vez.
- [ ] Idempotência possui constraint composta no banco e comportamento definido para payload divergente.
- [ ] Limites de throttling estão explícitos e proxy/IP foram configurados corretamente.
- [ ] Prefixo global e `Path` do cookie coincidem exatamente.
- [ ] Runtime usa `DATABASE_URL/app_runtime`; migrations usam `MIGRATION_DATABASE_URL/app_user`.
- [ ] Nenhuma senha real foi versionada ou registrada em log.
- [ ] Registro, login e administração normalizam username da mesma maneira; `P2002` vira `409`.
- [ ] Dinheiro possui limites, precisão e arredondamento definidos.
- [ ] Testes unitários, de integração e e2e cobrem todos os invariantes críticos.
- [ ] Banco de testes é isolado.
- [ ] Paginação possui padrão, máximo e ordenação estável.
- [ ] Upload valida bytes reais, tamanho, nome e estratégia de armazenamento.
- [ ] Prisma desconecta no shutdown e o processo falha claramente quando não consegue iniciar.
- [ ] Controllers e providers estão agrupados em módulos de domínio.
- [ ] README e operação refletem as decisões finais.

Este checklist deve ser fechado com evidência de build, lint, testes e inspection das migrations antes do merge da branch de correção.
