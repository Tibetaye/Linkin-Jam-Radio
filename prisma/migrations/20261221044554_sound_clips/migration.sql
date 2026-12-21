-- CreateTable
CREATE TABLE "SoundClip" (
    "id" TEXT NOT NULL,
    "scriptId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "lineIndex" INTEGER NOT NULL,
    "textHash" TEXT NOT NULL,
    "mime" TEXT NOT NULL,
    "data" BYTEA NOT NULL,

    CONSTRAINT "SoundClip_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "SoundClip_scriptId_kind_lineIndex_key" ON "SoundClip"("scriptId", "kind", "lineIndex");

-- AddForeignKey
ALTER TABLE "SoundClip" ADD CONSTRAINT "SoundClip_scriptId_fkey" FOREIGN KEY ("scriptId") REFERENCES "AdScript"("id") ON DELETE CASCADE ON UPDATE CASCADE;
