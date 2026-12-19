-- one synthetic benchmark the size of issue #772's: 8 tests, 181 scenarios (one test 150), 15 published submissions
CREATE TEMP TABLE ids AS SELECT gen_random_uuid() AS b;
-- scenario fields (2 per scenario), scenario rows
CREATE TEMP TABLE sc AS
  SELECT t, s, gen_random_uuid() AS id, gen_random_uuid() AS f1, gen_random_uuid() AS f2
  FROM (SELECT t, generate_series(1, CASE WHEN t = 1 THEN 150 ELSE CASE WHEN t <= 4 THEN 5 ELSE 4 END END) s FROM generate_series(1,8) t) x;
INSERT INTO fields (id, key, description, agg_func) SELECT f1, 'normalized_reward', '', NULL FROM sc;
INSERT INTO fields (id, key, description, agg_func) SELECT f2, 'percentage_complete', '', NULL FROM sc;
INSERT INTO scenarios (id, name, description, field_ids) SELECT id, 'S' || t || '.' || s, '', ARRAY[f1, f2] FROM sc;
CREATE TEMP TABLE te AS SELECT t, gen_random_uuid() AS id, gen_random_uuid() AS f1, gen_random_uuid() AS f2 FROM generate_series(1,8) t;
INSERT INTO fields (id, key, description, agg_func) SELECT f1, 'normalized_reward', '', 'NANMEAN' FROM te;
INSERT INTO fields (id, key, description, agg_func) SELECT f2, 'percentage_complete', '', 'NANMEAN' FROM te;
INSERT INTO tests (id, name, description, field_ids, scenario_ids, loop)
  SELECT te.id, 'T' || te.t, '', ARRAY[te.f1, te.f2], (SELECT array_agg(sc.id ORDER BY sc.s) FROM sc WHERE sc.t = te.t), 'CLOSED' FROM te;
CREATE TEMP TABLE bf AS SELECT gen_random_uuid() AS f1, gen_random_uuid() AS f2;
INSERT INTO fields (id, key, description, agg_func) SELECT f1, 'normalized_reward', '', 'NANSUM' FROM bf;
INSERT INTO fields (id, key, description, agg_func) SELECT f2, 'percentage_complete', '', 'NANMEAN' FROM bf;
INSERT INTO benchmarks (id, name, description, field_ids, test_ids, campaign_field_ids)
  SELECT ids.b, 'B772', '', ARRAY[bf.f1, bf.f2], (SELECT array_agg(id ORDER BY t) FROM te), '{}' FROM ids, bf;
-- 15 published submissions: 5 ran all 8 tests, 10 ran test 1 only (the one with 150 scenarios)
CREATE TEMP TABLE su AS SELECT n, gen_random_uuid() AS id FROM generate_series(1,15) n;
INSERT INTO submissions (id, benchmark_id, test_ids, name, submission_data_url, published)
  SELECT su.id, ids.b, CASE WHEN n <= 5 THEN (SELECT array_agg(id ORDER BY t) FROM te) ELSE (SELECT ARRAY[id] FROM te WHERE t = 1) END,
         'sub' || n, 'x', true FROM su, ids;
INSERT INTO results (scenario_id, test_id, submission_id, key, value)
  SELECT sc.id, te.id, su.id, k, random() FROM su JOIN sc ON (su.n <= 5 OR sc.t = 1) JOIN te ON te.t = sc.t,
         unnest(ARRAY['normalized_reward','percentage_complete']) k;
SELECT b FROM ids \gset
\echo :b
