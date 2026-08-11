/*
  Warnings:

  - Added the required column `type` to the `Posts` table without a default value. This is not possible if the table is not empty.

*/
-- CreateEnum
CREATE TYPE "PostType" AS ENUM ('FIGURE', 'ARTICLE', 'VIDEO', 'PROJECT');

-- AlterTable
ALTER TABLE "Posts"
ALTER COLUMN "type" TYPE "PostType"
USING ("type"::"PostType");

-- CreateTable
CREATE TABLE "ProductPost" (
    "id" TEXT NOT NULL,
    "postId" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "categoryLabel" TEXT,
    "name" TEXT,
    "scale" TEXT,
    "material" TEXT,
    "price" DECIMAL(65,30) NOT NULL,
    "tag" TEXT,
    "stock" INTEGER,
    "imageUrl" TEXT,
    "alt" TEXT,

    CONSTRAINT "ProductPost_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ProductPost_postId_key" ON "ProductPost"("postId");

-- AddForeignKey
ALTER TABLE "ProductPost" ADD CONSTRAINT "ProductPost_postId_fkey" FOREIGN KEY ("postId") REFERENCES "Posts"("id") ON DELETE CASCADE ON UPDATE CASCADE;
