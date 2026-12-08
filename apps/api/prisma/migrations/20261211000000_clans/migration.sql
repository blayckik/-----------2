CREATE TYPE "ClanRole" AS ENUM ('OWNER', 'OFFICER', 'MEMBER');
CREATE TYPE "ClanApplicationStatus" AS ENUM ('PENDING', 'ACCEPTED', 'REJECTED');

CREATE TABLE "Clan" (
  "id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "tag" TEXT NOT NULL,
  "description" TEXT NOT NULL DEFAULT '',
  "emblem" TEXT NOT NULL DEFAULT '🛡️',
  "level" INTEGER NOT NULL DEFAULT 1,
  "xp" INTEGER NOT NULL DEFAULT 0,
  "isPublic" BOOLEAN NOT NULL DEFAULT true,
  "ownerId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "Clan_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "Clan_name_key" ON "Clan"("name");
CREATE UNIQUE INDEX "Clan_tag_key" ON "Clan"("tag");
CREATE UNIQUE INDEX "Clan_ownerId_key" ON "Clan"("ownerId");
CREATE INDEX "Clan_isPublic_createdAt_idx" ON "Clan"("isPublic", "createdAt");

CREATE TABLE "ClanMember" (
  "id" TEXT NOT NULL,
  "clanId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "role" "ClanRole" NOT NULL DEFAULT 'MEMBER',
  "contribution" INTEGER NOT NULL DEFAULT 0,
  "joinedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ClanMember_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "ClanMember_userId_key" ON "ClanMember"("userId");
CREATE INDEX "ClanMember_clanId_idx" ON "ClanMember"("clanId");

CREATE TABLE "ClanApplication" (
  "id" TEXT NOT NULL,
  "clanId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "message" TEXT,
  "status" "ClanApplicationStatus" NOT NULL DEFAULT 'PENDING',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "respondedAt" TIMESTAMP(3),
  CONSTRAINT "ClanApplication_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "ClanApplication_clanId_userId_key" ON "ClanApplication"("clanId", "userId");
CREATE INDEX "ClanApplication_clanId_status_idx" ON "ClanApplication"("clanId", "status");

ALTER TABLE "Clan" ADD CONSTRAINT "Clan_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ClanMember" ADD CONSTRAINT "ClanMember_clanId_fkey" FOREIGN KEY ("clanId") REFERENCES "Clan"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ClanMember" ADD CONSTRAINT "ClanMember_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ClanApplication" ADD CONSTRAINT "ClanApplication_clanId_fkey" FOREIGN KEY ("clanId") REFERENCES "Clan"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ClanApplication" ADD CONSTRAINT "ClanApplication_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
