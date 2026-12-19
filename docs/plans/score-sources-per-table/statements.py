# Writes, per statement of issue #772, the statement on main bdb7dc74 (<name>_old.sql), its per-table rewrite
# (<name>_new.sql) and a comparison (<name>_cmp.sql: per column, old without null placeholders == new) into <out dir>.
# Usage: python3 statements.py <ids file> <out dir>; compare.sh writes the ids file.
import sys
out = sys.argv[2]
v = dict(l.strip().split('=', 1) for l in open(sys.argv[1]) if '=' in l)
arr = lambda s: "'{%s}'::uuid[]" % s
def agg(alias): return f"COALESCE((SELECT json_agg(to_jsonb({alias}) ORDER BY to_jsonb({alias})) FROM {alias}), '[]')"
L = {}
L['scenario'] = (f"""SELECT json_agg(DISTINCT to_jsonb(scenarios)) AS scenarios, json_agg(DISTINCT to_jsonb(fields)) AS fields, json_agg(DISTINCT to_jsonb(results)) AS results
FROM scenarios LEFT JOIN fields ON fields.id = ANY(scenarios.field_ids)
LEFT JOIN results ON results.scenario_id = scenarios.id AND results.submission_id = '{v['SUB1']}'
WHERE scenarios.id = ANY({arr(v['SC1'])})""",
f"""WITH sc AS (SELECT * FROM scenarios WHERE id = ANY({arr(v['SC1'])})),
f AS (SELECT * FROM fields WHERE id IN (SELECT unnest(field_ids) FROM sc)),
r AS (SELECT * FROM results WHERE submission_id = '{v['SUB1']}' AND scenario_id IN (SELECT id FROM sc))
SELECT {agg('sc')} AS scenarios, {agg('f')} AS fields, {agg('r')} AS results""", ['scenarios','fields','results'])
L['test'] = (f"""SELECT json_agg(DISTINCT to_jsonb(tests)) AS tests, json_agg(DISTINCT to_jsonb(scenarios)) AS scenarios, json_agg(DISTINCT to_jsonb(fields)) AS fields, json_agg(DISTINCT to_jsonb(results)) AS results
FROM tests LEFT JOIN scenarios ON scenarios.id = ANY(tests.scenario_ids)
LEFT JOIN fields ON fields.id = ANY(scenarios.field_ids || tests.field_ids)
LEFT JOIN results ON results.scenario_id = scenarios.id AND results.submission_id = '{v['SUB1']}'
WHERE tests.id = ANY({arr(v['TS'])})""",
f"""WITH t AS (SELECT * FROM tests WHERE id = ANY({arr(v['TS'])})),
sc AS (SELECT * FROM scenarios WHERE id IN (SELECT unnest(scenario_ids) FROM t)),
f AS (SELECT * FROM fields WHERE id IN (SELECT unnest(field_ids) FROM sc UNION SELECT unnest(field_ids) FROM t)),
r AS (SELECT * FROM results WHERE submission_id = '{v['SUB1']}' AND scenario_id IN (SELECT id FROM sc))
SELECT {agg('t')} AS tests, {agg('sc')} AS scenarios, {agg('f')} AS fields, {agg('r')} AS results""", ['tests','scenarios','fields','results'])
six = ['submissions','benchmarks','tests','scenarios','fields','results']
def old_tail(campaign):
    extra = " || benchmarks.campaign_field_ids" if campaign else ""
    return f"""LEFT JOIN tests ON tests.id = ANY(benchmarks.test_ids)
LEFT JOIN scenarios ON scenarios.id = ANY(tests.scenario_ids)
LEFT JOIN fields ON fields.id = ANY(scenarios.field_ids || tests.field_ids || benchmarks.field_ids{extra})
LEFT JOIN results ON results.scenario_id = scenarios.id AND results.submission_id = submissions.id"""
def new_tail(campaign):
    extra = " UNION SELECT unnest(campaign_field_ids) FROM b" if campaign else ""
    return f"""t AS (SELECT * FROM tests WHERE id IN (SELECT unnest(test_ids) FROM b)),
sc AS (SELECT * FROM scenarios WHERE id IN (SELECT unnest(scenario_ids) FROM t)),
f AS (SELECT * FROM fields WHERE id IN (SELECT unnest(field_ids) FROM sc UNION SELECT unnest(field_ids) FROM t UNION SELECT unnest(field_ids) FROM b{extra})),
r AS (SELECT * FROM results WHERE (submission_id, scenario_id) IN (
  SELECT s.id, unnest(t.scenario_ids) FROM s JOIN b ON b.id = s.benchmark_id JOIN t ON t.id = ANY(b.test_ids)))"""
