-- Matchs de calendrier abonné supprimés par le coach : la resynchronisation ne les recrée pas.
CREATE TABLE "dismissed_feed_events" (
    "educator_id" UUID NOT NULL,
    "feed_uid" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "dismissed_feed_events_pkey" PRIMARY KEY ("educator_id","feed_uid")
);

ALTER TABLE "dismissed_feed_events" ADD CONSTRAINT "dismissed_feed_events_educator_id_fkey" FOREIGN KEY ("educator_id") REFERENCES "educators"("id") ON DELETE CASCADE ON UPDATE CASCADE;
