-- AlterTable
ALTER TABLE "AdScript" ADD COLUMN     "mixSettings" JSONB;

-- CreateTable
CREATE TABLE "LineTake" (
    "id" TEXT NOT NULL,
    "scriptId" TEXT NOT NULL,
    "lineIndex" INTEGER NOT NULL,
    "textHash" TEXT NOT NULL,
    "mime" TEXT NOT NULL,
    "data" BYTEA NOT NULL,
    "durationMs" INTEGER NOT NULL DEFAULT 0,
    "starred" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LineTake_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "LineTake_scriptId_lineIndex_idx" ON "LineTake"("scriptId", "lineIndex");

-- AddForeignKey
ALTER TABLE "LineTake" ADD CONSTRAINT "LineTake_scriptId_fkey" FOREIGN KEY ("scriptId") REFERENCES "AdScript"("id") ON DELETE CASCADE ON UPDATE CASCADE;