cols = lambda names, al: ", ".join(f"json_agg(DISTINCT to_jsonb({n})) AS {n}" for n in names)
newcols = lambda pairs: ", ".join(f"{agg(a)} AS {n}" for n, a in pairs)
P6 = [('submissions','s'),('benchmarks','b'),('tests','t'),('scenarios','sc'),('fields','f'),('results','r')]
L['submission'] = (f"""SELECT {cols(six,0)} FROM submissions
LEFT JOIN benchmarks ON benchmarks.id = submissions.benchmark_id
{old_tail(False)}
WHERE submissions.id = ANY({arr(v['SUBS'])})""",
f"""WITH s AS (SELECT * FROM submissions WHERE id = ANY({arr(v['SUBS'])})),
b AS (SELECT * FROM benchmarks WHERE id IN (SELECT benchmark_id FROM s)),
{new_tail(False)}
SELECT {newcols(P6)}""", six)
L['campaign-item'] = (f"""SELECT {cols(six,0)} FROM benchmarks
LEFT JOIN submissions ON submissions.benchmark_id = benchmarks.id AND submissions.published = true
{old_tail(True)}
WHERE benchmarks.id = ANY({arr(v['B'])})""",
f"""WITH b AS (SELECT * FROM benchmarks WHERE id = ANY({arr(v['B'])})),
s AS (SELECT * FROM submissions WHERE benchmark_id IN (SELECT id FROM b) AND published = true),
{new_tail(True)}
SELECT {newcols(P6)}""", six)
seven = ['suites'] + six
L['campaign'] = (f"""SELECT {cols(seven,0)} FROM suites
LEFT JOIN benchmarks ON benchmarks.id = ANY(suites.benchmark_ids)
LEFT JOIN submissions ON submissions.benchmark_id = benchmarks.id AND submissions.published = true
{old_tail(True)}
WHERE suites.id = ANY({arr(v['SU'])})""",
f"""WITH su AS (SELECT * FROM suites WHERE id = ANY({arr(v['SU'])})),
b AS (SELECT * FROM benchmarks WHERE id IN (SELECT unnest(benchmark_ids) FROM su)),
s AS (SELECT * FROM submissions WHERE benchmark_id IN (SELECT id FROM b) AND published = true),
{new_tail(True)}
SELECT {newcols([('suites','su')] + P6)}""", seven)
L['leaderboard'] = (f"""SELECT {cols(six,0)} FROM benchmarks
LEFT JOIN submissions ON submissions.benchmark_id = benchmarks.id AND submissions.published = true
{old_tail(False)}
WHERE benchmarks.id = ANY({arr(v['B'])})""",
f"""WITH b AS (SELECT * FROM benchmarks WHERE id = ANY({arr(v['B'])})),
s AS (SELECT * FROM submissions WHERE benchmark_id IN (SELECT id FROM b) AND published = true),
{new_tail(False)}
SELECT {newcols(P6)}""", six)
L['submission-1'] = (L['submission'][0].replace(v['SUBS'], v['SUB1']), L['submission'][1].replace(v['SUBS'], v['SUB1']), six)
L['check-validity'] = (f"""SELECT
  json_agg(DISTINCT jsonb_build_object('id', submissions.id, 'test_ids', submissions.test_ids, 'scenario_ids', submissions.scenario_ids)) AS submissions,
  json_agg(DISTINCT jsonb_build_object('id', tests.id, 'scenario_ids', tests.scenario_ids)) AS tests,
  json_agg(DISTINCT jsonb_build_object('id', scenarios.id, 'field_ids', scenarios.field_ids)) AS scenarios,
  json_agg(DISTINCT jsonb_build_object('id', fields.id, 'key', fields.key)) AS fields
FROM submissions
LEFT JOIN tests ON tests.id = ANY(submissions.test_ids)
LEFT JOIN scenarios ON scenarios.id = ANY(tests.scenario_ids)
LEFT JOIN fields ON fields.id = ANY(scenarios.field_ids)
WHERE submissions.id = ANY({arr(v['SUB1'])})""",
f"""WITH s AS (SELECT id, test_ids, scenario_ids FROM submissions WHERE id = ANY({arr(v['SUB1'])})),
t AS (SELECT id, scenario_ids FROM tests WHERE id IN (SELECT unnest(test_ids) FROM s)),
sc AS (SELECT id, field_ids FROM scenarios WHERE id IN (SELECT unnest(scenario_ids) FROM t)),
f AS (SELECT id, key FROM fields WHERE id IN (SELECT unnest(field_ids) FROM sc))
SELECT {agg('s')} AS submissions, {agg('t')} AS tests, {agg('sc')} AS scenarios, {agg('f')} AS fields""", ['submissions','tests','scenarios','fields'])
for k, (o, n, c) in L.items():
    open(f'{out}/{k}_old.sql','w').write(o + '\n'); open(f'{out}/{k}_new.sql','w').write(n + '\n')
    # comparison: each column's text equal after dropping null placeholders
    checks = ", ".join(f"(SELECT json_agg(e) FROM json_array_elements(o.{x}) e WHERE e::text <> 'null')::text IS NOT DISTINCT FROM NULLIF(n.{x}::text, '[]') AS {x}" for x in c)
    open(f'{out}/{k}_cmp.sql','w').write(f"WITH o AS ({o}), n AS ({n}) SELECT {checks} FROM o, n;\n")

