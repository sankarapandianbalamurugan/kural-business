# Production readiness

**V0.19 is a local QA milestone. V0.14 remains the production deployment.**

Before any hosted change, obtain approval for the exact Supabase project and candidate commit. Create a verified backup, restore that exact artifact to a separate disposable environment and confirm Auth, roles, grants, RLS, migration history, and representative records. Confirm Storage coverage and designated recovery operators.

Prepare a consolidated migration rehearsal and verify rollback, atomic history management and compatibility with hosted PostgreSQL. Perform the hosted rehearsal only after approval. Verify read/write isolation with separate accounts and complete hosted acceptance on a preview URL before any production promotion.

Accounts and billing depend on owner decisions for legal copy, supported contacts, closure and retention, two ambiguous billing settings and statutory GST requirements. Paid SMS and live AI remain deferred. Leave provider keys server-side and production mock auth disabled. Before enabling voice, verify consent and retention, provider credentials and the real multilingual evaluation set.

Test Android and iOS installation/offline paths, native share targets, and thermal/A4 printer output on real equipment. Keep V0.14 available for rollback and guard financial writes during recovery. An application rollback does not safely erase later database transactions. Prefer an approved forward fix or independently validated restore.

V0.20 may refine the local UI once product owners review the handoff. That milestone grants no hosted or production deployment approval.
