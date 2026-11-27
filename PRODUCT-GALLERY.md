# Galeria de produtos: contrato entre backend e frontend

O frontend está em `../savepoint3d-frontend`. Um produto corresponde a um
`PostItem`, e cada imagem adicional corresponde a um `PostItemImage`.

## Exemplo de edição

```http
PATCH /api/admin/products/product-1
Authorization: Bearer <token-do-administrador>
Content-Type: application/json

{
  "galleryImages": [
    { "imageUrl": "/uploads/frente.webp", "alt": "Vista frontal" },
    { "imageUrl": "/uploads/costas.webp", "alt": "Vista traseira" }
  ]
}
```

`product-1` vem da URL e identifica o item editado. As URLs e descrições vêm
do corpo JSON. A autenticação vem do token; as rotas administrativas exigem
ADMIN. O cliente não escolhe o ID da imagem nem seu vínculo com outro produto.

```text
Formulário administrativo → serviço HTTP do frontend → AdminController
→ DTO e validação → AdminService → Prisma → PostItemImage
```

O service transforma a ordem do array em `position: 0`, `position: 1`, etc.
`postItemId` é a chave estrangeira armazenada na tabela de imagens; o Prisma
preenche esse vínculo pela criação aninhada no produto. `galleryImages` é o
campo de relação: representa a coleção, não uma coluna de texto no produto.

- POST `/api/admin/products` e POST `/api/posts/:postId/items` também aceitam
  `galleryImages` (no segundo caso, dentro de cada objeto de `items`).
- PATCH com o campo omitido preserva a galeria; `[]` limpa a galeria;
  uma lista substitui todos os registros anteriores em uma operação atômica.
  Os IDs das imagens são recriados nessa substituição.
- São aceitas até 20 imagens por item, URLs HTTP(S) ou caminhos iniciados
  com `/`, além de descrição opcional de até 300 caracteres. `null` não é uma lista válida.
- GET `/api/items`, GET `/api/:user/post/items` e GET `/api/admin/products`
  devolvem `galleryImages` ordenada por `position` e `id`. As respostas de
  criação e edição também incluem a galeria.
- Cada imagem retornada contém `id`, `postItemId`, `imageUrl`, `alt`,
  `position`, `createdAt` e `updatedAt`.

## Consumo no frontend

`src/services/product-adapter.ts` centraliza a conversão da resposta: preço
decimal textual vira número, campos opcionais nulos recebem valores adequados
para a interface, e a galeria recebe ordenação. Respostas antigas sem galeria
são tratadas como uma lista vazia.

`ProductDetail` usa essas imagens com a descrição de cada uma. A capa original
é exibida primeiro quando ainda não aparece na galeria. Sem qualquer imagem,
a interface informa que a imagem está indisponível. O painel administrativo
permite adicionar URLs, editar descrições, reordenar e remover imagens.

A galeria armazena referências a arquivos; não recebe bytes nem arquivos em
base64. O upload existente continua em POST `/api/uploads/images`. Remover
uma referência não apaga o arquivo físico. Os filtros de publicação e as
verificações de autenticação existentes continuam sendo usados.

## Aplicação

Antes de executar o backend atualizado, aplicar a migration no banco de destino
com a credencial de migrations configurada:

```sh
npx prisma migrate deploy
npx prisma generate
npm run build
```

Publicar o backend antes do frontend. A migration adiciona uma tabela e preserva
as capas existentes. Ela não copia automaticamente a capa para a galeria.
