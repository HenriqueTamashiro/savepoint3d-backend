-- CreateEnum
CREATE TYPE "ItemType" AS ENUM ('FEATURED', 'CATEGORIES', 'CUSTOM');

-- AlterTable
ALTER TABLE "PostItem" ADD COLUMN     "location" "ItemType";
