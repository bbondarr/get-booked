-- D41: sign-up asks for the agency and the Gmail address. Null until the model has entered them.

ALTER TABLE "models" ADD COLUMN "agencyId" UUID;
ALTER TABLE "models" ADD COLUMN "gmailAddress" TEXT;

CREATE UNIQUE INDEX "models_gmailAddress_key" ON "models"("gmailAddress");

ALTER TABLE "models" ADD CONSTRAINT "models_agencyId_fkey"
    FOREIGN KEY ("agencyId") REFERENCES "agencies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
