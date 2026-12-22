-- D30: drop kind / notes / jobType / brandConfidence, rename place → address and noteRaw → note,
-- every casting has a brand (brand or casting agency, from the note or the CLIENT).
-- Renames are hand-written so existing data is kept (Prisma's diff would drop and re-add the columns).

-- DropForeignKey
ALTER TABLE "castings" DROP CONSTRAINT "castings_brandId_fkey";

-- AlterTable
ALTER TABLE "castings" RENAME COLUMN "place" TO "address";
ALTER TABLE "castings" RENAME COLUMN "noteRaw" TO "note";
ALTER TABLE "castings" DROP COLUMN "brandConfidence",
DROP COLUMN "jobType",
DROP COLUMN "kind",
DROP COLUMN "notes",
ALTER COLUMN "brandId" SET NOT NULL;

-- DropEnum
DROP TYPE "CastingKind";

-- AddForeignKey
ALTER TABLE "castings" ADD CONSTRAINT "castings_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "brands"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
