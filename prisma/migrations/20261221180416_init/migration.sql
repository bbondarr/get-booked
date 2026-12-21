-- CreateEnum
CREATE TYPE "CastingKind" AS ENUM ('request', 'go_see');

-- CreateEnum
CREATE TYPE "CastingStatus" AS ENUM ('active', 'cancelled');

-- CreateEnum
CREATE TYPE "ResearchStatus" AS ENUM ('pending', 'running', 'done', 'failed', 'skipped');

-- CreateEnum
CREATE TYPE "CastingEmailEffect" AS ENUM ('created', 'duplicate', 'change_detected');

-- CreateTable
CREATE TABLE "models" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "timezone" TEXT NOT NULL DEFAULT 'Europe/Rome',
    "language" TEXT NOT NULL DEFAULT 'en',
    "telegramChatId" BIGINT,
    "googleRefreshTokenEnc" TEXT,
    "gmailHistoryId" TEXT,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "models_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "telegram_link_codes" (
    "code" TEXT NOT NULL,
    "modelId" UUID NOT NULL,
    "expiresAt" TIMESTAMPTZ NOT NULL,
    "usedAt" TIMESTAMPTZ,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "telegram_link_codes_pkey" PRIMARY KEY ("code")
);

-- CreateTable
CREATE TABLE "agencies" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "emailDomain" TEXT NOT NULL,
    "template" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "agencies_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "booking_agents" (
    "id" UUID NOT NULL,
    "agencyId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "emails" TEXT[],
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "booking_agents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "brands" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "normalizedName" TEXT NOT NULL,
    "website" TEXT,
    "instagramHandle" TEXT,
    "research" JSONB,
    "researchStatus" "ResearchStatus" NOT NULL DEFAULT 'pending',
    "researchedAt" TIMESTAMPTZ,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "brands_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "source_emails" (
    "id" UUID NOT NULL,
    "modelId" UUID NOT NULL,
    "gmailMessageId" TEXT NOT NULL,
    "fromAddress" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "pdfFilename" TEXT,
    "pdf" BYTEA,
    "receivedAt" TIMESTAMPTZ NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "source_emails_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "castings" (
    "id" UUID NOT NULL,
    "modelId" UUID NOT NULL,
    "agencyId" UUID NOT NULL,
    "bookingAgentId" UUID,
    "brandId" UUID,
    "kind" "CastingKind" NOT NULL,
    "jobType" TEXT,
    "dateFrom" DATE NOT NULL,
    "dateTo" DATE NOT NULL,
    "place" TEXT NOT NULL,
    "client" TEXT NOT NULL,
    "contact" TEXT,
    "askFor" TEXT,
    "noteRaw" TEXT,
    "notes" JSONB NOT NULL DEFAULT '{}',
    "brandConfidence" DOUBLE PRECISION,
    "pdfBuiltAt" TIMESTAMPTZ,
    "status" "CastingStatus" NOT NULL DEFAULT 'active',
    "researchStatus" "ResearchStatus" NOT NULL DEFAULT 'pending',
    "telegramMessageId" BIGINT,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "castings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "casting_slots" (
    "castingId" UUID NOT NULL,
    "slotNo" INTEGER NOT NULL,
    "startsAt" TIMESTAMPTZ NOT NULL,
    "endsAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "casting_slots_pkey" PRIMARY KEY ("castingId","slotNo")
);

-- CreateTable
CREATE TABLE "casting_source_emails" (
    "castingId" UUID NOT NULL,
    "sourceEmailId" UUID NOT NULL,
    "effect" "CastingEmailEffect" NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "casting_source_emails_pkey" PRIMARY KEY ("castingId","sourceEmailId")
);

-- CreateIndex
CREATE UNIQUE INDEX "models_telegramChatId_key" ON "models"("telegramChatId");

-- CreateIndex
CREATE UNIQUE INDEX "agencies_emailDomain_key" ON "agencies"("emailDomain");

-- CreateIndex
CREATE UNIQUE INDEX "booking_agents_agencyId_name_key" ON "booking_agents"("agencyId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "brands_normalizedName_key" ON "brands"("normalizedName");

-- CreateIndex
CREATE UNIQUE INDEX "source_emails_modelId_gmailMessageId_key" ON "source_emails"("modelId", "gmailMessageId");

-- CreateIndex
CREATE INDEX "castings_modelId_bookingAgentId_client_dateFrom_idx" ON "castings"("modelId", "bookingAgentId", "client", "dateFrom");

-- CreateIndex
CREATE INDEX "casting_slots_startsAt_idx" ON "casting_slots"("startsAt");

-- AddForeignKey
ALTER TABLE "telegram_link_codes" ADD CONSTRAINT "telegram_link_codes_modelId_fkey" FOREIGN KEY ("modelId") REFERENCES "models"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "booking_agents" ADD CONSTRAINT "booking_agents_agencyId_fkey" FOREIGN KEY ("agencyId") REFERENCES "agencies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "source_emails" ADD CONSTRAINT "source_emails_modelId_fkey" FOREIGN KEY ("modelId") REFERENCES "models"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "castings" ADD CONSTRAINT "castings_modelId_fkey" FOREIGN KEY ("modelId") REFERENCES "models"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "castings" ADD CONSTRAINT "castings_agencyId_fkey" FOREIGN KEY ("agencyId") REFERENCES "agencies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "castings" ADD CONSTRAINT "castings_bookingAgentId_fkey" FOREIGN KEY ("bookingAgentId") REFERENCES "booking_agents"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "castings" ADD CONSTRAINT "castings_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "brands"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "casting_slots" ADD CONSTRAINT "casting_slots_castingId_fkey" FOREIGN KEY ("castingId") REFERENCES "castings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "casting_source_emails" ADD CONSTRAINT "casting_source_emails_castingId_fkey" FOREIGN KEY ("castingId") REFERENCES "castings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "casting_source_emails" ADD CONSTRAINT "casting_source_emails_sourceEmailId_fkey" FOREIGN KEY ("sourceEmailId") REFERENCES "source_emails"("id") ON DELETE CASCADE ON UPDATE CASCADE;
