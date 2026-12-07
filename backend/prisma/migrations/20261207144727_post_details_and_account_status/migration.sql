-- AlterTable
ALTER TABLE "LinkedAccount" ADD COLUMN "avatarUrl" TEXT;
ALTER TABLE "LinkedAccount" ADD COLUMN "displayName" TEXT;
ALTER TABLE "LinkedAccount" ADD COLUMN "syncError" TEXT;

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Post" (
    "pk" TEXT NOT NULL PRIMARY KEY,
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "platform" TEXT NOT NULL,
    "authorName" TEXT NOT NULL,
    "authorHandle" TEXT NOT NULL,
    "authorAvatarUrl" TEXT,
    "text" TEXT NOT NULL,
    "media" TEXT NOT NULL DEFAULT '[]',
    "createdAt" DATETIME NOT NULL,
    "postUrl" TEXT NOT NULL,
    "isRepost" BOOLEAN NOT NULL DEFAULT false,
    "repostedBy" TEXT,
    "contentWarning" TEXT,
    "sensitive" BOOLEAN NOT NULL DEFAULT false,
    "replyCount" INTEGER,
    "repostCount" INTEGER,
    "likeCount" INTEGER,
    "fetchedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Post_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Post_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "LinkedAccount" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_Post" ("accountId", "authorAvatarUrl", "authorHandle", "authorName", "createdAt", "fetchedAt", "id", "isRepost", "media", "pk", "platform", "postUrl", "repostedBy", "text", "userId") SELECT "accountId", "authorAvatarUrl", "authorHandle", "authorName", "createdAt", "fetchedAt", "id", "isRepost", "media", "pk", "platform", "postUrl", "repostedBy", "text", "userId" FROM "Post";
DROP TABLE "Post";
ALTER TABLE "new_Post" RENAME TO "Post";
CREATE INDEX "Post_userId_createdAt_id_idx" ON "Post"("userId", "createdAt", "id");
CREATE INDEX "Post_createdAt_idx" ON "Post"("createdAt");
CREATE INDEX "Post_authorHandle_idx" ON "Post"("authorHandle");
CREATE INDEX "Post_accountId_idx" ON "Post"("accountId");
CREATE UNIQUE INDEX "Post_userId_id_key" ON "Post"("userId", "id");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
