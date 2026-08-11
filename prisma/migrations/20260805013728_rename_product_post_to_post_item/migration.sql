-- RenameTable
ALTER TABLE "ProductPost" RENAME TO "PostItem";

-- RenamePrimaryKey
ALTER TABLE "PostItem"
RENAME CONSTRAINT "ProductPost_pkey" TO "PostItem_pkey";

-- RenameForeignKey
ALTER TABLE "PostItem"
RENAME CONSTRAINT "ProductPost_postId_fkey" TO "PostItem_postId_fkey";
