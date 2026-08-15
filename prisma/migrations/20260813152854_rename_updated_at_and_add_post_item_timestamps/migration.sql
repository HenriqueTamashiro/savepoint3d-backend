-- Rename the existing column instead of dropping it, preserving all Posts dates.
ALTER TABLE "Posts"
RENAME COLUMN "updateAt" TO "updatedAt";

-- Existing PostItem rows receive the migration timestamp as their initial value.
ALTER TABLE "PostItem"
ADD COLUMN "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
