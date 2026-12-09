-- Visibilité d'un match côté joueur avant la convocation, et envoi planifié de la convocation.
ALTER TABLE "matches" ADD COLUMN "visible_before_convocation" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "convocation_scheduled_at" TIMESTAMP(3);

