-- AlterEnum
BEGIN;
CREATE TYPE "CastingEmailEffect_new" AS ENUM ('created', 'duplicate');
ALTER TABLE "casting_source_emails" ALTER COLUMN "effect" TYPE "CastingEmailEffect_new" USING ("effect"::text::"CastingEmailEffect_new");
ALTER TYPE "CastingEmailEffect" RENAME TO "CastingEmailEffect_old";
ALTER TYPE "CastingEmailEffect_new" RENAME TO "CastingEmailEffect";
DROP TYPE "public"."CastingEmailEffect_old";
COMMIT;

