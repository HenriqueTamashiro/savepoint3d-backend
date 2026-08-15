/*
  Warnings:

  - Changed the type of `role` on the `User` table. No cast exists, the column would be dropped and recreated, which cannot be done if there is data, since the column is required.

*/
-- CreateEnum
-- A tentativa anterior pode ter criado o enum antes de falhar.
DROP TYPE IF EXISTS "RolesTypes";

CREATE TYPE "RolesTypes" AS ENUM ('USER', 'MOD', 'ADMIN');

ALTER TABLE "User"
ALTER COLUMN "role" DROP DEFAULT,
ALTER COLUMN "role" TYPE "RolesTypes"
USING (
  CASE
    WHEN UPPER(COALESCE("role", '')) = 'ADMIN'
      THEN 'ADMIN'::"RolesTypes"
    WHEN UPPER(COALESCE("role", '')) = 'MOD'
      THEN 'MOD'::"RolesTypes"
    ELSE 'USER'::"RolesTypes"
  END
),
ALTER COLUMN "role" SET DEFAULT 'USER'::"RolesTypes",
ALTER COLUMN "role" SET NOT NULL;