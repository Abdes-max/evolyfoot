-- Heures de début et de fin des matchs, tournois et plateaux (heure du club, "HH:MM").
ALTER TABLE "matches" ADD COLUMN "end_time" TEXT;
ALTER TABLE "tournaments" ADD COLUMN "start_time" TEXT, ADD COLUMN "end_time" TEXT;
ALTER TABLE "plateaux" ADD COLUMN "start_time" TEXT, ADD COLUMN "end_time" TEXT;
