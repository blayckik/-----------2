CREATE TABLE IF NOT EXISTS "UserRoom" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "theme" TEXT NOT NULL DEFAULT 'midnight',
  "background" TEXT NOT NULL DEFAULT 'cosmic',
  "isPublic" BOOLEAN NOT NULL DEFAULT true,
  "ownedItems" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "items" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "UserRoom_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "UserRoom_userId_key" ON "UserRoom"("userId");
ALTER TABLE "UserRoom" ADD CONSTRAINT "UserRoom_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
