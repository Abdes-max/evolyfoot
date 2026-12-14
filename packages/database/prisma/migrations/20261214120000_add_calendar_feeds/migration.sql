-- Plusieurs calendriers abonnés par équipe : table dédiée, et chaque match importé retient son flux.
CREATE TABLE "calendar_feeds" (
    "id" UUID NOT NULL,
    "educator_id" UUID NOT NULL,
    "url" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "last_synced_at" TIMESTAMP(3),
    "last_event_count" INTEGER,
    "last_error" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "calendar_feeds_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "calendar_feeds_educator_id_url_key" ON "calendar_feeds"("educator_id", "url");

ALTER TABLE "calendar_feeds" ADD CONSTRAINT "calendar_feeds_educator_id_fkey" FOREIGN KEY ("educator_id") REFERENCES "educators"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "matches" ADD COLUMN "feed_id" UUID;
CREATE INDEX "matches_feed_id_idx" ON "matches"("feed_id");
ALTER TABLE "matches" ADD CONSTRAINT "matches_feed_id_fkey" FOREIGN KEY ("feed_id") REFERENCES "calendar_feeds"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Reprise du flux unique existant (teams.calendar_feed_url) et rattachement de ses matchs.
INSERT INTO "calendar_feeds" ("id", "educator_id", "url", "name", "created_at")
SELECT gen_random_uuid(), "educator_id", "calendar_feed_url",
       COALESCE(NULLIF(substring("calendar_feed_url" from '^[a-z]+://([^/:?#]+)'), ''), 'Calendrier'),
       "updated_at"
FROM "teams"
WHERE "calendar_feed_url" IS NOT NULL;

UPDATE "matches" AS m
SET "feed_id" = f."id"
FROM "calendar_feeds" AS f
WHERE m."from_feed" = true AND m."educator_id" = f."educator_id";

ALTER TABLE "teams" DROP COLUMN "calendar_feed_url";
