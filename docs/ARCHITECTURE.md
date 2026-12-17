# Flatland Benchmarks Architecture Overview

**About arc42**

arc42, the template for documentation of software and system
architecture.

Template Version 8.2 EN. (based upon AsciiDoc version), January 2023

Created, maintained and © by Dr. Peter Hruschka, Dr. Gernot Starke and
contributors. See <https://arc42.org>.

<div class="note">

This version of the template contains some help and explanations. It is
used for familiarization with arc42 and the understanding of the
concepts. For documentation of your own system you use better the
*plain* version.

</div>

# Introduction and Goals

Describes the relevant requirements and the driving forces that software
architects and development team must consider. These include

- underlying business goals,

- essential features,

- essential functional requirements,

- quality goals for the architecture and

- relevant stakeholders and their expectations

## Requirements Overview

<div class="formalpara-title">

**Contents**

</div>

Short description of the functional requirements, driving forces,
extract (or abstract) of requirements. Link to (hopefully existing)
requirements documents (with version number and information where to
find it).

<div class="formalpara-title">

**Motivation**

</div>

From the point of view of the end users a system is created or modified
to improve support of a business activity and/or improve the quality.

<div class="formalpara-title">

**Form**

</div>

Short textual description, probably in tabular use-case format. If
requirements documents exist this overview should refer to these
documents.

Keep these excerpts as short as possible. Balance readability of this
document with potential redundancy w.r.t to requirements documents.

