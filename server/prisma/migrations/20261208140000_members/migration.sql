-- Sprint 15 : comptes des membres du site public (docs/MEMBERS.md)

-- CreateEnum
CREATE TYPE "MembershipStatus" AS ENUM ('NONE', 'REQUESTED', 'MEMBER');

-- CreateTable
CREATE TABLE "members" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "email" TEXT NOT NULL,
    "password" TEXT NOT NULL,
    "firstName" TEXT NOT NULL,
    "lastName" TEXT NOT NULL,
    "phone" TEXT,
    "language" "Language" NOT NULL DEFAULT 'fr',
    "membership" "MembershipStatus" NOT NULL DEFAULT 'NONE',
    "membershipRequestedAt" TIMESTAMP(3),
    "membershipDecidedAt" TIMESTAMP(3),
    "followsChurch" BOOLEAN NOT NULL DEFAULT true,
    "newsOptIn" BOOLEAN NOT NULL DEFAULT true,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "lastLoginAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "members_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "member_sessions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "memberId" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastUsedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "revokedAt" TIMESTAMP(3),
    "revokedReason" "SessionRevokeReason",
    "userAgent" TEXT,
    "ipAddress" TEXT,

    CONSTRAINT "member_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "member_refresh_tokens" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "sessionId" UUID NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "usedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "member_refresh_tokens_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "members_email_key" ON "members"("email");

-- CreateIndex
CREATE INDEX "members_membership_idx" ON "members"("membership");

-- CreateIndex
CREATE INDEX "members_createdAt_idx" ON "members"("createdAt");

-- CreateIndex
CREATE INDEX "member_sessions_memberId_revokedAt_idx" ON "member_sessions"("memberId", "revokedAt");

-- CreateIndex
CREATE INDEX "member_sessions_expiresAt_idx" ON "member_sessions"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "member_refresh_tokens_tokenHash_key" ON "member_refresh_tokens"("tokenHash");

-- CreateIndex
CREATE INDEX "member_refresh_tokens_sessionId_idx" ON "member_refresh_tokens"("sessionId");

-- AddForeignKey
ALTER TABLE "member_sessions" ADD CONSTRAINT "member_sessions_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "members"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "member_refresh_tokens" ADD CONSTRAINT "member_refresh_tokens_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "member_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

