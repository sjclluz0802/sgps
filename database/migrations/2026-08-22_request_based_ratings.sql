-- SGPS migration: one rating per completed service request.
-- Back up the database before running this migration.


ALTER TABLE ratings
  ADD COLUMN request_id INT(11) NULL AFTER id;

-- The old model allowed one rating per rater/provider pair. Associate each
-- legacy rating with that pair's most recently completed request.
UPDATE ratings r
SET r.request_id = (
  SELECT sr.id
  FROM service_requests sr
  WHERE sr.requester_id = r.rater_id
    AND sr.provider_id = r.provider_id
    AND sr.status = 'done'
  ORDER BY sr.updated_at DESC, sr.id DESC
  LIMIT 1
);

-- The previous API already required a completed request before rating, so this
-- should normally remove zero rows. It protects the new foreign-key invariant.
DELETE FROM ratings
WHERE request_id IS NULL;

ALTER TABLE ratings
  DROP INDEX unique_rating,
  MODIFY request_id INT(11) NOT NULL,
  ADD UNIQUE KEY unique_request_rating (request_id),
  ADD CONSTRAINT ratings_request_fk
    FOREIGN KEY (request_id)
    REFERENCES service_requests(id)
    ON DELETE CASCADE;

-- Refresh cached provider averages using only ratings attached to completed jobs.
UPDATE service_profiles sp
LEFT JOIN (
  SELECT
    r.provider_id,
    ROUND(AVG(r.stars), 2) AS average_rating
  FROM ratings r
  JOIN service_requests sr
    ON sr.id = r.request_id
  WHERE sr.status = 'done'
  GROUP BY r.provider_id
) a ON a.provider_id = sp.user_id
SET sp.rating = COALESCE(a.average_rating, 0.00);

