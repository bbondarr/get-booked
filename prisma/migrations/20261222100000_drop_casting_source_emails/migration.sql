-- D33: a casting points to the email that created it; duplicates are no longer linked.

ALTER TABLE "castings" ADD COLUMN "sourceEmailId" UUID;

UPDATE "castings" c
SET "sourceEmailId" = l."sourceEmailId"
FROM "casting_source_emails" l
WHERE l."castingId" = c."id" AND l."effect" = 'created';

ALTER TABLE "castings" ALTER COLUMN "sourceEmailId" SET NOT NULL;

DROP TABLE "casting_source_emails";
DROP TYPE "CastingEmailEffect";

-- Stale since bookers stopped being part of the match (D29, D30).
DROP INDEX "castings_modelId_bookingAgentId_client_dateFrom_idx";
CREATE INDEX "castings_modelId_agencyId_dateFrom_idx" ON "castings"("modelId", "agencyId", "dateFrom");
CREATE INDEX "castings_sourceEmailId_idx" ON "castings"("sourceEmailId");

ALTER TABLE "castings" ADD CONSTRAINT "castings_sourceEmailId_fkey"
    FOREIGN KEY ("sourceEmailId") REFERENCES "source_emails"("id") ON DELETE NO ACTION ON UPDATE CASCADE;
