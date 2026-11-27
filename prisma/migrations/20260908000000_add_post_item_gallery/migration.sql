-- CreateTable
CREATE TABLE "PostItemImage" (
    "id" TEXT NOT NULL,
    "postItemId" TEXT NOT NULL,
    "imageUrl" TEXT NOT NULL,
    "alt" TEXT,
    "position" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PostItemImage_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PostItemImage_postItemId_position_idx" ON "PostItemImage"("postItemId", "position");

-- AddForeignKey
ALTER TABLE "PostItemImage" ADD CONSTRAINT "PostItemImage_postItemId_fkey" FOREIGN KEY ("postItemId") REFERENCES "PostItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;
