-- Code à usage unique pour importer l'équipe dans EvolyFoot Vision.
CREATE TABLE "team_share_codes" (
    "id" UUID NOT NULL,
    "educator_id" UUID NOT NULL,
    "code_hash" TEXT NOT NULL,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "team_share_codes_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "team_share_codes_code_hash_key" ON "team_share_codes"("code_hash");

CREATE INDEX "team_share_codes_educator_id_idx" ON "team_share_codes"("educator_id");

ALTER TABLE "team_share_codes" ADD CONSTRAINT "team_share_codes_educator_id_fkey" FOREIGN KEY ("educator_id") REFERENCES "educators"("id") ON DELETE CASCADE ON UPDATE CASCADE;
