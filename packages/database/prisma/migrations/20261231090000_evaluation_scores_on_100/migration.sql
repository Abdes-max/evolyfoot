-- Les évaluations passent de 10 à 100 : chaque note déjà enregistrée est multipliée par dix.
UPDATE "player_evaluations"
SET "scores" = (
  SELECT jsonb_object_agg("key", CASE WHEN jsonb_typeof("value") = 'number' THEN to_jsonb(round(("value")::text::numeric * 10)) ELSE "value" END)
  FROM jsonb_each("player_evaluations"."scores")
)
WHERE jsonb_typeof("scores") = 'object' AND "scores" <> '{}'::jsonb;
