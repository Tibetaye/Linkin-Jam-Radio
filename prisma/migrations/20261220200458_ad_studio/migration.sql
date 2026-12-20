-- CreateTable
CREATE TABLE "AdBrief" (
    "id" TEXT NOT NULL,
    "partnerId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "offer" TEXT,
    "contactLine" TEXT,
    "audience" TEXT,
    "tone" TEXT,
    "style" TEXT NOT NULL DEFAULT 'DRAMA',
    "avoid" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AdBrief_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BriefFile" (
    "id" TEXT NOT NULL,
    "briefId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "mime" TEXT NOT NULL,
    "data" BYTEA NOT NULL,

    CONSTRAINT "BriefFile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AdScript" (
    "id" TEXT NOT NULL,
    "briefId" TEXT NOT NULL,
    "option" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "style" TEXT NOT NULL,
    "characters" JSONB NOT NULL,
    "lines" JSONB NOT NULL,
    "musicMood" TEXT,
    "summaryEn" TEXT,
    "estSeconds" INTEGER NOT NULL DEFAULT 0,
    "voiceMap" JSONB,
    "musicId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "approvalToken" TEXT NOT NULL,
    "feedback" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AdScript_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LineAudio" (
    "id" TEXT NOT NULL,
    "scriptId" TEXT NOT NULL,
    "lineIndex" INTEGER NOT NULL,
    "textHash" TEXT NOT NULL,
    "mime" TEXT NOT NULL,
    "data" BYTEA NOT NULL,

    CONSTRAINT "LineAudio_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AdAudio" (
    "id" TEXT NOT NULL,
    "scriptId" TEXT NOT NULL,
    "mime" TEXT NOT NULL,
    "data" BYTEA NOT NULL,
    "durationMs" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AdAudio_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Voice" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "elevenVoiceId" TEXT NOT NULL,
    "gender" TEXT NOT NULL DEFAULT 'female',
    "kind" TEXT NOT NULL DEFAULT 'STOCK',
    "consentNote" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Voice_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MusicTrack" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "mood" TEXT NOT NULL,
    "licence" TEXT,
    "mime" TEXT NOT NULL,
    "data" BYTEA NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MusicTrack_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "AdScript_approvalToken_key" ON "AdScript"("approvalToken");

-- CreateIndex
CREATE UNIQUE INDEX "LineAudio_scriptId_lineIndex_key" ON "LineAudio"("scriptId", "lineIndex");

-- CreateIndex
CREATE UNIQUE INDEX "AdAudio_scriptId_key" ON "AdAudio"("scriptId");

-- AddForeignKey
ALTER TABLE "AdBrief" ADD CONSTRAINT "AdBrief_partnerId_fkey" FOREIGN KEY ("partnerId") REFERENCES "Partner"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BriefFile" ADD CONSTRAINT "BriefFile_briefId_fkey" FOREIGN KEY ("briefId") REFERENCES "AdBrief"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AdScript" ADD CONSTRAINT "AdScript_briefId_fkey" FOREIGN KEY ("briefId") REFERENCES "AdBrief"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LineAudio" ADD CONSTRAINT "LineAudio_scriptId_fkey" FOREIGN KEY ("scriptId") REFERENCES "AdScript"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AdAudio" ADD CONSTRAINT "AdAudio_scriptId_fkey" FOREIGN KEY ("scriptId") REFERENCES "AdScript"("id") ON DELETE CASCADE ON UPDATE CASCADE;
