-- Heures de début et de fin des matchs, tournois et plateaux (heure du club, "HH:MM").
ALTER TABLE "matches" ADD COLUMN "end_time" TEXT;
-- Rendez-vous des joueurs des tournois et plateaux, en minutes avant le début.
ALTER TABLE "tournaments" ADD COLUMN "start_time" TEXT, ADD COLUMN "end_time" TEXT, ADD COLUMN "meeting_offset_minutes" INTEGER;
ALTER TABLE "plateaux" ADD COLUMN "start_time" TEXT, ADD COLUMN "end_time" TEXT, ADD COLUMN "meeting_offset_minutes" INTEGER;