See [Introduction and Goals](https://docs.arc42.org/section-1/) in the
arc42 documentation.

## Quality Goals

<div class="formalpara-title">

**Contents**

</div>

The top three (max five) quality goals for the architecture whose
fulfillment is of highest importance to the major stakeholders. We
really mean quality goals for the architecture. Don’t confuse them with
project goals. They are not necessarily identical.

Consider this overview of potential topics (based upon the ISO 25010
standard):

![Categories of Quality
Requirements](./img/architecture/01_2_iso-25010-topics-EN.drawio.png)

<div class="formalpara-title">

**Motivation**

</div>

You should know the quality goals of your most important stakeholders,
since they will influence fundamental architectural decisions. Make sure
to be very concrete about these qualities, avoid buzzwords. If you as an
architect do not know how the quality of your work will be judged…

<div class="formalpara-title">

**Form**

</div>

A table with quality goals and concrete scenarios, ordered by priorities

## Stakeholders

<div class="formalpara-title">

**Contents**

</div>

Explicit overview of stakeholders of the system, i.e. all person, roles
or organizations that

- should know the architecture

- have to be convinced of the architecture

- have to work with the architecture or with code

- need the documentation of the architecture for their work

- have to come up with decisions about the system or its development

<div class="formalpara-title">

**Motivation**

</div>

You should know all parties involved in development of the system or
affected by the system. Otherwise, you may get nasty surprises later in
the development process. These stakeholders determine the extent and the
level of detail of your work and its results.

<div class="formalpara-title">

**Form**

</div>

Table with role names, person names, and their expectations with respect
to the architecture and its documentation.

| Role/Name   | Contact        | Expectations       |
|-------------|----------------|--------------------|
| *\<Role-1>* | *\<Contact-1>* | *\<Expectation-1>* |
| *\<Role-2>* | *\<Contact-2>* | *\<Expectation-2>* |

# Architecture Constraints

<div class="formalpara-title">

**Contents**

</div>

Any requirement that constraints software architects in their freedom of
design and implementation decisions or decision about the development
process. These constraints sometimes go beyond individual systems and
are valid for whole organizations and companies.

<div class="formalpara-title">

**Motivation**

</div>

Architects should know exactly where they are free in their design
decisions and where they must adhere to constraints. Constraints must
always be dealt with; they may be negotiable, though.

<div class="formalpara-title">

**Form**

</div>

Simple tables of constraints with explanations. If needed you can
subdivide them into technical constraints, organizational and political
constraints and conventions (e.g. programming or versioning guidelines,
documentation or naming conventions)

See [Architecture Constraints](https://docs.arc42.org/section-2/) in the
arc42 documentation.

# Context and Scope

> [!NOTE]  Context and scope - as the name suggests - delimits your system (i.e. your scope) from all its communication partners (neighboring systems and your scope) from all its communication partners (neighboring systems and users, i.e. the context of your system). It thereby specifies the external interfaces.
> The FAB system is supposed to support validation campaigns in two modes

* FAB-internal evaluation: domain-specific evaluation systems are managed and spawned by FAB
* FAB-external evaluation: evaluation is performed externally to FAB, the results are uploaded to FAB either manually or via a technical interface by the FAB-external evaluation system.

![SystemContext.drawio.png](img/architecture/SystemContext.drawio.png)

Arrows represent control flow.
Both, FAB-internal and FAB-external evaluation, can be closed-loop or interactive-loop (see above). Offline-loop is always FAB-external.

| System/Role                                 | Description                                                                                                                                                                                                                                                              |
|---------------------------------------------|--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| FAB                                         | central hub for validation campaign evaluation results. Entry-point for FAB-internal evaluation.                                                                                                                                                                         |
| External Domain-Specific Evaluation Systems | run FAB-external evaluations.                                                                                                                                                                                                                                            |
| Algorithmic Researcher                      | requests simulation for scenario and analyses scenario outcome, either from FAB (FAB-internal evaluation) or Domain-Specific Evaluation System (FAB-external evaluation)                                                                                                 |
| Human-in-the-Loop Researcher                | requests simulation for scenario and analyses run information or measurements,                                                                                                                                                                                           |
| Operator                                    | interacts with HMI, issuing requests to HMI based on information or action options from HMI.                                                                                                                                                                             |
| Domain Expert Evaluator                     | analyses scenario outcomes, either from FAB (FAB-internal evaluation) or Domain-Specific Evaluation System (FAB-external evaluation), or uploads scenario outcomes to FAB from FAB-external evaluations. Domain Expert Evaluator may interview Operators for evaluation. |

## Business Context

<div class="formalpara-title">

**Contents**

</div>

Specification of **all** communication partners (users, IT-systems, …)
with explanations of domain specific inputs and outputs or interfaces.
Optionally you can add domain specific formats or communication
protocols.

<div class="formalpara-title">

**Motivation**

</div>

All stakeholders should understand which data are exchanged with the
environment of the system.

<div class="formalpara-title">

**Form**

</div>

All kinds of diagrams that show the system as a black box and specify
the domain interfaces to communication partners.

Alternatively (or additionally) you can use a table. The title of the
table is the name of your system, the three columns contain the name of
the communication partner, the inputs, and the outputs.

**\<Diagram or Table>**

**\<optionally: Explanation of external domain interfaces>**

## Technical Context

The following [Architecture Diagram](https://mermaid.js.org/syntax/architecture) shows the interplay of the FAB components:

```mermaid
architecture-beta
group api(cloud)[Validation Campaign Hub]

service db(database)[Database] in api
service frontend(server)[Frontend] in api
service backend(server)[Backend] in api
service broker(internet)[Broker] in api
service keycloak(server)[IAM] in api


group railway(cloud)[Railway]
service orchestratorailway(server)[Ochestrator] in railway
service evaluatorrailway(server)[Test Runner and Test Evaluator] in railway

group Cloudstorage(cloud)[Cloud Provider]
service s3(disk)[S3 Object Storage] in Cloudstorage

group gh(cloud)[GitHub]
service ghcr(disk)[ghcr] in gh


junction junctionBackend in api


frontend:R -- L:backend
backend:B -- T:junctionBackend
backend:T -- B:broker

broker:R -- L:orchestratorailway
orchestratorailway:B -- T:evaluatorrailway
evaluatorrailway:L -- R:backend
junctionBackend:T -- B:backend

junctionBackend:R -- L:keycloak
junctionBackend:L -- R:db


evaluatorrailway:R -- L:s3
evaluatorrailway:B -- L:ghcr
```

| Component             | Description                                                                                                       | Technical                         |
|-----------------------|-------------------------------------------------------------------------------------------------------------------|-----------------------------------|
| Frontend              | Web pages for managing, viewing and uploading campaign results/competition submissions                            | Node, JS, HTML                    |
| Backend               | Campaign/competition/benchmark metadata and results                                                               | REST, Node, JS, HTML              |
| Database              | Metadata and results store                                                                                        | PostgreSQL                        |
| Broker                | Message queues for triggering evaluation and signalling status between backend and domain-specific orchestrators. | RabbitMQ                          |
| IAM                   | Identity Access Management for backend services: users and groups                                                 | Keycloak                          |
| Orchestrator Domain A | Manages pool of evaluation workers                                                                                | Blueprint: Celery                 |
| Evaluator Domain A    | Evaluation worker.                                                                                                | Blueprint: Python + bash + Docker |
| Object Storage        | Raw tabular results are uploaded to object storage from evaluator and fetched by backend.                         | AWS S3 compatible object storage  |

And the following [information flow diagram](https://www.uml-diagrams.org/information-flow-diagrams.html) additionally reflects closed-loop or interactive-loop, both of FAB-internal and FAB-external evaluation (ignoring FAB system boundary, i.e. whether the domain-specific evaluation systems are managed by FAB or external).

![Closed_and_Interactive_Loop_Eval.drawio.png](img/architecture/Closed_and_Interactive_Loop_Eval.drawio.png)

### Level 1 Components

| Component             | Responsibility                                                                                                                           | Example                                                                          |
|-----------------------|------------------------------------------------------------------------------------------------------------------------------------------|----------------------------------------------------------------------------------|
| FAB Web+Backend       | Manage scenarios for FAB-internal evaluation. Manage validation campaigns and results for both FAB-internal and FAB-external evaluation. | FAB                                                                              |
| Prediction Module     | Step from state at time t.                                                                                                               | Flatland 3 environment                                                           |
| Scenario Driver       | Hooks into simulation engine to provide state at time t (en lieu of production information system) for validation purposes.              |                                                                                  |
| Scenario Evaluator    | Evaluate scenario outcome for validation purposes.                                                                                       | FAB Flatland 3 evaluator (conceptually computing metrics/KPIs on the trajectory) |
| Evaluation Submodule  | Provide prediction for specified scenario.                                                                                               |                                                                                  |
| Recommendation Module | Provide recommendation to HMI.                                                                                                           |                                                                                  |
| HMI Module            | Provide information and action options to Operator.                                                                                      | Interactive AI Frontend  with Flatland event services                            |

### Level 2 Components

| Component           | Responsibility                                                                                     | Example                                                                 |
|---------------------|----------------------------------------------------------------------------------------------------|-------------------------------------------------------------------------|
| Simulation Engine   | Run simulation for state and scenario, brokering actions between AI agent and digital environment. | FAB Flatland 3 evaluator stepping the env with actions from submission. |
| Digital Environment | Update state based on actions (step).                                                              | Flatland 3 env, Grid2Ops                                                |
| AI Agent            | Provide actions based on observations from state                                                   | FAB Flatland 3 submission                                               |

> [!IMPORTANT]  
> Arrows indicate the direction of information flow and not direction of calls!

# Solution Strategy

<div class="formalpara-title">

**Contents**

</div>

A short summary and explanation of the fundamental decisions and
solution strategies, that shape system architecture. It includes

- technology decisions

- decisions about the top-level decomposition of the system, e.g.
  usage of an architectural pattern or design pattern

- decisions on how to achieve key quality goals

- relevant organizational decisions, e.g. selecting a development
  process or delegating certain tasks to third parties.

<div class="formalpara-title">

**Motivation**

</div>

These decisions form the cornerstones for your architecture. They are
the foundation for many other detailed decisions or implementation
rules.

<div class="formalpara-title">

**Form**

</div>

Keep the explanations of such key decisions short.

Motivate what was decided and why it was decided that way, based upon
problem statement, quality goals and key constraints. Refer to details
in the following sections.

See [Solution Strategy](https://docs.arc42.org/section-4/) in the arc42
documentation.

# Building Block View

### Level 1

> [!NOTE]
> [building block view](https://docs.arc42.org/section-5/) shows the static decomposition of the system into building blocks (modules, components, subsystems, classes, interfaces, packages, libraries, frameworks, layers, partitions, tiers, functions, macros, operations, data structures, …) as well as their dependencies (relationships, associations, …)

The following diagram shows the building blocks in the Flatland 3 benchmarking closed loop:

![InformationFlow.drawio.png](./img/architecture/InformationFlow.drawio.png)

Implementation:

* closed-loop: orchestrator polls broker, uploads results to S3 and to the backend via the `/results` REST API
* interactive or offline loop: results uploaded manually via `/results` REST API

### Level 2

Inspired by [LIPS](https://github.com/IRT-SystemX/LIPS), high-level data model is as follows:

![DataModel.drawio.png](img/architecture/DataModel.drawio.png)

Here's an overview of the aggregation:

![Aggregation.drawio.png](img/architecture/Aggregation.drawio.png)

* A submission is always with respect to a benchmark.
* Raw result data is always with respect to submission and scenario.
* Benchmark definition contains
* Available aggregation functions: `SUM`, `NANSUM`, (weighted or equal weights if undefined) `MEAN`, (weighted or equal weights if undefined) `NANMEDIAN`, `MEDIAN`, `NANMEDIAN`

### Level 3

**Remarks**

* The definitions are linked top-down (could be normalized). ⚠️ Although we do not enforce it in the DB schema, benchmarks/tests/scenarios are never used by more than one parent.
* Field definitions can be re-used, but often they will be 1:1 with benchmark
* We accept the following slight inconsistencies:
  * we use `key` instead of `name` in `results` and `fields`
  * we use `key` instead of uuid in results API as unique key
  * Accepting the above convention, we could drop (marked `*` below)
    * `test_id` in `results`
    * `benchmark_id` in `submissions`

```mermaid
erDiagram
  suites one to zero or more benchmarks: benchmark_ids
  benchmarks one to zero or more fields: field_ids
  benchmarks one to zero or more fields: campaign_field_ids
  benchmarks one to zero or more tests: test_ids
  tests one to zero or more fields: field_ids
  scenarios one to zero or more fields: field_ids
  results many to many tests: "test_id*"
  results many to 1 scenarios: scenario_id
  results many to 1 submissions: submission_id
  results many to one fields: key
  submissions many to 1 benchmarks: "benchmark_id*"
  submissions many to many tests: test_ids
  submissions many to many scenarios: scenario_ids
  submissions one to zero or more submission_statuses: submission_id

  fields {
    uuid id PK
    character key
    text description
    agg_func agg_func
    json agg_fields
    double agg_weights
    boolean agg_lateral
  }

  results {
    uuid scenario_id PK, FK
    uuid test_id PK, FK "*"
    uuid submission_id PK, FK
    character key FK
    double value
  }

  submissions {
    uuid id PK
    uuid benchmark_id FK "*"
    uuid[] test_ids FK
    jsonb scenario_ids "test ID to scenario IDs, admin only"
    character name
    text description
    character submission_data_url
    character code_repository
    timestamp submitted_at
    uuid submitted_by FK
    character submitted_by_username
    boolean published
    character tags
  }

  submission_statuses {
    uuid submission_id PK, FK
    timestamp timestamp PK
    submission_status status
    character message
  }

  suites {
    uuid id PK
    character name
    text description
    suite_setup setup
    uuid[] benchmark_ids FK
    json contents
  }

  benchmarks {
    uuid id PK
    character name
    text description
    uuid[] field_ids FK
    uuid[] test_ids FK
    character docker_image
    json evaluator_data
    uuid[] campaign_field_ids FK
    json contents
    timestamp deadline
  }

  tests {
    uuid id PK
    character name
    text description
    uuid[] field_ids FK
    uuid[] scenario_ids FK
    loop loop
    character queue
  }

  scenarios {
    uuid id PK
    character name
    text description
    uuid[] field_ids FK
  }

```

Regarding `campaign_field_ids`, see aggregation above and [Aggregation.drawio.png](img/architecture/Aggregation.drawio.png).

Types:

```mermaid
erDiagram
  "TYPE agg_func AS ENUM" {
    v SUM
    v NANSUM
    v MEAN
    v NANMEAN
    v MEADIAN
    v NANMEDIAN
  }
  "TYPE suite_setup AS ENUM" {
    v DEFAULT
    v COMPETITION
    v CAMPAIGN
  }

  "TYPE loop AS ENUM" {
    v CLOSED
    v INTERACTIVE
    v OFFLINE
  }

  "TYPE submission_status AS ENUM" {
    v SUBMITTED
    v STARTED
    v SUCCESS
    v FAILURE
  }
```

### API Roles

- `--`: can view results
- `User`: can submit and upload results
- `Admin`: can define benchmarks (no API yet)

### Setups

| ↕️️ aspect / ↔️️setup                         | benchmarking                                                                                                   | competition                                                                                                    | campaign                                                                               |
|-----------------------------------------------|----------------------------------------------------------------------------------------------------------------|----------------------------------------------------------------------------------------------------------------|----------------------------------------------------------------------------------------|
| loop                                          | closed-loop                                                                                                    | closed-loop                                                                                                    | closed/interactive/offline loop                                                        |
| submission                                    | any number of tests                                                                                            | all tests                                                                                                      | single test                                                                            |
| results upload                                | any `User`-role account, typically a technical/orchestrator account (no ownership check against the submitter) | any `User`-role account, typically a technical/orchestrator account (no ownership check against the submitter) | any `User`-role account, technical or human (no ownership check against the submitter) |
| submission status upload                      | submitter, or any `Admin`-role account on the submitter's behalf                                               | submitter, or any `Admin`-role account on the submitter's behalf                                               | submitter, or any `Admin`-role account on the submitter's behalf                       |
| submission data URL, repository, submitter    | submitter and any `Admin`-role account; others get `null` | submitter and any `Admin`-role account; others get `null` | submitter and any `Admin`-role account; others get `null` |
| submission status history and messages        | submitter and any `Admin`-role account; others get the latest status of a published submission, without message | submitter and any `Admin`-role account; others get the latest status of a published submission, without message | submitter and any `Admin`-role account; others get the latest status of a published submission, without message |
| results of an unpublished submission          | submitter and any `Admin`-role account; others get none | submitter and any `Admin`-role account; others get none | submitter and any `Admin`-role account; others get none |
| user default roles                            | `User`                                                                                                         | `User`                                                                                                         | `User`                                                |
| top-level overview                            | benchmarks                                                                                                     | benchmarks                                                                                                     | campaigns                                                                              |
| benchmark overview                            | rounds -> benchmark leaderboard per round                                                                      | rounds -> benchmark leaderboard per round                                                                      | ❌                                                                                      |
| campaign overview                             | ❌                                                                                                              | ❌                                                                                                              | benchmarks (row=benchmark)                                                             |
| leaderboard (row=submission, benchmark score) | ✅                                                                                                              | ✅                                                                                                              | ❌                                                                                      |
| benchmark drilldown (row=test)                | ✅                                                                                                              | ✅                                                                                                              | ✅                                                                                      |
| test drilldown (row=scenario)                 | ✅                                                                                                              | ✅                                                                                                              | ✅                                                                                      |

### Interface 1: Benchmark definition API

See [api-docs](https://benchmarks.flatland.cloud:8000/api-docs/) generated from [openapi.json](../fab-clientlib/openapi.json).

### Interface 2: Submission and results APIs

See [api-docs](https://benchmarks.flatland.cloud:8000/api-docs/) generated from [openapi.json](../fab-clientlib/openapi.json).

### Interface 3: Orchestrator

We use Celery with the following configuration:

* Broker and backend is RabbitMQ
* Queue name:
  * If the submission's request lists exactly one test ID (`test_ids`), and that test has a `queue` override configured (`tests.queue`), that override is used (e.g. the domain name, for `CAMPAIGN`-style single-KPI submissions).
  * Otherwise, the benchmark ID (UUID) is used.
  * Does not depend on the suite `setup` (`DEFAULT`/`COMPETITION`/`CAMPAIGN`).
* The task name always equals queue name.
* Payload:

```json
{
  "submission_data_url": "ghcr.io/flatland-association/fab-flatland-submission-template:latest",
  "tests": [
    "557d9a00-7e6d-410b-9bca-a017ca7fe3aa"
  ]
}
```

# Runtime View

<div class="formalpara-title">

**Contents**

</div>

The runtime view describes concrete behavior and interactions of the
system’s building blocks in form of scenarios from the following areas:

- important use cases or features: how do building blocks execute
  them?

- interactions at critical external interfaces: how do building blocks
  cooperate with users and neighboring systems?

- operation and administration: launch, start-up, stop

- error and exception scenarios

Remark: The main criterion for the choice of possible scenarios
(sequences, workflows) is their **architectural relevance**. It is
**not** important to describe a large number of scenarios. You should
rather document a representative selection.

<div class="formalpara-title">

**Motivation**

</div>

You should understand how (instances of) building blocks of your system
perform their job and communicate at runtime. You will mainly capture
scenarios in your documentation to communicate your architecture to
stakeholders that are less willing or able to read and understand the
static models (building block view, deployment view).

<div class="formalpara-title">

**Form**

</div>

There are many notations for describing scenarios, e.g.

- numbered list of steps (in natural language)

- activity diagrams or flow charts

- sequence diagrams

- BPMN or EPCs (event process chains)

- state machines

- …

See [Runtime View](https://docs.arc42.org/section-6/) in the arc42
documentation.

## \<Runtime Scenario 1>

- *\<insert runtime diagram or textual description of the scenario>*

- *\<insert description of the notable aspects of the interactions
  between the building block instances depicted in this diagram.>*

## \<Runtime Scenario 2>

## …

## \<Runtime Scenario n>

## Runtime Scenario Closed Loop

Arrow directions signify call direction.

```mermaid
sequenceDiagram
  AlgorithmicResearcher ->> Frontend: start experiment
  Frontend ->> Backend: PUT /submissions
  Backend ->> Broker: START {test_id} {submission_id} {submission_data_url}
  Orchestrator ->> Broker: POLL START {test_id} {submission_id} {submission_data_url}
  Orchestrator ->> TestRunnerEvaluator: run {test_id} with their data using prediction module from {submission_data_url} and upload results for {submission_id},{test_id}
  TestRunnerEvaluator ->> Backend: POST /results/submission/{submission_id}/tests/{test_id}*
  TestRunnerEvaluator ->> Backend: POST /submissions/{submission_id}/status
  Orchestrator ->> Broker: END {submission_id}
  Frontend ->> Backend: GET /submission/{submission_id}
```

(*) In campaign setting, this will be one results upload at test level (corresponding to one KPI). In competition settings, the results for the whole benchmark will be uploaded (multiple calls to test API or batch call). In benchmarking setting, this can be multiple test calls.
For live update, multiple result uploads at scenario may also be possible.

## Runtime Scenario Interactive loop

Arrow directions signify call direction.

```mermaid
sequenceDiagram
  participant HumanFactorsResearcher
  HumanFactorsResearcher ->> Frontend: start experiment
  Frontend ->> Backend: PUT /submissions
  participant BackendPoller
  Backend ->> Broker: START {submission_id}
  Worker ->> Broker: POLL START {submission_id}

  loop results per test
    HumanFactorsResearcher ->> Frontend: upload results.json
    alt no submission_id yet
      Frontend ->> Backend: PUT /submissions
    end

    Frontend ->> Backend: POST /results/submission/{submission_id}/tests/{test_id}
    Frontend ->> Backend: POST /submission/{submission_id}/status
  end
```

## Runtime Scenario Offline loop

Arrow directions signify call direction.

```mermaid
sequenceDiagram
  Researcher ->> Frontend: upload results.json
  Frontend ->> Backend: PUT /submissions
  Frontend ->> Backend: POST /results/submission/{submission_id}/tests/{test_id}
  Frontend ->> Backend: POST /submission/{submission_id}/status
```

# Deployment View

<div class="formalpara-title">

**Content**

</div>

The deployment view describes:

1. technical infrastructure used to execute your system, with
   infrastructure elements like geographical locations, environments,
   computers, processors, channels and net topologies as well as other
   infrastructure elements and

2. mapping of (software) building blocks to that infrastructure
   elements.

Often systems are executed in different environments, e.g. development
environment, test environment, production environment. In such cases you
should document all relevant environments.

Especially document a deployment view if your software is executed as
distributed system with more than one computer, processor, server or
container or when you design and construct your own hardware processors
and chips.

From a software perspective it is sufficient to capture only those
elements of an infrastructure that are needed to show a deployment of
your building blocks. Hardware architects can go beyond that and
describe an infrastructure to any level of detail they need to capture.

<div class="formalpara-title">

**Motivation**

</div>

Software does not run without hardware. This underlying infrastructure
can and will influence a system and/or some cross-cutting concepts.
Therefore, there is a need to know the infrastructure.

Maybe a highest level deployment diagram is already contained in section
3.2. as technical context with your own infrastructure as ONE black box.
In this section one can zoom into this black box using additional
deployment diagrams:

- UML offers deployment diagrams to express that view. Use it,
  probably with nested diagrams, when your infrastructure is more
  complex.

- When your (hardware) stakeholders prefer other kinds of diagrams
  rather than a deployment diagram, let them use any kind that is able
  to show nodes and channels of the infrastructure.

See [Deployment View](https://docs.arc42.org/section-7/) in the arc42
documentation.

## Infrastructure Level 1

Describe (usually in a combination of diagrams, tables, and text):

- distribution of a system to multiple locations, environments,
  computers, processors, .., as well as physical connections between
  them

- important justifications or motivations for this deployment
  structure

- quality and/or performance features of this infrastructure

- mapping of software artifacts to elements of this infrastructure

For multiple environments or alternative deployments please copy and
adapt this section of arc42 for all relevant environments.

***\<Overview Diagram>***

Motivation  
*\<explanation in text form>*

Quality and/or Performance Features  
*\<explanation in text form>*

Mapping of Building Blocks to Infrastructure  
*\<description of the mapping>*

## Infrastructure Level 2

Here you can include the internal structure of (some) infrastructure
elements from level 1.

Please copy the structure from level 1 for each selected element.

### *\<Infrastructure Element 1>*

*\<diagram + explanation>*

### *\<Infrastructure Element 2>*

*\<diagram + explanation>*

…

### *\<Infrastructure Element n>*

*\<diagram + explanation>*

# Cross-cutting Concepts

<div class="formalpara-title">

**Content**

</div>

This section describes overall, principal regulations and solution ideas
that are relevant in multiple parts (= cross-cutting) of your system.
Such concepts are often related to multiple building blocks. They can
include many different topics, such as

- models, especially domain models

- architecture or design patterns

- rules for using specific technology

- principal, often technical decisions of an overarching (=
  cross-cutting) nature

- implementation rules

<div class="formalpara-title">

**Motivation**

</div>

Concepts form the basis for *conceptual integrity* (consistency,
homogeneity) of the architecture. Thus, they are an important
contribution to achieve inner qualities of your system.

Some of these concepts cannot be assigned to individual building blocks,
e.g. security or safety.

<div class="formalpara-title">

**Form**

</div>

The form can be varied:

- concept papers with any kind of structure

- cross-cutting model excerpts or scenarios using notations of the
  architecture views

- sample implementations, especially for technical concepts

- reference to typical usage of standard frameworks (e.g. using
  Hibernate for object/relational mapping)

<div class="formalpara-title">

**Structure**

</div>

A potential (but not mandatory) structure for this section could be:

- Domain concepts

- User Experience concepts (UX)

- Safety and security concepts

- Architecture and design patterns

- "Under-the-hood"

- development concepts

- operational concepts

Note: it might be difficult to assign individual concepts to one
specific topic on this list.

![Possible topics for crosscutting
concepts](./img/architecture/08-concepts-EN.drawio.png)

See [Concepts](https://docs.arc42.org/section-8/) in the arc42
documentation.

## *\<Concept 1>*

*\<explanation>*

## *\<Concept 2>*

*\<explanation>*

…

## *\<Concept n>*

*\<explanation>*

# Architecture Decisions

<div class="formalpara-title">

**Contents**

</div>

Important, expensive, large scale or risky architecture decisions
including rationales. With "decisions" we mean selecting one alternative
based on given criteria.

Please use your judgement to decide whether an architectural decision
should be documented here in this central section or whether you better
document it locally (e.g. within the white box template of one building
block).

Avoid redundancy. Refer to section 4, where you already captured the
most important decisions of your architecture.

<div class="formalpara-title">

**Motivation**

</div>

Stakeholders of your system should be able to comprehend and retrace
your decisions.

<div class="formalpara-title">

**Form**

</div>

Various options:

- ADR ([Documenting Architecture
  Decisions](https://cognitect.com/blog/2011/11/15/documenting-architecture-decisions))
  for every important decision

- List or table, ordered by importance and consequences or:

- more detailed in form of separate sections per decision

See [Architecture Decisions](https://docs.arc42.org/section-9/) in the
arc42 documentation. There you will find links and examples about ADR.

# Quality Requirements

<div class="formalpara-title">

**Content**

</div>

This section contains all quality requirements as quality tree with
scenarios. The most important ones have already been described in
section 1.2. (quality goals)

Here you can also capture quality requirements with lesser priority,
which will not create high risks when they are not fully achieved.

<div class="formalpara-title">

**Motivation**

</div>

Since quality requirements will have a lot of influence on architectural
decisions you should know for every stakeholder what is really important
to them, concrete and measurable.

See [Quality Requirements](https://docs.arc42.org/section-10/) in the
arc42 documentation.

## Quality Tree

<div class="formalpara-title">

**Content**

</div>

The quality tree (as defined in ATAM – Architecture Tradeoff Analysis
Method) with quality/evaluation scenarios as leafs.

<div class="formalpara-title">

**Motivation**

</div>

The tree structure with priorities provides an overview for a sometimes
large number of quality requirements.

<div class="formalpara-title">

**Form**

</div>

The quality tree is a high-level overview of the quality goals and
requirements:

- tree-like refinement of the term "quality". Use "quality" or
  "usefulness" as a root

- a mind map with quality categories as main branches

In any case the tree should include links to the scenarios of the
following section.

## Quality Scenarios

<div class="formalpara-title">

**Contents**

</div>

Concretization of (sometimes vague or implicit) quality requirements
using (quality) scenarios.

These scenarios describe what should happen when a stimulus arrives at
the system.

For architects, two kinds of scenarios are important:

- Usage scenarios (also called application scenarios or use case
  scenarios) describe the system’s runtime reaction to a certain
  stimulus. This also includes scenarios that describe the system’s
  efficiency or performance. Example: The system reacts to a user’s
  request within one second.

- Change scenarios describe a modification of the system or of its
  immediate environment. Example: Additional functionality is
  implemented or requirements for a quality attribute change.

<div class="formalpara-title">

**Motivation**

</div>

Scenarios make quality requirements concrete and allow to more easily
measure or decide whether they are fulfilled.

Especially when you want to assess your architecture using methods like
ATAM you need to describe your quality goals (from section 1.2) more
precisely down to a level of scenarios that can be discussed and
evaluated.

<div class="formalpara-title">

**Form**

</div>

Tabular or free form text.

# Risks and Technical Debts

<div class="formalpara-title">

**Contents**

</div>

A list of identified technical risks or technical debts, ordered by
priority

<div class="formalpara-title">

**Motivation**

</div>

“Risk management is project management for grown-ups” (Tim Lister,
Atlantic Systems Guild.)

This should be your motto for systematic detection and evaluation of
risks and technical debts in the architecture, which will be needed by
management stakeholders (e.g. project managers, product owners) as part
of the overall risk analysis and measurement planning.

<div class="formalpara-title">

**Form**

</div>

List of risks and/or technical debts, probably including suggested
measures to minimize, mitigate or avoid risks or reduce technical debts.

See [Risks and Technical Debt](https://docs.arc42.org/section-11/) in
the arc42 documentation.

# Glossary

<div class="formalpara-title">

**Contents**

</div>

The most important domain and technical terms that your stakeholders use
when discussing the system.

You can also see the glossary as source for translations if you work in
multi-language teams.

<div class="formalpara-title">

**Motivation**

</div>

You should clearly define your terms, so that all stakeholders

- have an identical understanding of these terms

- do not use synonyms and homonyms

A table with columns \<Term> and \<Definition>.

Potentially more columns in case you need translations.

See [Glossary](https://docs.arc42.org/section-12/) in the arc42
documentation.

| Term        | Definition        |
|-------------|-------------------|
| *\<Term-1>* | *\<definition-1>* |
| *\<Term-2>* | *\<definition-2>* |
