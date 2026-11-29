# Evaluation v1.1 G0 protocol amendment

Preparation only. No live calls or experiment are authorized by this amendment.

## Input and selection

Pin CRYPTOSCOPE `assets/instrument-trades.mjs` from tree
`f5f6dba4130c87c1c30bab72719cc2fbb222e6f0` (SHA-256
`531d7b4ded7f3d4204a1249112ec46b7cb2eca845a29673e5780fd0c1436bc0b`).
Verify the digest. Scan the full eligible market universe with the pinned
core, freeze candidate selection, and draw a seeded ordinary control sample
from the remaining eligible markets. Record the seed, universe and exclusions.

Freeze and externally anchor an immutable pre-call snapshot and configuration.
Include venue, instrument, event and receipt timestamps, closed-bar status,
core revision and input coverage. Keep missing values null. Exclude data first
available after the decision and retain the first eligible outcome publication.
Validate the model response independently against recorded numeric inputs and
the response schema. Before push, verify branch and path permissions, revision,
snapshot digest, external receipt, timestamps, budget and absence of secrets.

## Budget and pairing

Reserve request and token capacity before each call and charge attempts,
including failures. Reconcile returned usage where available. A signal past
its TTL expires. If quota is unavailable, record `quota_deferred` without
sending a request. Future qualification can use bounded jittered retries only
for eligible transient failures within quota and TTL. Fallback requires an
independently qualified model with available quota. The manual connectivity
workflow sends one request with no retries or fallback.

Compare blinded paired core and core-plus-LLM outputs on the same venue,
snapshot, horizon and outcome. Predefine loss, relevant effect, error rate
and power. Seven days is the G0 feasibility window. Determine subsequent
evaluation duration from measured paired variance, temporal dependence and
usable pair arrival rates.

## Inventory and activation

The inventory parser accepts an explicit `{"models":[]}` as an empty page
and follows any valid next token. An omitted models field is a schema error.
Metadata is evidence of listed capability only. Verify project-specific
model availability and remaining Free RPM, TPM and RPD independently before
generation. Reviewed workflows require manual activation on the default
branch and an accurate project attestation no older than 15 minutes.

After review and manual activation, the owner independently checks that the
configured repository secret belongs to the named project. Then the owner
records actual UTC observation time, confirms Free tier and billing status,
and enters the checked project and both attestations in the manual workflow.
For connectivity, select exactly one verified model and enter its remaining
RPM, TPM and RPD. Minimum reserves are 1 RPM, 3,072 TPM and 1 RPD.
Thinking uses low for 3.8 Flash and minimal for 3.5 Flash-Lite. The harness
limits prompt tokens to 2,048, visible plus thinking tokens to 1,024 and
total tokens to 3,072. See [Gemini thinking levels](https://ai.google.dev/gemini-api/docs/thinking).
The old 2.5 workflow is removed by this activation draft.
