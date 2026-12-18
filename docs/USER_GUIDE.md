# Flatland Benchmarks User's Guide

> [!NOTE]  
> User documentation for benchmark participants and benchmark administrators.

## General Information

### Benchmark Participants' User Guide

* You must specify the URL to a publicly available Docker image.
* "My submissions" lists your submissions with their submission data URL and what they were submitted for; the
  campaign, objective and KPI names link to their pages. On your own submission's page, "Submitted data" shows what you
  entered in "Submit solution". Other users don't see your submission data URL, code repository or status messages.
* You can publish ("Publish submission") or unpublish ("Unpublish submission") your own submission until the
  benchmark's deadline; after it, only an admin can.

### Benchmark Administrators' User Guide

* Admins can run a submission on only some scenarios of its tests, e.g. for a cheap integration test: send
  `scenario_ids`, a non-empty map from test ID to scenario IDs, with `POST /submissions` (or
  `/submissions/skip_enqueue`). Every key must be one of the submission's `test_ids`, every list non-empty and without
  duplicates, every scenario one of that test's; a test without a key runs all its
  scenarios. Such a submission can't be published, so it never appears on a leaderboard, and its page marks it as a
  partial run. The orchestrator must support the restriction: FAB rejects results for scenarios that weren't
  requested, so an older orchestrator's run fails.

## Flatland Benchmark Specific

Our compute worker is responsible for handling submissions.

### Flatland 3 Benchmark Participants' User Guide

Your submission Docker image must ship with an entrypoint that

* activates the Python env contain that has the Flatland cli commands and your policy and observation builders are on the `PYTHONPATH`
* `POLICY` and `OBS_BUILDER` env vars are set to your policy and matching observation builder implementing the corresponding interfaces (`flatland.envs.RailEnvPolicy.RailEnvPolicy` resp. `flatland.core.env_observation_builder.ObservationBuilder`)

See submission template [FAB Flatland 3 starterkit](https://github.com/flatland-association/flatland-benchmarks-f3-starterkit/) for an example.


