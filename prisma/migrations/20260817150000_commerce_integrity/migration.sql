-- Existing null visibility values become private before the column is made required.
UPDATE "Posts" SET "show" = false WHERE "show" IS NULL;
ALTER TABLE "Posts" ALTER COLUMN "show" SET DEFAULT false;
ALTER TABLE "Posts" ALTER COLUMN "show" SET NOT NULL;

ALTER TABLE "PostItem" ALTER COLUMN "price" TYPE DECIMAL(12,2);
ALTER TABLE "Order" ALTER COLUMN "subtotal" TYPE DECIMAL(12,2);
ALTER TABLE "Order" ALTER COLUMN "discount" TYPE DECIMAL(12,2);
ALTER TABLE "Order" ALTER COLUMN "total" TYPE DECIMAL(12,2);
ALTER TABLE "OrderItem" ALTER COLUMN "unitPrice" TYPE DECIMAL(12,2);
ALTER TABLE "OrderItem" ALTER COLUMN "lineTotal" TYPE DECIMAL(12,2);

ALTER TABLE "Order" ADD COLUMN "idempotencyKey" TEXT;
UPDATE "Order" SET "idempotencyKey" = 'legacy-' || "id" WHERE "idempotencyKey" IS NULL;
ALTER TABLE "Order" ALTER COLUMN "idempotencyKey" SET NOT NULL;
ALTER TABLE "Order" ADD COLUMN "stockRestoredAt" TIMESTAMP(3);
CREATE UNIQUE INDEX "Order_userId_idempotencyKey_key" ON "Order"("userId", "idempotencyKey");
CREATE UNIQUE INDEX "User_user_case_insensitive_key" ON "User"(LOWER("user"));

ALTER TABLE "Order" ADD CONSTRAINT "Order_idempotency_key_valid" CHECK (
  LENGTH("idempotencyKey") BETWEEN 1 AND 100
);

ALTER TABLE "PostItem" ADD CONSTRAINT "PostItem_price_valid" CHECK ("price" > 0 AND "price" <= 9999999999.99);
ALTER TABLE "PostItem" ADD CONSTRAINT "PostItem_stock_valid" CHECK ("stock" IS NULL OR "stock" >= 0);
ALTER TABLE "Order" ADD CONSTRAINT "Order_money_valid" CHECK (
  "subtotal" >= 0 AND "discount" >= 0 AND "total" >= 0
  AND "subtotal" <= 9999999999.99 AND "discount" <= 9999999999.99 AND "total" <= 9999999999.99
  AND "discount" <= "subtotal" AND "total" = "subtotal" - "discount"
);
ALTER TABLE "OrderItem" ADD CONSTRAINT "OrderItem_values_valid" CHECK (
  "unitPrice" > 0 AND "unitPrice" <= 9999999999.99
  AND "quantity" BETWEEN 1 AND 100
  AND "lineTotal" > 0 AND "lineTotal" <= 9999999999.99
  AND "lineTotal" = "unitPrice" * "quantity"
);
