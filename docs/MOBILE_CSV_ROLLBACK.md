# Native CSV import rollback containment

**Isolated rehearsal only.** This procedure needs separate hosted rehearsal and
approval for any live action. It covers the durable native confirmation
protocol. Web import remains available independently. During recovery of an
unresolved native operation, do not re-import the same file on web, from another
device, or under a new key. The web preview window cannot find every earlier
native commit, and deliberate identical transactions remain valid.

## Compatibility floor

| Combination | Recovery contract | Decision |
| --- | --- | --- |
| Phase F or newer client, R2-compatible backend, Phase F schema | Same origin and signed-in storage preserve the pending key. `reconcile` returns the recorded counts and destination month, or atomically closes the key before it can commit. | Qualify this combination with confirmation enabled and paused. |
| Phase F or newer client, original Phase F/R1 backend, Phase F schema | The receipt and closure protocol is compatible. Original Phase F confirmation retains the pipe comparison, and neither original Phase F nor R1 implements the pause. | Keep these confirmation executors out of rollback routing. Any rollback candidate must incorporate both the R1 comparison and the R2 pause while retaining reconciliation. |
| Phase F or newer client, pre-F backend or pre-F schema | Reconciliation is unavailable. The compatible client can keep the pending key through a route failure and restart while its session remains intact. | Restore the compatible endpoint and expanded schema before proceeding. |
| Pre-F binary or bundle opening Phase F-or-newer client storage | The two tested parsers either clear unrecognized CSV-only state or retain other pending writes while dropping the CSV key. A subsequent refresh can persist the loss. | Never downgrade in place to a pre-F binary or bundle. A backend switch cannot protect local storage before the client reads it. |

Use the original account, compatible installed binary, application identity,
session storage and API origin throughout recovery. Keep the primary database
with the expanded schema and the durable outcomes. Avoid sign-out, credential
revocation, reinstall, app-data clear, and origin or channel changes during a
pending operation. If any of these already happened, hold the re-import and
escalate to the owner and database operator. Receipt absence without the
original key is insufficient evidence to retry.

## Rehearsal and controlled recovery

1. The release operator inventories routed revisions and aliases for the
   installed client's API origin, existing replicas/instances, and timeout
   boundaries. The database operator records the expanded schema and durable
   outcome availability. Save the verified prior deployment identity. Use
   fictional accounts and write only to the approved fixture.
2. Route to a prequalified revision built with
   `MOBILE_CSV_CONFIRMATION_PAUSED=true`. Changing the project environment
   alone leaves previously built deployments configured with their original
   values. Fence every route that could still invoke an old confirmation
   executor. Keep authenticated reconciliation reachable on the same origin.
   A Vercel rollback target must already be compatible and configured to pause.
   Prefer a forward repair from the compatible revision when none exists.
   [Vercel environment and rollback behavior](https://vercel.com/docs/environment-variables/rotating-secrets)
3. Use a valid fictional review and a fresh key to prove new confirmation
   returns the established 503 with no ledger, classification or receipt write.
   Verify positive reconciliations for a committed key and a fresh key that
   becomes durably closed. The 503 alone could also indicate service failure.
   Check on every eligible route/revision using the authorized control plane
   and safe request metadata, with no row text, operation keys or tokens logged.
4. An already admitted request can commit. The operator must fence old
   revisions, observe their in-flight confirmations finish, and independently
   verify that none can still run before marking the pause effective. Reconcile
   racing operations by the original key. The per-key lock orders the two
   outcomes. If confirmation wins, reconciliation returns the committed result.
   If reconciliation wins, it closes the key and the delayed confirmation
   conflicts. If the hosted operator cannot establish fencing and drain,
   continue the hold. A pause setting or a synthetic 503 cannot establish drain.
5. On each affected compatible client, use Settings → CSV import → Verify
   previous import. Record the authoritative `recorded` counts and destination
   month or the `closed` result. Acknowledge it on that device. The client
   retains the pending marker until acknowledgment. Retry the original
   reconciliation on a transient error or after `Retry-After`, and resolve any
   required setup using the same account. A 404, 429, 503 or time-out is no proof
   that a batch is closed. The database cannot enumerate pre-dispatch keys held
   only by devices. Require device acknowledgment where affected, and keep the
   compatible endpoint available for offline or unknown pending clients.
6. Reopen confirmation only after owner authorization and compatible fleet
   readback. Smoke-test one recorded result, one closed-key rejection, and one
   deliberately new fictional import. Keep prior receipts across rollback.
   Any database recovery missing a possible acknowledged commit is a separate
   incident requiring investigation while confirmation stays paused. Reconcile
   against authoritative receipts and ledger. Do not select an older snapshot
   to resume confirmation if it can have discarded committed records or keys.

PostgreSQL and compatible-client test results are in the
[R2 checkpoint](MOBILE_RELEASE_READINESS_R2.md). Hosted worker fencing and drain,
live use of the switch and signed-device storage behavior remain release gates.
