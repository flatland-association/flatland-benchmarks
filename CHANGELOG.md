# Changelog

All notable changes will be documented in this file, updated by [release-please](https://github.com/googleapis/release-please) based on [Conventional Commit messages](https://www.conventionalcommits.org/en/v1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/).

## [0.22.1](https://github.com/flatland-association/flatland-benchmarks/compare/v0.22.0...v0.22.1) (2026-12-19)


### Bug Fixes

* **backend:** load a submission's results only for its own benchmark, and index and type the loaded sources. ([886cc20](https://github.com/flatland-association/flatland-benchmarks/commit/886cc20cb72edd9d99b1cf19014f4d2969af400d))


### Performance Improvements

* **backend:** load leaderboards, scores and upload checks per table instead of one joined product ([f5810bd](https://github.com/flatland-association/flatland-benchmarks/commit/f5810bdfb57fb2c1edee66daccb594777a25a673))
* **backend:** load the references of uploaded results per table instead of one joined product. ([ac05da4](https://github.com/flatland-association/flatland-benchmarks/commit/ac05da47af37ad9d97f43cb4a0a8420855dc003d))
* **backend:** look up a scenario's results by key instead of scanning all results. ([f130ae0](https://github.com/flatland-association/flatland-benchmarks/commit/f130ae02e30de0926b8f8f98d532349fb28c1735))

## [0.22.0](https://github.com/flatland-association/flatland-benchmarks/compare/v0.21.0...v0.22.0) (2026-12-18)


### Features

* **backend:** refuse publishing a submission after its benchmark's deadline, except for admins. ([17e4e29](https://github.com/flatland-association/flatland-benchmarks/commit/17e4e29f07e9adbd79870633ef1efe7469a9bfc7))
* **backend:** refuse unpublishing a submission after its benchmark's deadline, except for admins. ([d62518b](https://github.com/flatland-association/flatland-benchmarks/commit/d62518b2e05fd8b31d6b0288585e5101cc960ae0))
* **frontend:** disable "Publish submission" after the benchmark's deadline, as "Unpublish submission". ([84571bc](https://github.com/flatland-association/flatland-benchmarks/commit/84571bc140f35e3ba16f20c9f584e15369585c37))
* **frontend:** let submitters unpublish their submission while the benchmark is open. ([a9cc70b](https://github.com/flatland-association/flatland-benchmarks/commit/a9cc70b9aa295841b757b48093c0819e9552ebb7))
* **frontend:** show submitters what they submitted on the submission page. ([83ee959](https://github.com/flatland-association/flatland-benchmarks/commit/83ee95920bc5939aee9a7e53bd175aa210c41924))
* **frontend:** show the submission data URL and link campaign, objective and KPI in "My submissions". ([44caaff](https://github.com/flatland-association/flatland-benchmarks/commit/44caaff53d0b51bcdece2865f0c4a187665129f4))
* show submitters their submitted data and links, and let them unpublish until the deadline ([109f4cd](https://github.com/flatland-association/flatland-benchmarks/commit/109f4cd1a1ffb220e62b19cfc67970d69f4c9a5a))


### Bug Fixes

* **backend:** answer 503 with the submission ID even when its failure status can't be stored. ([e993ac6](https://github.com/flatland-association/flatland-benchmarks/commit/e993ac6e1fbe0ffaa2b11fef45b4f6a02a2ebf0d))
* **backend:** answer a submission only once its evaluation task is queued, and mark it failed otherwise. ([24fc494](https://github.com/flatland-association/flatland-benchmarks/commit/24fc494fe1b22d25bacdbf5371bdae845600f26f))
* **backend:** bound queueing a task by one overall deadline. ([07b5841](https://github.com/flatland-association/flatland-benchmarks/commit/07b58410eb99c29f1f1e7f2e342af05413935fad))
* **backend:** close the broker connections of every evaluation task ([c7ae214](https://github.com/flatland-association/flatland-benchmarks/commit/c7ae2143569e4bb09901295c84f159507382dabb))
* **backend:** copy the configuration into the end-to-end test's backend also when npm runs scripts with dash. ([ee2ad8c](https://github.com/flatland-association/flatland-benchmarks/commit/ee2ad8c66c910c12c334b40fd7c1365d77866921))
* **backend:** give the broker health check a connect timeout. ([c952efa](https://github.com/flatland-association/flatland-benchmarks/commit/c952efa604379644caf842bf8ef9467d66f24f74))
* **backend:** give up queueing a task after a timeout, so a blocked broker doesn't hang submissions. ([36c66f4](https://github.com/flatland-association/flatland-benchmarks/commit/36c66f47558bb0bd679e69ca0cffdbdce87b84e3))
* **backend:** keep broker details out of the status of a submission that could not be queued. ([f4883a7](https://github.com/flatland-association/flatland-benchmarks/commit/f4883a70c0e4f97aeaf98ac6ed8ba5e389ca801b))
* **backend:** keep credentials and submitters' data out of the log at every level. ([c457212](https://github.com/flatland-association/flatland-benchmarks/commit/c457212af4c91cffc56c15fa70bf59043dca4c5f))
* **backend:** keep submission data URLs out of the info log when queueing a task. ([daf7a1d](https://github.com/flatland-association/flatland-benchmarks/commit/daf7a1dfb933497673e2d81da5cc4e7ac1c8147d))
* **backend:** keep the Postgres password, credentials and submitters' data out of the backend's logs ([3015a1c](https://github.com/flatland-association/flatland-benchmarks/commit/3015a1cb083f10a82ea3c13c7cbd0f3338aa115a))
* **backend:** let the clientlib send the token to the results and statuses GETs, so submitters read their unpublished submission's results. ([a3231fa](https://github.com/flatland-association/flatland-benchmarks/commit/a3231fa5212f1db2841d83907a06ce4c1fa51547))
* **backend:** log broker connection and channel errors while queueing a task, instead of crashing the backend. ([e335500](https://github.com/flatland-association/flatland-benchmarks/commit/e335500df02c5522be85f8a57ddb33a69a174dfc))
* **backend:** log the payload of a queued task. ([7d79942](https://github.com/flatland-association/flatland-benchmarks/commit/7d79942e38d4bcb9c5a8305d323f6f46e183012e))
* **backend:** mark a submission whose task the broker didn't confirm in time as uncertain, not as not queued. ([302215b](https://github.com/flatland-association/flatland-benchmarks/commit/302215ba5146783d26041b59fb84c6f715f0225b))
* **backend:** name the setting and the expected format when a pinned signing key cannot be read. ([d08da4d](https://github.com/flatland-association/flatland-benchmarks/commit/d08da4de8f065b3af64d46518b729cb6030b74b0))
* **backend:** queue evaluation tasks on one broker connection and close it, instead of waiting for a result that never comes. ([9137773](https://github.com/flatland-association/flatland-benchmarks/commit/91377736cf4e1b804f4aad59dfbabba12ac23496))
* **backend:** refuse late unpublishing only for submissions that are still published. ([4e13c83](https://github.com/flatland-association/flatland-benchmarks/commit/4e13c830fc9e4850a6825999b04c7f381abfca8a))
* **backend:** return results of unpublished submissions only to the submitter and admins. ([14a1f2b](https://github.com/flatland-association/flatland-benchmarks/commit/14a1f2b2a93a435219ffbff31a7e2b54253aec82))
* **backend:** return submission data URLs, repositories and submitters only to the submitter and admins. ([30f7ae0](https://github.com/flatland-association/flatland-benchmarks/commit/30f7ae0e0b6e4777e48472ed48c925dab20de20f))
* **backend:** return submitters' data and status messages only to the submitter and admins ([4185850](https://github.com/flatland-association/flatland-benchmarks/commit/4185850de920ec987dadf0edfff4cdbe759ec7ae))
* **backend:** return the full status history only to the submitter and admins. ([8adaa80](https://github.com/flatland-association/flatland-benchmarks/commit/8adaa805f732987785914abc5734f289e0e87b51))
* **backend:** stop a submission request whose insert returned no ID. ([99d28f5](https://github.com/flatland-association/flatland-benchmarks/commit/99d28f55d4f6a44480aa6bd8a9e6af60a064bc3c))
* **backend:** verify tokens only with the signing keys pinned in the configuration ([926bc1a](https://github.com/flatland-association/flatland-benchmarks/commit/926bc1a64bf8c88c4d65e9af05d04c8aca910834))
* **backend:** verify tokens only with the signing keys pinned in the configuration. ([37483c7](https://github.com/flatland-association/flatland-benchmarks/commit/37483c75af7653ea36feb71b4336e1ae10f73be0))
* **backend:** verify tokens with the signing key named by their kid, so key rotations need no restart. ([4b17754](https://github.com/flatland-association/flatland-benchmarks/commit/4b1775404dbaf28469543cd3c2fe3ebb65e78cf3))
* **deployment:** keep the Postgres password out of the backend start script's trace. ([700e4c5](https://github.com/flatland-association/flatland-benchmarks/commit/700e4c50ef5236a5e31709f99a5de2196b3fbe68))
* **frontend:** disable "Submit solution" once a benchmark's deadline has passed, except for admins ([2d24fea](https://github.com/flatland-association/flatland-benchmarks/commit/2d24fea4271c22a09ab7e3c0f9e3bf101fb95548))
* **frontend:** disable "Submit solution" once the benchmark's deadline has passed, except for admins. ([64e8d8b](https://github.com/flatland-association/flatland-benchmarks/commit/64e8d8bbb6c075fb133a338341f03fa063194149)), closes [#752](https://github.com/flatland-association/flatland-benchmarks/issues/752)
* **frontend:** keep the submission form hidden while the page leaves for the login. ([5106184](https://github.com/flatland-association/flatland-benchmarks/commit/5106184251d072c8c3b9cd2d7fff0384a9b3deef))
* **frontend:** link a submission to its KPI page from the breadcrumbs and the results table ([4b970f1](https://github.com/flatland-association/flatland-benchmarks/commit/4b970f16c0e9e8a83e4530eaad2ccfca2290b011))
* **frontend:** link a submission to its KPI page from the breadcrumbs and the results table. ([5c54709](https://github.com/flatland-association/flatland-benchmarks/commit/5c547094e609289c58c99084afae22355eab837a))
* **frontend:** navigate to the page of the login once, not again on every token refresh. ([df9b626](https://github.com/flatland-association/flatland-benchmarks/commit/df9b6261a4ffdd5be48d84b9d583d19414fb2e97))
* **frontend:** renew an expired token or open the login when a login-guarded page is reloaded ([02b3aa7](https://github.com/flatland-association/flatland-benchmarks/commit/02b3aa704bfce461c2dd8ecb78b4a44ecf4e4630))
* **frontend:** renew an expired token or open the login when a login-guarded page is reloaded. ([26a572d](https://github.com/flatland-association/flatland-benchmarks/commit/26a572d346bfa3e239e6d9d78073c92807683702)), closes [#754](https://github.com/flatland-association/flatland-benchmarks/issues/754)
* **frontend:** show "N/A" for an empty submission data URL or empty tags in "My submissions". ([1c8da4d](https://github.com/flatland-association/flatland-benchmarks/commit/1c8da4d27df0a1d52f5e1b6cd7c269294fddf711))
* **frontend:** show the submission that was kept when its evaluation could not be queued. ([dd29d94](https://github.com/flatland-association/flatland-benchmarks/commit/dd29d94dc2f1a4fa91745ab70921d8787cdf8664))

## [0.21.0](https://github.com/flatland-association/flatland-benchmarks/compare/v0.20.0...v0.21.0) (2026-12-11)


### Features

* **backend:** keep restricted submissions unpublished and reject results for unrequested scenarios. ([551c67f](https://github.com/flatland-association/flatland-benchmarks/commit/551c67f97ad135f61890c2fff6582c4ec4c77673))
* **backend:** let admins restrict a submission to some scenarios of each test ([42920d8](https://github.com/flatland-association/flatland-benchmarks/commit/42920d85c833cdbacd782ffa46f7a02b5bda8759))
* **backend:** let admins restrict a submission to some scenarios of each test. ([c04e337](https://github.com/flatland-association/flatland-benchmarks/commit/c04e3379a86c62ebc043f37205b851e6bb62659a))
* **clientlib:** regenerate for the submission scenario restriction. ([d98230d](https://github.com/flatland-association/flatland-benchmarks/commit/d98230da163e4b3b62dab4babb1b5b09855d5ec2))


### Bug Fixes

* **backend:** accept only a non-empty map of distinct scenario IDs as a submission's scenario restriction. ([e781b40](https://github.com/flatland-association/flatland-benchmarks/commit/e781b40940daeb7d82a152326617db0ad29f57f2))
* **backend:** close the broker connection after each health check. ([197cc0c](https://github.com/flatland-association/flatland-benchmarks/commit/197cc0c648e42aa09b448a59359aff47a6122f01))
* **definitions:** define all railway scenarios and score keys of KPI-AF-051 and KPI-RS-058 ([d1936f0](https://github.com/flatland-association/flatland-benchmarks/commit/d1936f0c30955c11b59856c499d1a9bf5ae2f314))
* **definitions:** define all railway scenarios and score keys of KPI-AF-051 and KPI-RS-058. ([0e3357e](https://github.com/flatland-association/flatland-benchmarks/commit/0e3357eeeeff4d43bac1f358ff186c536d08f3b8))

## [0.20.0](https://github.com/flatland-association/flatland-benchmarks/compare/v0.19.2...v0.20.0) (2026-12-02)


### Features

* add scenarios for new kpi ([#699](https://github.com/flatland-association/flatland-benchmarks/issues/699)) ([0ffb3fe](https://github.com/flatland-association/flatland-benchmarks/commit/0ffb3fe55ed8ba5b5a937f3b277a9f7575409080))
* reduce number of scenarios (50-&gt;25) in KPI-DF-016: Delay reduction efficiency (Railway). ([#715](https://github.com/flatland-association/flatland-benchmarks/issues/715)) ([e755895](https://github.com/flatland-association/flatland-benchmarks/commit/e755895e7c056c8c4ccfd343daffba9d3bda9205))
* update Keycloak 26.8.1. ([#732](https://github.com/flatland-association/flatland-benchmarks/issues/732)) ([3e5a92e](https://github.com/flatland-association/flatland-benchmarks/commit/3e5a92ef773ae431e59945ceae836051602a8e25))


### Bug Fixes

* **ci:** pin the flatland-baselines DLA submission image to its last flatland-rl 4.3.0 build. ([#742](https://github.com/flatland-association/flatland-benchmarks/issues/742)) ([826d7c1](https://github.com/flatland-association/flatland-benchmarks/commit/826d7c1fd968a3a3480386985f981915c54a66db))
* MinIO images gone from quay.io as well  ([#720](https://github.com/flatland-association/flatland-benchmarks/issues/720)) ([1b209ae](https://github.com/flatland-association/flatland-benchmarks/commit/1b209ae6e963179ea798acb881adcc291983aa8a))

## [0.19.2](https://github.com/flatland-association/flatland-benchmarks/compare/v0.19.1...v0.19.2) (2026-06-09)


### Features

* **backend:** convert timestamps to UTC. ([1d31696](https://github.com/flatland-association/flatland-benchmarks/commit/1d31696c30c78dfe8aac2e1c2ad927916e8f032c))
* **backend:** convert timestamps to UTC. ([c2663f6](https://github.com/flatland-association/flatland-benchmarks/commit/c2663f6a62cf3ccd6bdd33edcc1b07459ee65cdb))
* **backend:** convert timestamps to UTC. ([a0b3087](https://github.com/flatland-association/flatland-benchmarks/commit/a0b3087a7f9b23b800cdc0c69bbafba606f7dcba))
* **frontend:** in competition setup, display leaderboard directly if there is only one round, only general header. ([81db5fa](https://github.com/flatland-association/flatland-benchmarks/commit/81db5fa7d4e04e8688c20e8838b454b6940e3148))
* **frontend:** in competition setup, display leaderboard directly if there is only one round, with button. ([0d471a3](https://github.com/flatland-association/flatland-benchmarks/commit/0d471a3cf1579b6c4892820555b607e2d01d171a))
* **frontend:** in competition setup, display leaderboard directly if there is only one round, with button. ([d4a02e0](https://github.com/flatland-association/flatland-benchmarks/commit/d4a02e0f453372df6ee7ec9c1db0fb490db8ef21))
* **frontend:** in competition setup, display leaderboard directly if there is only one round, with button. ([d59eba6](https://github.com/flatland-association/flatland-benchmarks/commit/d59eba6931c9d96a592372b492ff7723ed19a2b0))
* **frontend:** Show leaderboard directly on competition page (without need to navigate away) - part 2. ([#647](https://github.com/flatland-association/flatland-benchmarks/issues/647)) ([0dc7e82](https://github.com/flatland-association/flatland-benchmarks/commit/0dc7e828155f09574edd8fce7f4a9150ec6f3035))


### Miscellaneous Chores

* release 0.19.2 ([5ead6a2](https://github.com/flatland-association/flatland-benchmarks/commit/5ead6a259bee56c974e01be003bf2eeb324272bd))

## [0.19.1](https://github.com/flatland-association/flatland-benchmarks/compare/v0.19.0...v0.19.1) (2026-06-04)


### Features

* **backend:** add submission deadline at benchmark level ([29ff64e](https://github.com/flatland-association/flatland-benchmarks/commit/29ff64e275109c28833654c2557628cf99a844a8))
* **fronend:** display timezone for status timestamps. ([246e033](https://github.com/flatland-association/flatland-benchmarks/commit/246e033fe400e831ff2c546aabcf2b98df392bbc))
* **fronend:** display timezone for status timestamps. ([4794b35](https://github.com/flatland-association/flatland-benchmarks/commit/4794b3561e8caab0dfd7f71d3a691ddfb0e11e74))
* **fronend:** display timezone in my submissions. ([6cd88d2](https://github.com/flatland-association/flatland-benchmarks/commit/6cd88d25551e0d0f20f1141e22e29357dcc99cec))
* **frontend:** improved error display. ([#634](https://github.com/flatland-association/flatland-benchmarks/issues/634)) ([f760e2c](https://github.com/flatland-association/flatland-benchmarks/commit/f760e2c7d1af745d0ed616299c85c81ba92f19e6))
* **frontend:** in competition setup, display leaderboard directly if there is only one round ([97b7de2](https://github.com/flatland-association/flatland-benchmarks/commit/97b7de2d78c1df2edc5dd46b319c5bab319ac935))
* **frontend:** in competition setup, display leaderboard directly if there is only one round. ([696bb28](https://github.com/flatland-association/flatland-benchmarks/commit/696bb2845b126947c4ec4be300eb38b404af00b5))


### Bug Fixes

* **backend:** allow only `Admin`s to `POST` submission status not their own. ([627f655](https://github.com/flatland-association/flatland-benchmarks/commit/627f655108295cbc9b3d9d7ae6fa990366f60de4))
* submission deadline extended ([762099a](https://github.com/flatland-association/flatland-benchmarks/commit/762099acd6a82874ea2ca541a9b8de7fc6d63223))
* update dates after extension ([064f6e4](https://github.com/flatland-association/flatland-benchmarks/commit/064f6e4d3e2fc28592018284d37ce81dbb1e845c))


### Miscellaneous Chores

* release 0.19.1 ([72869fc](https://github.com/flatland-association/flatland-benchmarks/commit/72869fc49968a12423a6a8d6c06a2b8d46f9f18c))

## [0.19.0](https://github.com/flatland-association/flatland-benchmarks/compare/v0.18.8...v0.19.0) (2026-05-17)


### Features

* **backend:** add admin-only endpoint for listing all submissions incl. non-published ones. ([904c052](https://github.com/flatland-association/flatland-benchmarks/commit/904c0522983671784703607fa750810f2f6863c8))
* **backend:** allow admins to retrieve non-slimmed results. ([f1e21c6](https://github.com/flatland-association/flatland-benchmarks/commit/f1e21c68d19b08fff5c0d837010a0e493fffbe24))
* **backend:** allow admins to retrieve non-slimmed results. ([1c030c0](https://github.com/flatland-association/flatland-benchmarks/commit/1c030c0cb06ca0174702d70df5f609eda1951830))
* **backend:** allow users with Admin role to POST submissions beyond daily limit. ([e21c4f7](https://github.com/flatland-association/flatland-benchmarks/commit/e21c4f73162da8954da85fd291e160f60e11b91a))


### Bug Fixes

* **backend:** authentication service to return auth error instead of dodgy singleton service attribute. ([336a0df](https://github.com/flatland-association/flatland-benchmarks/commit/336a0dffc2d99c5e0f98183682e3fdc999b5b92c))
* **backend:** authentication service to return auth error instead of dodgy singleton service attribute. ([cad7e87](https://github.com/flatland-association/flatland-benchmarks/commit/cad7e87d878ce6e018ef560fed478c6c5907f9e5))
* **backend:** authentication service to return auth error instead of dodgy singleton service attribute. ([5bfad03](https://github.com/flatland-association/flatland-benchmarks/commit/5bfad031df7996d52aa68d2cf1684d8704bc23ca))
* **backend:** authentication service to return auth error instead of dodgy singleton service attribute. ([add6277](https://github.com/flatland-association/flatland-benchmarks/commit/add62777ec7922f43b40c10ba33ce5eeeea87ddb))
* **backend:** authentication service to return auth error instead of dodgy singleton service attribute. ([56c0975](https://github.com/flatland-association/flatland-benchmarks/commit/56c097518139ed8189a0db9eb5930f5c16b14d5b))
* **backend:** authentication service to return auth error instead of dodgy singleton service attribute. ([3c31bea](https://github.com/flatland-association/flatland-benchmarks/commit/3c31beab32c8533a2bfde3c450ba04c240c43c6d))
* **backend:** fix regression - public services should not require authentication. ([82ec6d3](https://github.com/flatland-association/flatland-benchmarks/commit/82ec6d32d85c33cced113d4e5dd6bbaa6fc669c9))
* **backend:** log token expired properly. ([adcef4a](https://github.com/flatland-association/flatland-benchmarks/commit/adcef4a84d6c58ec45ee65f8f3cf73665c7d884c))
* **backend:** log token expired properly. ([45390b3](https://github.com/flatland-association/flatland-benchmarks/commit/45390b34486a29a59eb629b33be59530a2141b97))
* client-specific authorization. ([523de97](https://github.com/flatland-association/flatland-benchmarks/commit/523de97ec9d10f15a4057df82444ab0e5d93ce91))

## [0.18.8](https://github.com/flatland-association/flatland-benchmarks/compare/v0.18.7...v0.18.8) (2026-05-04)


### Bug Fixes

* **backend:** fix condition daily limit. ([#622](https://github.com/flatland-association/flatland-benchmarks/issues/622)) ([f664785](https://github.com/flatland-association/flatland-benchmarks/commit/f664785636ba72392eeba7f2b8d48aa4371368cc))

## [0.18.7](https://github.com/flatland-association/flatland-benchmarks/compare/v0.18.6...v0.18.7) (2026-05-03)


### Miscellaneous Chores

* release 0.18.7 ([d151bf7](https://github.com/flatland-association/flatland-benchmarks/commit/d151bf7ceb5347b17d0bfc856dc391088b2ab75d))

## [0.18.6](https://github.com/flatland-association/flatland-benchmarks/compare/v0.18.5...v0.18.6) (2026-05-02)


### Features

* **railway-orchestrator:** log flatland version. ([215ea48](https://github.com/flatland-association/flatland-benchmarks/commit/215ea48a93664e904d8facc9d0dd34843186cd2e))


### Miscellaneous Chores

* release 0.18.6 ([e23c514](https://github.com/flatland-association/flatland-benchmarks/commit/e23c5144c70b92bfd011ea89da41a91d3d4df3ce))

## [0.18.5](https://github.com/flatland-association/flatland-benchmarks/compare/v0.18.4...v0.18.5) (2026-05-02)


### Features

* **frontend:** update ECML competition info ([#611](https://github.com/flatland-association/flatland-benchmarks/issues/611)) ([fde45ab](https://github.com/flatland-association/flatland-benchmarks/commit/fde45ab934feb3f9c17b12ea75d2a9372c81dac7))
* **frontend:** update ECML competition info 2 ([319009f](https://github.com/flatland-association/flatland-benchmarks/commit/319009f0ba6cfdf2e47e234be883d91ac1749371))


### Miscellaneous Chores

* release 0.18.5 ([a79d8b9](https://github.com/flatland-association/flatland-benchmarks/commit/a79d8b96864a02bee675b6816e8f7578d6c8a141))

## [0.18.4](https://github.com/flatland-association/flatland-benchmarks/compare/v0.18.3...v0.18.4) (2026-04-27)


### Features

* add message field to statuses service. ([4a68c82](https://github.com/flatland-association/flatland-benchmarks/commit/4a68c82cf48ad1c86f081026bbc49068d91a4d28))
* add submission tags. ([8a1321a](https://github.com/flatland-association/flatland-benchmarks/commit/8a1321a04186ebd9f3664fa4c0be7768e5a0fb37))
* **backend:** allow skipping enqueuing evaluation when POSTing submissions (for testing purposes). ([f64da9c](https://github.com/flatland-association/flatland-benchmarks/commit/f64da9c505cd98f1b7851a5fa7c4d0dd97324c55))
* **backend:** allow skipping enqueuing evaluation when POSTing submissions (for testing purposes). ([321955c](https://github.com/flatland-association/flatland-benchmarks/commit/321955c74c2011886e1c7dab983f56c7059a52d7))
* **backend:** fix import. ([81ae204](https://github.com/flatland-association/flatland-benchmarks/commit/81ae204933ba338b62c42fad0f1904b10d4f2153))
* **backend:** fix import. ([60f411f](https://github.com/flatland-association/flatland-benchmarks/commit/60f411fe0273053c1bae17c716b38b8f30787954))
* **backend:** improve HTTP status signalling. ([62aff91](https://github.com/flatland-association/flatland-benchmarks/commit/62aff91f604b94e5116d737efb64aeb52a9224bf))
* **backend:** return 401 instead of 400 upon token expiry. ([9e2694a](https://github.com/flatland-association/flatland-benchmarks/commit/9e2694a17d01a4dbbee1052e180afd07b3f3e8a2))
* **backend:** return 422 instead of 500 for invalid input. ([f9fc6ec](https://github.com/flatland-association/flatland-benchmarks/commit/f9fc6ec79533a28f1ba5632f3970aabbf4460917))
* **backend:** widen columns for submission/submission statuses. ([fa32aed](https://github.com/flatland-association/flatland-benchmarks/commit/fa32aedd9e6c9275ef7b3acbba58a54c055a5cd1))
* **clientlib:** add message field to statuses service. ([9510746](https://github.com/flatland-association/flatland-benchmarks/commit/9510746a824d1c902a240fab90199db1dea9f991))
* fail fast when no tests provided. ([073cac7](https://github.com/flatland-association/flatland-benchmarks/commit/073cac74cae0473c01e1483268142c242343978d))
* fail fast when no tests provided. ([83fc56a](https://github.com/flatland-association/flatland-benchmarks/commit/83fc56a991088ba682e07f607047b913ac6cc057))
* **frontend:** add link to api docs. ([#600](https://github.com/flatland-association/flatland-benchmarks/issues/600)) ([a836aaf](https://github.com/flatland-association/flatland-benchmarks/commit/a836aafba7971bc28a583e1e777f860dbc98d2f8))
* **frontend:** allow tags in new submission. ([46c1cc7](https://github.com/flatland-association/flatland-benchmarks/commit/46c1cc772d2f6c5f913157e207e443080c2b5921))
* **frontend:** avoid reversing submissions in place. ([f69b1c7](https://github.com/flatland-association/flatland-benchmarks/commit/f69b1c72dce2ce052995142576e43afe1ea4bea7))
* **frontend:** avoid reversing submissions in place. ([141bebe](https://github.com/flatland-association/flatland-benchmarks/commit/141bebe44ded5fc5484d970ef93fe9802a15c3ed))
* **frontend:** display submission statuses as table. ([174613c](https://github.com/flatland-association/flatland-benchmarks/commit/174613ceead4a43f492046acbe3ced45001c6851))
* **frontend:** display tags in benchmark overview table. ([7280b68](https://github.com/flatland-association/flatland-benchmarks/commit/7280b68fb73149968539f4bd5bc103746d6e77cc))
* **frontend:** display tags in own submissions. ([a4e436a](https://github.com/flatland-association/flatland-benchmarks/commit/a4e436a36f6f6fe3f7415a47e739f0cdf65e2828))
* **frontend:** distinguish tracks/tags in column headers as well. ([793891a](https://github.com/flatland-association/flatland-benchmarks/commit/793891a17e329d37b439aa7069c86575036aaaf6))
* **frontend:** distinguish tracks/tags in new submission modal component. ([b2037ea](https://github.com/flatland-association/flatland-benchmarks/commit/b2037ea172f867fd1eb932bd21fa165b25634d4a))
* **frontend:** put status to the bottom. ([#601](https://github.com/flatland-association/flatland-benchmarks/issues/601)) ([7e02c4e](https://github.com/flatland-association/flatland-benchmarks/commit/7e02c4e689f98956d9ef371ed0749fa393f7e7b4))
* **railway-orchestrator:** add level 0 for ECML2026. ([0512567](https://github.com/flatland-association/flatland-benchmarks/commit/0512567d4596b5ad788a1047f87428d19a9c607f))
* **railway-orchestrator:** add Level 0 for ECML2026. ([2e5d25b](https://github.com/flatland-association/flatland-benchmarks/commit/2e5d25bdbce1a0ad78554d6b30a0e06df6b79a4b))
* **railway-orchestrator:** add total running time limit (summed pure evaluation time). ([65e21d8](https://github.com/flatland-association/flatland-benchmarks/commit/65e21d8b5ac4a0bb8566a5f5a37fd9de5c9be664))
* **railway-orchestrator:** add total running time limit (summed pure evaluation time). ([2942d51](https://github.com/flatland-association/flatland-benchmarks/commit/2942d512d12c121c3f395562e46abc41ac0067ea))
* **railway-orchestrator:** add total running time limit (summed pure evaluation time). ([12ba2b7](https://github.com/flatland-association/flatland-benchmarks/commit/12ba2b7ea27594ecbff9b9fefef9abcbbabb98f9))
* **railway-orchestrator:** decouple queue consumer. ([5bf323d](https://github.com/flatland-association/flatland-benchmarks/commit/5bf323deed53d134964291d55cdab77635fa68cb))
* **railway-orchestrator:** post status update for each scenario. ([8c90374](https://github.com/flatland-association/flatland-benchmarks/commit/8c903740a0297e9e7571c8dc9256f1c600b59d22))
* report failure reason. ([8d86437](https://github.com/flatland-association/flatland-benchmarks/commit/8d8643768421255ff7e8ed16b60b875b4c5fd7c0))
* support for multiple tracks. ([58e3c1d](https://github.com/flatland-association/flatland-benchmarks/commit/58e3c1dbcaf31999a5d7bde176e7eb8534f7f0e3))


### Bug Fixes

* **railway-orchestrator:** extract rewards from additional submission args and pass to evaluation in orchestrator. ([4c31f13](https://github.com/flatland-association/flatland-benchmarks/commit/4c31f1350daf4adfeb1451fc56a908d00abb2fe0))
* **railway-orchestrator:** extract rewards from additional submission args and pass to evaluation in orchestrator. ([7c9b06a](https://github.com/flatland-association/flatland-benchmarks/commit/7c9b06ae6bb9ea9af13fc18d1b3d32e90b79f66d))
* **railway-orchestrator:** extract rewards from additional submission args and pass to evaluation in orchestrator. ([d68e0f2](https://github.com/flatland-association/flatland-benchmarks/commit/d68e0f211d37764180f00194dfe69ee5ddf35fd0))
* reconcile dropdown styling ([cf84611](https://github.com/flatland-association/flatland-benchmarks/commit/cf84611dcd2855a309550e0960c35c5526029da7))
* reconcile dropdown styling ([1b2be9e](https://github.com/flatland-association/flatland-benchmarks/commit/1b2be9ea343a2ae07e5b85cacc9651ca17403229))


### Miscellaneous Chores

* release 0.18.4 ([45a2ca7](https://github.com/flatland-association/flatland-benchmarks/commit/45a2ca72754ee5351205ce3b48938c9e84a16854))

## [0.18.3](https://github.com/flatland-association/flatland-benchmarks/compare/v0.18.2...v0.18.3) (2026-04-15)


### Features

* **railway-orchestrator:** disable auto-mounting service account token and add manual sanity check. ([cf64899](https://github.com/flatland-association/flatland-benchmarks/commit/cf648991353fb4058ec28b0242799c99e3c601a3))
* **railway-orchestrator:** harden serice account access from submission pod. ([e4c5674](https://github.com/flatland-association/flatland-benchmarks/commit/e4c5674f6d7088cd3bd345ec3487f65597e057dc))


### Miscellaneous Chores

* release 0.18.3 ([36311aa](https://github.com/flatland-association/flatland-benchmarks/commit/36311aac115ec42e6855e7b2dcc7c0fc20d78019))

## [0.18.2](https://github.com/flatland-association/flatland-benchmarks/compare/v0.18.1...v0.18.2) (2026-04-14)


### Miscellaneous Chores

* release 0.18.2 ([f9d30c1](https://github.com/flatland-association/flatland-benchmarks/commit/f9d30c166be7b1fbecd5efb05258be29ba5c4441))

## [0.18.1](https://github.com/flatland-association/flatland-benchmarks/compare/v0.18.0...v0.18.1) (2026-04-02)


### Features

* add railway competition definitions (WiP). ([a7bf615](https://github.com/flatland-association/flatland-benchmarks/commit/a7bf61546706fc9ecf97066d6d2b7920df49e6dd))
* add railway competition definitions (WiP). ([a7bf615](https://github.com/flatland-association/flatland-benchmarks/commit/a7bf61546706fc9ecf97066d6d2b7920df49e6dd))
* benchmark orchestrator posting status. ([#568](https://github.com/flatland-association/flatland-benchmarks/issues/568)) ([d1b8fb1](https://github.com/flatland-association/flatland-benchmarks/commit/d1b8fb14c5a3222ee6b8364bf29e9f5fe73479d1))
* ecml2026 railway competition definitions. ([42adcf6](https://github.com/flatland-association/flatland-benchmarks/commit/42adcf65258a2bfd569aa4e0b103e692687cee95))
* ecml2026 railway competition definitions. ([a7bf615](https://github.com/flatland-association/flatland-benchmarks/commit/a7bf61546706fc9ecf97066d6d2b7920df49e6dd))
* make regen json optional. ([1e15e13](https://github.com/flatland-association/flatland-benchmarks/commit/1e15e136364fcca16c2952b6262af662cba6c6a0))
* normalized submission status. ([3565283](https://github.com/flatland-association/flatland-benchmarks/commit/3565283d40700baea7e4eb74dc0dca3186905d93))
* update ecml2026 uuids. ([a7bf615](https://github.com/flatland-association/flatland-benchmarks/commit/a7bf61546706fc9ecf97066d6d2b7920df49e6dd))


### Bug Fixes

* comply with upstream changes. ([#561](https://github.com/flatland-association/flatland-benchmarks/issues/561)) ([bddcfa3](https://github.com/flatland-association/flatland-benchmarks/commit/bddcfa376919a22ac55d88bc05c7b868e7a3834a))
* gen sql for benchmarks/railway competitions. ([a7bf615](https://github.com/flatland-association/flatland-benchmarks/commit/a7bf61546706fc9ecf97066d6d2b7920df49e6dd))
* test agg weights. ([e50c353](https://github.com/flatland-association/flatland-benchmarks/commit/e50c353f86bf18a433c6a2b9c9b22c930ed45910))
* update suite contents in sql generation. ([a7bf615](https://github.com/flatland-association/flatland-benchmarks/commit/a7bf61546706fc9ecf97066d6d2b7920df49e6dd))


### Miscellaneous Chores

* release 0.18.1 ([50cc894](https://github.com/flatland-association/flatland-benchmarks/commit/50cc894ca9a5653f872a4d48160e24581a98e3e8))

## [0.18.0](https://github.com/flatland-association/flatland-benchmarks/compare/v0.17.0...v0.18.0) (2026-03-05)


### Features

* daily submission limit. ([#540](https://github.com/flatland-association/flatland-benchmarks/issues/540)) ([7ed8d57](https://github.com/flatland-association/flatland-benchmarks/commit/7ed8d57873afa4da7bcd86e20393d8e825f67278))
* daily submissions user limit. ([d8519e8](https://github.com/flatland-association/flatland-benchmarks/commit/d8519e82c3b7e4631a8674a0689344d7a86a7a6d))
* implement percentage done threshold in flatland orchestrator. ([f949245](https://github.com/flatland-association/flatland-benchmarks/commit/f949245efa3e923af331d0594bf13ff8fb5bd6df))
* UUIDs of railway competition. ([c2f4b02](https://github.com/flatland-association/flatland-benchmarks/commit/c2f4b02b20e56105c70098713e20604cde89a431))


### Bug Fixes

* test_containers_flatland_benchmarks.py with new API requiring submission to be present when uploading results. ([f1fca96](https://github.com/flatland-association/flatland-benchmarks/commit/f1fca9669255b1cb26182139a7a8133bca2d05e4))

## [0.17.0](https://github.com/flatland-association/flatland-benchmarks/compare/v0.16.0...v0.17.0) (2026-02-09)


### Features

* **backend:** Filter child scores in competition setup ([faf9a06](https://github.com/flatland-association/flatland-benchmarks/commit/faf9a06a4a10199f497a3480d17d9cbf08c80ff9))
* **frontend:** Allow multiple filter options to be active at the same time ([#515](https://github.com/flatland-association/flatland-benchmarks/issues/515)) ([ed9947c](https://github.com/flatland-association/flatland-benchmarks/commit/ed9947cd4617b8e2ebd75915aa7fd412eafa1850))
* **frontend:** header image per suite/benchmark ([#513](https://github.com/flatland-association/flatland-benchmarks/issues/513)) ([476fc5c](https://github.com/flatland-association/flatland-benchmarks/commit/476fc5c1ff6f0628eeac7cc78ad5e446e6ffda3d))
* **frontend:** Hide detailed results in COMPETITION setup ([ea5b8ff](https://github.com/flatland-association/flatland-benchmarks/commit/ea5b8ffe9b5187b672d278b230db393cf4f7d8e1))


### Bug Fixes

* **backend:** multiple id support in REST endpoints ([#509](https://github.com/flatland-association/flatland-benchmarks/issues/509)) ([d5f25e9](https://github.com/flatland-association/flatland-benchmarks/commit/d5f25e96316002c99f9137e79e98579696e92116))
* calculate submission score correctly with only selected tests and agg_fields present in the benchmark definition. ([f50b826](https://github.com/flatland-association/flatland-benchmarks/commit/f50b82686d2a0be0a85bd5474f367a298cd444f2))
* it should be possible to publish submission containing only one test. ([a88f3b7](https://github.com/flatland-association/flatland-benchmarks/commit/a88f3b7648b806ebdcfc5c6e3d5133276ebaf6f8))

## [0.16.0](https://github.com/flatland-association/flatland-benchmarks/compare/v0.15.3...v0.16.0) (2025-12-12)


### Features

* **backend:** Rationality check results ([#468](https://github.com/flatland-association/flatland-benchmarks/issues/468)) ([2010d3f](https://github.com/flatland-association/flatland-benchmarks/commit/2010d3f16fc42295fe13001d5765856f7e424e7c))
* **frontend:** Add filters and sorting to table component ([#505](https://github.com/flatland-association/flatland-benchmarks/issues/505)) ([73b3768](https://github.com/flatland-association/flatland-benchmarks/commit/73b3768bde7b96e4696c88ccf99dbe71e1c7f228))
* **frontend:** New submission in modal ([#469](https://github.com/flatland-association/flatland-benchmarks/issues/469)) ([5debaba](https://github.com/flatland-association/flatland-benchmarks/commit/5debaba6c32d6fa8bb741eac36425f8d0e07e494))

## [0.15.3](https://github.com/flatland-association/flatland-benchmarks/compare/v0.15.2...v0.15.3) (2025-12-02)


### Bug Fixes

* empty sum should return nan in order to recognize unscored submissions. ([9f7b0d7](https://github.com/flatland-association/flatland-benchmarks/commit/9f7b0d74c43da7dc1234309ded787fdf5b7cac54))
* empty sum should return nan. ([0baae18](https://github.com/flatland-association/flatland-benchmarks/commit/0baae186740e70a435b1d34bc08ff037d03ab6c3))

## [0.15.2](https://github.com/flatland-association/flatland-benchmarks/compare/v0.15.1...v0.15.2) (2025-12-01)


### Miscellaneous Chores

* release 0.15.2 ([da033c8](https://github.com/flatland-association/flatland-benchmarks/commit/da033c8e600292913116004df43291da65750ec2))

## [0.15.1](https://github.com/flatland-association/flatland-benchmarks/compare/v0.15.0...v0.15.1) (2025-11-30)


### Miscellaneous Chores

* release 0.15.1 ([7b71262](https://github.com/flatland-association/flatland-benchmarks/commit/7b71262ea8c55dffc308ea93918e04d34edac983))

## [0.15.0](https://github.com/flatland-association/flatland-benchmarks/compare/v0.14.0...v0.15.0) (2025-11-29)


### Features

* **backend:** Allow body in error responses ([#450](https://github.com/flatland-association/flatland-benchmarks/issues/450)) ([4c65284](https://github.com/flatland-association/flatland-benchmarks/commit/4c65284808f9d134385f6925408bd40fcb4c727b))
* **backend:** Granular http codes ([#455](https://github.com/flatland-association/flatland-benchmarks/issues/455)) ([9b5868a](https://github.com/flatland-association/flatland-benchmarks/commit/9b5868abc317c97f740687e099fb7f78f13299df))
* **backend:** Introduce independent query param in submissions endpoint for unpublished own ([#447](https://github.com/flatland-association/flatland-benchmarks/issues/447)) ([fdf9d89](https://github.com/flatland-association/flatland-benchmarks/commit/fdf9d89a0bb4731c7f167db9c32609f171328e93))
* **backend:** Validate submission body ([#464](https://github.com/flatland-association/flatland-benchmarks/issues/464)) ([3f8cc07](https://github.com/flatland-association/flatland-benchmarks/commit/3f8cc07e503061d4bf5c6e2d6df47f9329c6703a))
* evaluate trajectory from submission. ([839523a](https://github.com/flatland-association/flatland-benchmarks/commit/839523a5bd5d581d89c655dc436ca6e02e79d87a))
* expect POLICY and OBS_BUILDER to be set in Flatland 3 submissions. ([c2f609b](https://github.com/flatland-association/flatland-benchmarks/commit/c2f609bf422217f5da8dc54e8ff1decc05e5ea7e))
* **frontend:** Optimize scenario loading ([#474](https://github.com/flatland-association/flatland-benchmarks/issues/474)) ([3273ab6](https://github.com/flatland-association/flatland-benchmarks/commit/3273ab675f82b88b440dbec03606cc542007a899))
* **frontend:** publish non-NaN scores only ([#461](https://github.com/flatland-association/flatland-benchmarks/issues/461)) ([e26dd8f](https://github.com/flatland-association/flatland-benchmarks/commit/e26dd8f8c8732b5df8e9b1efdb2e75cc9a1b8594))
* gen flatland 3 benchmarks scenario SQLs. ([649ad2f](https://github.com/flatland-association/flatland-benchmarks/commit/649ad2f5edc6678661ed56946850102cca826c56))
* Link to suite from benchmark ([#449](https://github.com/flatland-association/flatland-benchmarks/issues/449)) ([1a4e6c9](https://github.com/flatland-association/flatland-benchmarks/commit/1a4e6c9dc47387164d7d23d75cc0e83b566d25bb))
* Make leaderboards and alike resources ([#454](https://github.com/flatland-association/flatland-benchmarks/issues/454)) ([4b0260e](https://github.com/flatland-association/flatland-benchmarks/commit/4b0260e0fab877f19c392f36c2df24ea388b7190))
* Real world baseline challenge ([#448](https://github.com/flatland-association/flatland-benchmarks/issues/448)) ([6a857a3](https://github.com/flatland-association/flatland-benchmarks/commit/6a857a3358e6ed3ecb5d23d5ef82cb3304a0bab6))


### Bug Fixes

* **backend:** global error response not ApiResponse ([#445](https://github.com/flatland-association/flatland-benchmarks/issues/445)) ([01e8b45](https://github.com/flatland-association/flatland-benchmarks/commit/01e8b45154223d80ef107cbabd5fac489639ae2c))
* comply with breaking API changes. ([c165d79](https://github.com/flatland-association/flatland-benchmarks/commit/c165d7912bc7a9d5f1173f1f00ad28bbd269ed4b))
* generation of fab3_definitions.json. add: gen dict. ([fad9f3e](https://github.com/flatland-association/flatland-benchmarks/commit/fad9f3e95c85858f03fe4379a10d9972a8e7ee70))
* **k8s benchmark orchestrator:** fix pod name. ([719b2e2](https://github.com/flatland-association/flatland-benchmarks/commit/719b2e267f93b75453f804249d5f204033e8bf39))
* **railway-orchestrator:** fix TEST_TO_SCENARIO_IDS for 150 scenarios. ([9be5176](https://github.com/flatland-association/flatland-benchmarks/commit/9be5176513f95ea23ccc16b0aa874bf3be026aa5))

## [0.14.0](https://github.com/flatland-association/flatland-benchmarks/compare/v0.13.1...v0.14.0) (2025-09-29)


### Features

* explode 1 to 150 scenario for KPI-PF-026: Punctuality (Railway). Rename primary to mean_percentage_complete and add secondary score success_rate. ([e3c1e78](https://github.com/flatland-association/flatland-benchmarks/commit/e3c1e78edef5608affa23cae571599c24413f40a))
* explode 1 to 150 scenario for KPI-PF-026: Punctuality and KPI_NF_045: Network Impact Propagation. ([04750c9](https://github.com/flatland-association/flatland-benchmarks/commit/04750c9fb87e09f81e22a230915bf60c2139413c))
* **railway-orchestrator:** add IDs for all 150 scenario for KPI_NF_045 (EO: Solution Quality). ([e6d99f8](https://github.com/flatland-association/flatland-benchmarks/commit/e6d99f81f9b3bb0c443323609c4058fe0fb4b2ea))
* **railway-orchestrator:** use all scenarios for punctuality kpi. Use only first two scenarios for integration tests. ([d06f2f0](https://github.com/flatland-association/flatland-benchmarks/commit/d06f2f0d7a1f9473eab359f32278644129a4600f))
* **railway-orchestrator:** use punctuality as primary key for KPI_PF_026. ([48036b1](https://github.com/flatland-association/flatland-benchmarks/commit/48036b17beaabf6923c7e82573628316b47320d6))
* use scenarios v2 for ai4realnet railway orchestrator. ([bbc048b](https://github.com/flatland-association/flatland-benchmarks/commit/bbc048b75a13aacd55cad4af2a09ce17b1a6bff2))


### Bug Fixes

* use domain queue and new benchmark ID in ai4realnet orchestrator railway integration test. ([#437](https://github.com/flatland-association/flatland-benchmarks/issues/437)) ([f338ffb](https://github.com/flatland-association/flatland-benchmarks/commit/f338ffb571781fcb0b352d6d8baa6a80f4573a28))

## [0.13.1](https://github.com/flatland-association/flatland-benchmarks/compare/v0.13.0...v0.13.1) (2025-09-17)


### Features

* csv importer refinements. ([02d0396](https://github.com/flatland-association/flatland-benchmarks/commit/02d03964f5cd6281e785d8bbaaeeab9b3e3c6511))


### Bug Fixes

* New terminology benchmark and suite ([#428](https://github.com/flatland-association/flatland-benchmarks/issues/428)) ([3c055a3](https://github.com/flatland-association/flatland-benchmarks/commit/3c055a331b5247de17e88c4560d4486d1b142832))
* python comment in generated orchestrator Python snippets. ([1ba58f1](https://github.com/flatland-association/flatland-benchmarks/commit/1ba58f1ae5dc3ef088e174b7446fe66bd12d63a0))


### Miscellaneous Chores

* release 0.13.1 ([18adb17](https://github.com/flatland-association/flatland-benchmarks/commit/18adb17f92ac73ed76177c0f125f48fc1e45055e))

## [0.13.0](https://github.com/flatland-association/flatland-benchmarks/compare/v0.12.2...v0.13.0) (2025-09-16)


### Features

* **frontend:** Render descriptions as html ([#426](https://github.com/flatland-association/flatland-benchmarks/issues/426)) ([02ba6bf](https://github.com/flatland-association/flatland-benchmarks/commit/02ba6bf3bbc6605b1610fecc04ad3ed91d17a603))


### Bug Fixes

* campaign fields not included in returned benchmark definitions ([29c084a](https://github.com/flatland-association/flatland-benchmarks/commit/29c084a08e51ca8b13125fa4982fb318457332f0))
* gen ai4realnet benchmarks SQL. ([#430](https://github.com/flatland-association/flatland-benchmarks/issues/430)) ([f1fa68b](https://github.com/flatland-association/flatland-benchmarks/commit/f1fa68b3d001dacefc55e55cf8210f89c3b8f7d2))

## [0.12.2](https://github.com/flatland-association/flatland-benchmarks/compare/v0.12.1...v0.12.2) (2025-09-16)


### Features

* Change interface PostTestResultsBody ([#419](https://github.com/flatland-association/flatland-benchmarks/issues/419)) ([952736f](https://github.com/flatland-association/flatland-benchmarks/commit/952736f16db5885fec74471e0c8c58a84c3fbff4))
* Change interface Scorings ([86a6654](https://github.com/flatland-association/flatland-benchmarks/commit/86a66540aa0423226695f92a14531595908062a9))
* Change route visibility ([#415](https://github.com/flatland-association/flatland-benchmarks/issues/415)) ([267088c](https://github.com/flatland-association/flatland-benchmarks/commit/267088c45a4fe275d450a0c6b28a4c35dfb173f5))


### Bug Fixes

* Endpoint plurals ([374e019](https://github.com/flatland-association/flatland-benchmarks/commit/374e019a922efcf9d81ff3037d5ff8c35c64d3eb))


### Miscellaneous Chores

* release 0.12.2 ([3a1faae](https://github.com/flatland-association/flatland-benchmarks/commit/3a1faaefcda7d5ff6b129e61ecdd9096b38f68c4))

## [0.12.1](https://github.com/flatland-association/flatland-benchmarks/compare/v0.12.0...v0.12.1) (2025-09-12)


### Bug Fixes

* **frontend:** Loosen url validity check for submission data ([a4fef7e](https://github.com/flatland-association/flatland-benchmarks/commit/a4fef7eb601ef328b3174a36ba124c2d5bd47540))

## [0.12.0](https://github.com/flatland-association/flatland-benchmarks/compare/v0.11.0...v0.12.0) (2025-09-10)


### Features

* add agg at benchmark/test level. ([7fbca10](https://github.com/flatland-association/flatland-benchmarks/commit/7fbca1052df98b5e36c1d77a9e5d27c35ee9808e))
* add gen fields at benchmark/test/scenario level. ([c4c4520](https://github.com/flatland-association/flatland-benchmarks/commit/c4c45202dfa9f784a841abdb8a6b756749380596))
* add info service display FAB_VERSION. ([#391](https://github.com/flatland-association/flatland-benchmarks/issues/391)) ([d5b1237](https://github.com/flatland-association/flatland-benchmarks/commit/d5b12374c1dc49799fa285fec7defbcbb6a20892))
* add queue column to test definition to override taking benchmark_id. ([4bec0ac](https://github.com/flatland-association/flatland-benchmarks/commit/4bec0ac6e1b253552b35cf519d400c62c95a63d7))
* distinguish field name and description at benchmark/test/scenario level. ([0979284](https://github.com/flatland-association/flatland-benchmarks/commit/09792840712c23992915cad0452cd4880132e467))
* fix test ids in cards importer. ([ba0bf80](https://github.com/flatland-association/flatland-benchmarks/commit/ba0bf802829571c2efb43fb85aa0d99ad7e84581))
* **frontend:** Add breadcrumbs name resolver ([#405](https://github.com/flatland-association/flatland-benchmarks/issues/405)) ([2b4efd9](https://github.com/flatland-association/flatland-benchmarks/commit/2b4efd9e1329e336cb7ef58b2687b62b64f7cfd3))
* **frontend:** Unify benchmark group flow ([#400](https://github.com/flatland-association/flatland-benchmarks/issues/400)) ([1560109](https://github.com/flatland-association/flatland-benchmarks/commit/156010950d1798ff9a4571627875d5064e2cd6d7))
* **frontent:** Generalize routing ([#412](https://github.com/flatland-association/flatland-benchmarks/issues/412)) ([8b2a78f](https://github.com/flatland-association/flatland-benchmarks/commit/8b2a78fd4f47a0422683426c6252b60bdca08816))
* gen ai4realnet orchestrator code. ([8111046](https://github.com/flatland-association/flatland-benchmarks/commit/81110463813cfeed83c89f04b03c340118ff4ea1))
* KPI database cards importer. ([c88c708](https://github.com/flatland-association/flatland-benchmarks/commit/c88c708f009103aac76dad2704cf1c2650834960))
* make example sql idempotent (add ON CONFLICT to INSERT). ([fa7fb4e](https://github.com/flatland-association/flatland-benchmarks/commit/fa7fb4e59fc41838ee5e65364727593d7b6eb025))
* use domain as queue for ai4realnet. ([33cef94](https://github.com/flatland-association/flatland-benchmarks/commit/33cef94d0316e0526123ae84c0a5721e48c7104e))
* use domain as queue for ai4realnet. ([72d2d75](https://github.com/flatland-association/flatland-benchmarks/commit/72d2d759830743a332b9d90e13cc8ab4d27a7b58))
* use SUPPORTED_CLIENT_VERSION_RANGE. ([#397](https://github.com/flatland-association/flatland-benchmarks/issues/397)) ([8e61773](https://github.com/flatland-association/flatland-benchmarks/commit/8e61773f24df9d8d9cfecdf825942c10268f0ca8))


### Bug Fixes

* pass `SUPPORTED_CLIENT_VERSION_RANGE` correctly to integration tests. ([3e58b86](https://github.com/flatland-association/flatland-benchmarks/commit/3e58b8642dc24780c45038f8fea53c54b0e3a84c))
* pass SUPPORTED_CLIENT_VERSION_RANGE correctly to integration tests. ([be708d0](https://github.com/flatland-association/flatland-benchmarks/commit/be708d02e621a7cc153b6a4e744b76d7fedb6351))

## [0.11.0](https://github.com/flatland-association/flatland-benchmarks/compare/v0.10.0...v0.11.0) (2025-08-25)


### Features

* **backend:** SQL errors are now thrown ([#381](https://github.com/flatland-association/flatland-benchmarks/issues/381)) ([0faf105](https://github.com/flatland-association/flatland-benchmarks/commit/0faf10573ae39d70b4bfb1627e2bd16d434885a4))
* **frontend:** Feedback on http error response ([#376](https://github.com/flatland-association/flatland-benchmarks/issues/376)) ([602fdb8](https://github.com/flatland-association/flatland-benchmarks/commit/602fdb88f43277495188fce616f429fb3758fe6b))
* **frontend:** Show user menu ([#369](https://github.com/flatland-association/flatland-benchmarks/issues/369)) ([871fbb0](https://github.com/flatland-association/flatland-benchmarks/commit/871fbb03140561d936ae2596a69b203a110bcbfc))
* **frontend:** Start login flow on 401 response ([#373](https://github.com/flatland-association/flatland-benchmarks/issues/373)) ([6b44618](https://github.com/flatland-association/flatland-benchmarks/commit/6b446188fa17cc6770522b6f91f92083f1fae1b6))


### Bug Fixes

* **frontend:** Table not showing primary scorings ([#378](https://github.com/flatland-association/flatland-benchmarks/issues/378)) ([55172ed](https://github.com/flatland-association/flatland-benchmarks/commit/55172edcd8887b4c892e8d116638bee92a267de2))

## [0.10.0](https://github.com/flatland-association/flatland-benchmarks/compare/v0.9.3...v0.10.0) (2025-08-18)


### Features

* **backend:** Aggregate benchmark score with campaign fields in campaign setting ([#360](https://github.com/flatland-association/flatland-benchmarks/issues/360)) ([52a1b16](https://github.com/flatland-association/flatland-benchmarks/commit/52a1b16a8503ebc1226982618e3afdf29217e380))


### Bug Fixes

* add new supported client version for f3 benchmarks. ([851528f](https://github.com/flatland-association/flatland-benchmarks/commit/851528f94a717a4e0755774aa98b6de38c3e8699))
* add new supported client version for f3 benchmarks. ([1529a12](https://github.com/flatland-association/flatland-benchmarks/commit/1529a120bb06b0ef586df3b9040ad3bab649b605))
* **backend:** Logger: preserve error messages ([#367](https://github.com/flatland-association/flatland-benchmarks/issues/367)) ([09e0568](https://github.com/flatland-association/flatland-benchmarks/commit/09e056892a2cce4a8a8fa23e4af2811969dcf7a1))

## [0.9.3](https://github.com/flatland-association/flatland-benchmarks/compare/v0.9.2...v0.9.3) (2025-07-05)


### Miscellaneous Chores

* release 0.9.3 ([d537d2d](https://github.com/flatland-association/flatland-benchmarks/commit/d537d2dc8a0d162491306bc277a771e31d239308))

## [0.9.2](https://github.com/flatland-association/flatland-benchmarks/compare/v0.9.1...v0.9.2) (2025-07-05)


### Build System

* fix version injection. ([#331](https://github.com/flatland-association/flatland-benchmarks/issues/331)) ([b07d288](https://github.com/flatland-association/flatland-benchmarks/commit/b07d288075f9d1ab76ba1aec24fa2f1956319338))

## [0.9.1](https://github.com/flatland-association/flatland-benchmarks/compare/v0.9.0...v0.9.1) (2025-07-05)


### ops

* allow args in entrypoint for fab backend. ([#329](https://github.com/flatland-association/flatland-benchmarks/issues/329)) ([22f8b50](https://github.com/flatland-association/flatland-benchmarks/commit/22f8b5099ff681c474685b36e28f473cfad115ec))

## [0.9.0](https://github.com/flatland-association/flatland-benchmarks/compare/v0.8.9...v0.9.0) (2025-07-04)


### Features

* **frontend:** Add top-level my-submission view linking to vc submissions ([#325](https://github.com/flatland-association/flatland-benchmarks/issues/325)) ([df0118f](https://github.com/flatland-association/flatland-benchmarks/commit/df0118fb4b799cde592373452b0d8abfe07ddcc4))
* **frontend:** Display submission status ([#322](https://github.com/flatland-association/flatland-benchmarks/issues/322)) ([a0bd50f](https://github.com/flatland-association/flatland-benchmarks/commit/a0bd50f5b8719cc39c2362249786919741525e6b))
* **frontend:** Manual results upload ([#324](https://github.com/flatland-association/flatland-benchmarks/issues/324)) ([eac7078](https://github.com/flatland-association/flatland-benchmarks/commit/eac707893b5b5f49a51d45f3aa404e9d7f216b31))
* Submission details ([#319](https://github.com/flatland-association/flatland-benchmarks/issues/319)) ([a8ae003](https://github.com/flatland-association/flatland-benchmarks/commit/a8ae003e9d733f7506f0608d033ea7910c3c5ba7))

## [0.8.9](https://github.com/flatland-association/flatland-benchmarks/compare/v0.8.8...v0.8.9) (2025-07-03)


### Miscellaneous Chores

* release 0.8.9 ([ea08f9a](https://github.com/flatland-association/flatland-benchmarks/commit/ea08f9afdfb48d688a1fc48d70c5e4450ad45a5e))

## [0.8.8](https://github.com/flatland-association/flatland-benchmarks/compare/v0.8.7...v0.8.8) (2025-07-03)


### Features

* **backend:** publish submissions endpoint and test. ([8dd8576](https://github.com/flatland-association/flatland-benchmarks/commit/8dd85767082ee0f8569a21981ea3455e7dd02c26))
* Benchmark group (Validation Campaign) ([#310](https://github.com/flatland-association/flatland-benchmarks/issues/310)) ([28c3329](https://github.com/flatland-association/flatland-benchmarks/commit/28c332970136786669b6db44e8908268d8137c99))
* Offline loop submission (UI and backend) ([74589cc](https://github.com/flatland-association/flatland-benchmarks/commit/74589cc756952b5a70b0c1fe3c3383d447fb977e))


### Bug Fixes

* return 201 created upon posting submission. ([c95642d](https://github.com/flatland-association/flatland-benchmarks/commit/c95642d9728b221baf26b97e57ec388a74b85521))


### Miscellaneous Chores

* release 0.8.8 ([b07f7bb](https://github.com/flatland-association/flatland-benchmarks/commit/b07f7bb002a7eb9453a8fd87796ef87bd2ca9f92))

## [0.8.7](https://github.com/flatland-association/flatland-benchmarks/compare/v0.8.6...v0.8.7) (2025-06-30)


### Features

* Add AI4REALNET example ([#280](https://github.com/flatland-association/flatland-benchmarks/issues/280)) ([222399f](https://github.com/flatland-association/flatland-benchmarks/commit/222399f922ad6bf678649aed48e0cb94bfa6d7fa))
* **backend:** add configurable logger ([#147](https://github.com/flatland-association/flatland-benchmarks/issues/147)) ([e8a3b64](https://github.com/flatland-association/flatland-benchmarks/commit/e8a3b645b6e0ab52e8c06c83a82e3b62a8b0b420))
* **backend:** Bootstrap results aggregation ([#213](https://github.com/flatland-association/flatland-benchmarks/issues/213)) ([136be30](https://github.com/flatland-association/flatland-benchmarks/commit/136be30a5c8dca2fafadad98ec45734f377d0af0))
* **backend:** Bootstrap Swagger UI ([#212](https://github.com/flatland-association/flatland-benchmarks/issues/212)) ([0e94bdc](https://github.com/flatland-association/flatland-benchmarks/commit/0e94bdc1a08ae6986f73e3b8ffa759dfc4f7d576))
* **backend:** fetch results from s3 ([#199](https://github.com/flatland-association/flatland-benchmarks/issues/199)) ([7839d98](https://github.com/flatland-association/flatland-benchmarks/commit/7839d982f327e0ff3d9d32c5c4a6c8d382daba6c))
* **backend:** Results report aggregated ([#222](https://github.com/flatland-association/flatland-benchmarks/issues/222)) ([e4f4283](https://github.com/flatland-association/flatland-benchmarks/commit/e4f42839758281ffe0c60f85720279f8ce39d4b1))
* **backend:** verify aud in jwt ([b978599](https://github.com/flatland-association/flatland-benchmarks/commit/b9785996bfe502dbba68d69c1393b4a89b661307))
* Branding AI4REALNET ([2c20acd](https://github.com/flatland-association/flatland-benchmarks/commit/2c20acd25f04d680d685a276be9c2a53ade9f072))
* Enable app customization ([#252](https://github.com/flatland-association/flatland-benchmarks/issues/252)) ([e67656b](https://github.com/flatland-association/flatland-benchmarks/commit/e67656b58e4c4f2bcf2618327c2d75715b872edc))
* **frontend:** Tabular display of KPIs ([#262](https://github.com/flatland-association/flatland-benchmarks/issues/262)) ([0a8d554](https://github.com/flatland-association/flatland-benchmarks/commit/0a8d554245dd72e5989822db49ccf00721e289ea))
* logs to s3 instead of redis. ([#183](https://github.com/flatland-association/flatland-benchmarks/issues/183)) ([7c12357](https://github.com/flatland-association/flatland-benchmarks/commit/7c12357926d4f53158c6d009ff2dc21fe94b9566))
* Run submission in orchestrator. ([b700f2d](https://github.com/flatland-association/flatland-benchmarks/commit/b700f2d494d2910dfb89b1e04dc342638901e847))


### Bug Fixes

* environment.yml for flatland-rl==4.0.4. Workaround can be removed with flatland==4.0.5. ([#163](https://github.com/flatland-association/flatland-benchmarks/issues/163)) ([69710a3](https://github.com/flatland-association/flatland-benchmarks/commit/69710a37dfeaa5263b6a2de2eeea9e6e58340b41))
* evaluate default value for Docker image tag when triggered by push on main. ([#146](https://github.com/flatland-association/flatland-benchmarks/issues/146)) ([885a3ee](https://github.com/flatland-association/flatland-benchmarks/commit/885a3eee6f39faf58e27658df3efebf32ec45a31))
* Fix missing descriptions ([94f7116](https://github.com/flatland-association/flatland-benchmarks/commit/94f71163d64fd94b6a0c62ade7ca5b60779a0fb1))
* **frontend:** build fails ([#220](https://github.com/flatland-association/flatland-benchmarks/issues/220)) ([fa7c36d](https://github.com/flatland-association/flatland-benchmarks/commit/fa7c36dbf6df6963e2f6a5d0b2570952034425bf))
* license SPDX Identifier enforced since 7.14.0 of openapi-generator. ([#271](https://github.com/flatland-association/flatland-benchmarks/issues/271)) ([2a7dddf](https://github.com/flatland-association/flatland-benchmarks/commit/2a7dddf80bb110313cfa49e94fd694b32a452279))


### Miscellaneous Chores

* release 0.4.2 ([#151](https://github.com/flatland-association/flatland-benchmarks/issues/151)) ([b8f6ae3](https://github.com/flatland-association/flatland-benchmarks/commit/b8f6ae3ab48ba7b7caaa0413d21f536e62b5b52c))
* release 0.8.1 ([c69d96c](https://github.com/flatland-association/flatland-benchmarks/commit/c69d96ca51a1f2aff2caa867342b601f391ae8a3))
* release 0.8.1 ([cfb6ea0](https://github.com/flatland-association/flatland-benchmarks/commit/cfb6ea0d97e2bfbe0c59b4062d65caeaa83fc1cf))
* release 0.8.2 ([c752f0f](https://github.com/flatland-association/flatland-benchmarks/commit/c752f0f31eaa95ba82e7ad695c9ae9fcd0b3e9b9))
* release 0.8.3 ([96c0518](https://github.com/flatland-association/flatland-benchmarks/commit/96c0518e4cdedb93866ba147a4008ce4ae21b56a))
* release 0.8.4 ([cbdab77](https://github.com/flatland-association/flatland-benchmarks/commit/cbdab778795bb68d1f6fac5a223a3ed9e31d7c6c))
* release 0.8.5 ([d7aad1e](https://github.com/flatland-association/flatland-benchmarks/commit/d7aad1e657ca0d4926da9ca32112aa05f072cd73))
* release 0.8.6 ([46eb35a](https://github.com/flatland-association/flatland-benchmarks/commit/46eb35ac821adea6d56151b181053cd0fbc6b2c5))
* release 0.8.7 ([361ed7a](https://github.com/flatland-association/flatland-benchmarks/commit/361ed7a1619b9895b42eb77dc6fe14c13812d679))


### Continuous Integration

* fix typo int image tag. ([#155](https://github.com/flatland-association/flatland-benchmarks/issues/155)) ([6009201](https://github.com/flatland-association/flatland-benchmarks/commit/600920116b1e5b4b753e372604fb53876e670b89))
* inline image build jobs instead of triggering workflows from release-please workflow. ([#153](https://github.com/flatland-association/flatland-benchmarks/issues/153)) ([4b38913](https://github.com/flatland-association/flatland-benchmarks/commit/4b389137dcd9dc2e539710c23479755ef5bb0d9e))

## [0.8.6](https://github.com/flatland-association/flatland-benchmarks/compare/v0.8.5...v0.8.6) (2025-06-30)


### Miscellaneous Chores

* release 0.8.6 ([46eb35a](https://github.com/flatland-association/flatland-benchmarks/commit/46eb35ac821adea6d56151b181053cd0fbc6b2c5))

## [0.8.5](https://github.com/flatland-association/flatland-benchmarks/compare/v0.8.4...v0.8.5) (2025-06-30)


### Miscellaneous Chores

* release 0.8.5 ([d7aad1e](https://github.com/flatland-association/flatland-benchmarks/commit/d7aad1e657ca0d4926da9ca32112aa05f072cd73))

## [0.8.4](https://github.com/flatland-association/flatland-benchmarks/compare/v0.8.3...v0.8.4) (2025-06-30)


### Features

* Branding AI4REALNET ([2c20acd](https://github.com/flatland-association/flatland-benchmarks/commit/2c20acd25f04d680d685a276be9c2a53ade9f072))


### Miscellaneous Chores

* release 0.8.4 ([cbdab77](https://github.com/flatland-association/flatland-benchmarks/commit/cbdab778795bb68d1f6fac5a223a3ed9e31d7c6c))

## [0.8.3](https://github.com/flatland-association/flatland-benchmarks/compare/v0.8.2...v0.8.3) (2025-06-30)


### Miscellaneous Chores

* release 0.8.3 ([96c0518](https://github.com/flatland-association/flatland-benchmarks/commit/96c0518e4cdedb93866ba147a4008ce4ae21b56a))

## [0.8.2](https://github.com/flatland-association/flatland-benchmarks/compare/v0.8.1...v0.8.2) (2025-06-27)


### Miscellaneous Chores

* release 0.8.2 ([c752f0f](https://github.com/flatland-association/flatland-benchmarks/commit/c752f0f31eaa95ba82e7ad695c9ae9fcd0b3e9b9))

## [0.8.1](https://github.com/flatland-association/flatland-benchmarks/compare/v0.8.0...v0.8.1) (2025-06-27)


### Miscellaneous Chores

* release 0.8.1 ([c69d96c](https://github.com/flatland-association/flatland-benchmarks/commit/c69d96ca51a1f2aff2caa867342b601f391ae8a3))
* release 0.8.1 ([cfb6ea0](https://github.com/flatland-association/flatland-benchmarks/commit/cfb6ea0d97e2bfbe0c59b4062d65caeaa83fc1cf))

## [0.8.0](https://github.com/flatland-association/flatland-benchmarks/compare/v0.7.1...v0.8.0) (2025-06-27)


### Features

* Add AI4REALNET example ([#280](https://github.com/flatland-association/flatland-benchmarks/issues/280)) ([222399f](https://github.com/flatland-association/flatland-benchmarks/commit/222399f922ad6bf678649aed48e0cb94bfa6d7fa))
* Enable app customization ([#252](https://github.com/flatland-association/flatland-benchmarks/issues/252)) ([e67656b](https://github.com/flatland-association/flatland-benchmarks/commit/e67656b58e4c4f2bcf2618327c2d75715b872edc))
* **frontend:** Tabular display of KPIs ([#262](https://github.com/flatland-association/flatland-benchmarks/issues/262)) ([0a8d554](https://github.com/flatland-association/flatland-benchmarks/commit/0a8d554245dd72e5989822db49ccf00721e289ea))
* Run submission in orchestrator. ([b700f2d](https://github.com/flatland-association/flatland-benchmarks/commit/b700f2d494d2910dfb89b1e04dc342638901e847))


### Bug Fixes

* license SPDX Identifier enforced since 7.14.0 of openapi-generator. ([#271](https://github.com/flatland-association/flatland-benchmarks/issues/271)) ([2a7dddf](https://github.com/flatland-association/flatland-benchmarks/commit/2a7dddf80bb110313cfa49e94fd694b32a452279))

## [0.7.1](https://github.com/flatland-association/flatland-benchmarks/compare/v0.7.0...v0.7.1) (2025-06-23)


### Bug Fixes

* Fix missing descriptions ([94f7116](https://github.com/flatland-association/flatland-benchmarks/commit/94f71163d64fd94b6a0c62ade7ca5b60779a0fb1))

## [0.7.0](https://github.com/flatland-association/flatland-benchmarks/compare/v0.6.0...v0.7.0) (2025-06-11)


### Features

* **backend:** Bootstrap results aggregation ([#213](https://github.com/flatland-association/flatland-benchmarks/issues/213)) ([136be30](https://github.com/flatland-association/flatland-benchmarks/commit/136be30a5c8dca2fafadad98ec45734f377d0af0))
* **backend:** Bootstrap Swagger UI ([#212](https://github.com/flatland-association/flatland-benchmarks/issues/212)) ([0e94bdc](https://github.com/flatland-association/flatland-benchmarks/commit/0e94bdc1a08ae6986f73e3b8ffa759dfc4f7d576))
* **backend:** fetch results from s3 ([#199](https://github.com/flatland-association/flatland-benchmarks/issues/199)) ([7839d98](https://github.com/flatland-association/flatland-benchmarks/commit/7839d982f327e0ff3d9d32c5c4a6c8d382daba6c))
* **backend:** Results report aggregated ([#222](https://github.com/flatland-association/flatland-benchmarks/issues/222)) ([e4f4283](https://github.com/flatland-association/flatland-benchmarks/commit/e4f42839758281ffe0c60f85720279f8ce39d4b1))


### Bug Fixes

* **frontend:** build fails ([#220](https://github.com/flatland-association/flatland-benchmarks/issues/220)) ([fa7c36d](https://github.com/flatland-association/flatland-benchmarks/commit/fa7c36dbf6df6963e2f6a5d0b2570952034425bf))

## [0.6.0](https://github.com/flatland-association/flatland-benchmarks/compare/v0.5.0...v0.6.0) (2025-04-28)


### Features

* **backend:** verify aud in jwt ([b978599](https://github.com/flatland-association/flatland-benchmarks/commit/b9785996bfe502dbba68d69c1393b4a89b661307))
* logs to s3 instead of redis. ([#183](https://github.com/flatland-association/flatland-benchmarks/issues/183)) ([7c12357](https://github.com/flatland-association/flatland-benchmarks/commit/7c12357926d4f53158c6d009ff2dc21fe94b9566))

## [0.5.0](https://github.com/flatland-association/flatland-benchmarks/compare/v0.4.4...v0.5.0) (2025-02-21)


### Features

* **backend:** add configurable logger ([#147](https://github.com/flatland-association/flatland-benchmarks/issues/147)) ([e8a3b64](https://github.com/flatland-association/flatland-benchmarks/commit/e8a3b645b6e0ab52e8c06c83a82e3b62a8b0b420))


### Bug Fixes

* environment.yml for flatland-rl==4.0.4. Workaround can be removed with flatland==4.0.5. ([#163](https://github.com/flatland-association/flatland-benchmarks/issues/163)) ([69710a3](https://github.com/flatland-association/flatland-benchmarks/commit/69710a37dfeaa5263b6a2de2eeea9e6e58340b41))

## [0.4.4](https://github.com/flatland-association/flatland-benchmarks/compare/v0.4.3...v0.4.4) (2025-02-14)


### Continuous Integration

* fix typo int image tag. ([#155](https://github.com/flatland-association/flatland-benchmarks/issues/155)) ([6009201](https://github.com/flatland-association/flatland-benchmarks/commit/600920116b1e5b4b753e372604fb53876e670b89))

## [0.4.3](https://github.com/flatland-association/flatland-benchmarks/compare/v0.4.2...v0.4.3) (2025-02-14)


### Continuous Integration

* inline image build jobs instead of triggering workflows from release-please workflow. ([#153](https://github.com/flatland-association/flatland-benchmarks/issues/153)) ([4b38913](https://github.com/flatland-association/flatland-benchmarks/commit/4b389137dcd9dc2e539710c23479755ef5bb0d9e))

## [0.4.2](https://github.com/flatland-association/flatland-benchmarks/compare/v0.4.1...v0.4.2) (2025-02-13)


### Miscellaneous Chores

* release 0.4.2 ([#151](https://github.com/flatland-association/flatland-benchmarks/issues/151)) ([b8f6ae3](https://github.com/flatland-association/flatland-benchmarks/commit/b8f6ae3ab48ba7b7caaa0413d21f536e62b5b52c))

## [0.4.1](https://github.com/flatland-association/flatland-benchmarks/compare/v0.4.0...v0.4.1) (2025-02-13)


### Bug Fixes

* evaluate default value for Docker image tag when triggered by push on main. ([#146](https://github.com/flatland-association/flatland-benchmarks/issues/146)) ([885a3ee](https://github.com/flatland-association/flatland-benchmarks/commit/885a3eee6f39faf58e27658df3efebf32ec45a31))

## [0.4.0](https://github.com/flatland-association/flatland-benchmarks/compare/v0.3.0...v0.4.0) (2025-02-11)

* [Fixed] Fix passing through S3_UPLOAD_PATH_TEMPLATE and S3_UPLOAD_PATH_TEMPLATE_USE_SUBMISSION_ID from compute worker to evaluator. by @chenkins in https://github.com/flatland-association/flatland-benchmarks/pull/95
* [Changed] Run checks upon push to main and daily on default branch. by @chenkins in https://github.com/flatland-association/flatland-benchmarks/pull/96
* [Added] Display and store evaluation result by @Holzchopf in https://github.com/flatland-association/flatland-benchmarks/pull/101
* [Security] Update npm packages by @Holzchopf in https://github.com/flatland-association/flatland-benchmarks/pull/102
* [Changed] #31 Publish result when eula accepted by @Holzchopf in https://github.com/flatland-association/flatland-benchmarks/pull/106
* [Changed] #103 Use same theme as flatland.cloud by @Holzchopf in https://github.com/flatland-association/flatland-benchmarks/pull/107
* [Added] #30 Public leaderboard by @Holzchopf in https://github.com/flatland-association/flatland-benchmarks/pull/109
* [Changed] #98 Use python 3.13 for compute worker. by @chenkins in https://github.com/flatland-association/flatland-benchmarks/pull/100
* [Changed] #81 Get rid of pvc and ad-hoc pod in favor of s3. by @chenkins in https://github.com/flatland-association/flatland-benchmarks/pull/112
* [Added] #69 Add timeout for k8s jobs. by @chenkins in https://github.com/flatland-association/flatland-benchmarks/pull/110
* [Changed] #94 UUID for submissions and results by @Holzchopf in https://github.com/flatland-association/flatland-benchmarks/pull/113
* [Added] #75 Make supported client versions configurable. by @chenkins in https://github.com/flatland-association/flatland-benchmarks/pull/115
* [Changed] #9 Remove submission template in favor of external starterkit. by @chenkins in https://github.com/flatland-association/flatland-benchmarks/pull/111
* [Changed] Reduce Rabbit healthcheck interval. by @chenkins in https://github.com/flatland-association/flatland-benchmarks/pull/118
* [Changed] Cleanup pr template. by @chenkins in https://github.com/flatland-association/flatland-benchmarks/pull/121
* [Added] #78 Evaluate only selected tests by @chenkins in https://github.com/flatland-association/flatland-benchmarks/pull/117
* [Changed] #105 Submission flow by @Holzchopf in https://github.com/flatland-association/flatland-benchmarks/pull/116
* [Changed] #10 Download environments from S3 in k8s initContainers. by @chenkins in https://github.com/flatland-association/flatland-benchmarks/pull/126
* [Added] #99 Fail fast if either submission or evaluation fails. by @chenkins in https://github.com/flatland-association/flatland-benchmarks/pull/119
* [Changed] #104 #120 Improve submission UX and leaderboard by @Holzchopf in https://github.com/flatland-association/flatland-benchmarks/pull/129
* [Changed] #93 #33 #130 UI updates by @Holzchopf in https://github.com/flatland-association/flatland-benchmarks/pull/131
* [Security] #108 #88 Backend auth guard by @Holzchopf in https://github.com/flatland-association/flatland-benchmarks/pull/134
* [Added] #10 Env generation for Flatland 3. by @chenkins in https://github.com/flatland-association/flatland-benchmarks/pull/128

## [0.3.0](https://github.com/flatland-association/flatland-benchmarks/compare/v0.0.0...v0.3.0) (2025-02-05)

* [Added] #1 Repo Initialization. by @chenkins in https://github.com/flatland-association/flatland-benchmarks/pull/13
* [Added] Add CHANGELOG.md, CONTRIBUTING.MD and pr template. by @chenkins in https://github.com/flatland-association/flatland-benchmarks/pull/18
* [Added] #3 Data Model Frontend/Backend by @Holzchopf in https://github.com/flatland-association/flatland-benchmarks/pull/17
* [Added] #2 High-Level Architecture description. by @chenkins in https://github.com/flatland-association/flatland-benchmarks/pull/14
* [Added] #4 story frontend template by @Holzchopf in https://github.com/flatland-association/flatland-benchmarks/pull/19
* [Changed] Update `pull_request_template.md` by @chenkins in https://github.com/flatland-association/flatland-benchmarks/pull/24
* [Added] #8 Cloud Deployment Bootstrapping. by @chenkins in https://github.com/flatland-association/flatland-benchmarks/pull/23
* [Changed] #4 Minor template cleanup by @Holzchopf in https://github.com/flatland-association/flatland-benchmarks/pull/22
* [Added] #6 `@flatland-association/flatland-ui` library for UI components.. by @Holzchopf in https://github.com/flatland-association/flatland-benchmarks/pull/25
* [Fixed] Fix backend entrypoint. by @chenkins in https://github.com/flatland-association/flatland-benchmarks/pull/28
* [Changed] Cleanup repo/app name: flatland-benchmarks/Flatland Benchmarks/FAB/fab-. by @chenkins in https://github.com/flatland-association/flatland-benchmarks/pull/29
* [Added] #4 Bootstrapping Evaluation by @chenkins in https://github.com/flatland-association/flatland-benchmarks/pull/20
* [Fixed] #35 Fix RabbitMQ High CPU Usage. by @chenkins in https://github.com/flatland-association/flatland-benchmarks/pull/37
* [Changed] Cleanup after repo renaming. by @chenkins in https://github.com/flatland-association/flatland-benchmarks/pull/44
* [Changed] Simplify story issue template to general task. by @chenkins in https://github.com/flatland-association/flatland-benchmarks/pull/61
* [Added] #27 Cloud Deployment. by @chenkins in https://github.com/flatland-association/flatland-benchmarks/pull/38
* [Added] #7 #26 refine submission flow by @Holzchopf in https://github.com/flatland-association/flatland-benchmarks/pull/51
* [Added] #56 Bootstrap Unit Test Coverage for fab-flatland3-compute-worker by @chenkins in https://github.com/flatland-association/flatland-benchmarks/pull/58
* [Added] #57 Bootstrap Integration Test Coverage for fab-flatland-compute-worker and fab-flatland3-evaluator by @chenkins in https://github.com/flatland-association/flatland-benchmarks/pull/67
* [Fixed] #49 Fix nginx config supporting paths. by @chenkins in https://github.com/flatland-association/flatland-benchmarks/pull/77
* [Fixed] Fix invalid checks.yaml. by @chenkins in https://github.com/flatland-association/flatland-benchmarks/pull/79
* [Fixed] #49 Fix path, failing in gh by @chenkins in https://github.com/flatland-association/flatland-benchmarks/pull/80
* [Added] 59 Update interface documentation by @chenkins in https://github.com/flatland-association/flatland-benchmarks/pull/84
* [Added] #65 Pass `output.csv` and `output.json`: `evaluator` -> `orchestrator` -> `redis` (-> `backend`) by @chenkins in https://github.com/flatland-association/flatland-benchmarks/pull/68
* [Added] #40 k8s compute worker implementation by @chenkins in https://github.com/flatland-association/flatland-benchmarks/pull/83
* [Changed] Use gh releases for changelog keeping. by @chenkins in https://github.com/flatland-association/flatland-benchmarks/pull/85
* [Changed] #46 Use non-super-user to run compute worker. by @chenkins in https://github.com/flatland-association/flatland-benchmarks/pull/72
* [Added] #6 Keycloak authentication integration frontend by @Holzchopf in https://github.com/flatland-association/flatland-benchmarks/pull/76
* [Fix] Fix broken link to ci badge. by @chenkins in https://github.com/flatland-association/flatland-benchmarks/pull/89
* [Fixed] Fix missing `pandas` dependency in compute worker. by @chenkins in https://github.com/flatland-association/flatland-benchmarks/pull/90
* [Fixed] Fix compute worker: env var mismatch for redis. Fix missing file. Add config options for evaluator. by @chenkins in https://github.com/flatland-association/flatland-benchmarks/pull/91

## New Contributors

* @Holzchopf made their first contribution in https://github.com/flatland-association/flatland-benchmarks/pull/17
