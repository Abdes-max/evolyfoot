-- Clé qui permet de lire les notes des joueurs dans EvolyFoot Vision, donnée par Vision à l'import de l'équipe.
CREATE TABLE "vision_links" (
    "educator_id" UUID NOT NULL,
    "ratings_key" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "vision_links_pkey" PRIMARY KEY ("educator_id")
);

ALTER TABLE "vision_links" ADD CONSTRAINT "vision_links_educator_id_fkey" FOREIGN KEY ("educator_id") REFERENCES "educators"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Aspects calculés par Vision et date de leur dernier test ; vide pour une évaluation entièrement notée par le coach.
ALTER TABLE "player_evaluations" ADD COLUMN "vision_tests" JSONB;
