-- Partners hear only the mix the company sent them.
ALTER TABLE "AdAudio" ADD COLUMN "releasedAt" TIMESTAMP(3);
-- Mixes already sent to a partner stay shared.
UPDATE "AdAudio" a SET "releasedAt" = a."createdAt"
FROM "AdScript" s WHERE s."id" = a."scriptId" AND s."status" <> 'DRAFT';
