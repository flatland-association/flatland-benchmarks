--
-- restrict a submission to some scenarios of its tests: test ID -> scenario IDs, NULL runs all
--
ALTER TABLE submissions
  ADD COLUMN scenario_ids JSONB NULL;
