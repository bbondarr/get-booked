-- AlterEnum
BEGIN;
CREATE TYPE "CastingKind_new" AS ENUM ('request', 'casting');
ALTER TABLE "castings" ALTER COLUMN "kind" TYPE "CastingKind_new" USING ("kind"::text::"CastingKind_new");
ALTER TYPE "CastingKind" RENAME TO "CastingKind_old";
ALTER TYPE "CastingKind_new" RENAME TO "CastingKind";
DROP TYPE "public"."CastingKind_old";
COMMIT;

