# Mobile registration readiness

## Application audit

| Area | Behavior |
| --- | --- |
| Phone sender | The existing client normalizes Indian mobile numbers to E.164 `+91` with ten digits starting with 6–9. Send and resend call Supabase `signInWithOtp` with SMS. Unknown phones use Supabase's normal account creation when signup is enabled. Repeated verification of the same canonical phone resolves to the same Auth user. |
| Verification | The existing form accepts exactly six digits, supports pasting and OTP autofill, serializes submissions and shows loading. Rate-limit, transport and provider errors use localized messages. GoTrue can return `otp_expired` for both wrong and expired tokens, so the message safely covers both. A server-limited resend now restarts the countdown. HTTP 408 and 503 also surface as connectivity errors. |
| First shop | A verified user without an authorized shop goes to onboarding. Shop name, owner name and category are required. Approved optional shop contact, address and GSTIN remain. The existing `create_business` RPC writes the business, profile if needed, owner membership and settings atomically. The browser reuses its request UUID for matching input on a retry or same-tab reload. |
| Returning user | Supabase restores the Auth session. The app queries active memberships and only remembers a selected shop if it is still authorized. A sole authorized shop is selected automatically. Users with more than one can use the Home shop switcher. Local logout clears the remembered shop and signs out the current session. |
| Session boundaries | OTP challenge and code live in memory. Refresh of the verification screen intentionally returns to login. The Supabase browser client manages session persistence and refresh. Signed JWTs can remain valid until expiry after logout, so keep the access-token lifetime short enough for the approved policy. Server RLS checks current membership. |

## Storage and interrupted onboarding

The owner identity is the permanent `auth.users.id` UUID. Verified phone and account lifecycle metadata stay in Supabase Auth. `profiles.id` uses that UUID. `businesses.created_by` records who created the shop, `business_members.user_id` binds active roles to the Auth UUID, and `business_settings.business_id` identifies a shop's settings. An optional shop phone is business contact information and has no effect on authentication. Supabase manages OTP validity and verification. Application tables store no plaintext OTP.

The existing server unique key is the actor UUID plus onboarding request UUID. The local fix retains only the request UUID and a SHA-256 digest of normalized business form fields in tab-scoped storage. It clears the entry after a successful response. A remount with the same values can use the same UUID. When browser storage is blocked, retries in the mounted form still work. Closing the tab, changing the submitted fields or reopening in a different browser can lose the match. After an uncertain result, check the authorized shop list before deliberately creating a different shop. This behavior permits intentionally creating multiple businesses.

## Recovery decisions

| Situation | Current handling or decision needed |
| --- | --- |
| Lost session, access to registered number | Re-enter through normal OTP. Require fresh authentication for sensitive actions under the eventual policy. |
| Change number while signed in | No self-service number change in this release. Before implementation, approve fresh verification of the current identity plus verification of the new phone on the same Auth UUID. Notify the prior channel, invalidate other sessions when appropriate and block transferring a number already bound to another user. |
| Lost registered number | No automated recovery. Approve an independently enrolled recovery channel or a documented, audited operator review with proof of identity and shop ownership. Shop contact and business facts alone are insufficient. |
| Reassigned number or SIM swap | SMS proves current control of the phone. It cannot establish continuity of identity. Require an independent factor or approved operator recovery for high-risk accounts and sensitive actions, with notifications and session revocation. Never attach previous shop ownership to a new account on phone match alone. |
| Existing email account | No automatic merge by email or phone. Approve signed-in, independently verified phone enrollment for the existing Auth UUID and escalation where a phone is already in use. |
| Account closure | Existing request and withdrawal are self-scoped and durable. Operator identity verification, ownership handover, session revocation and record retention must be approved before execution. |

## Activation sequence after hosted release approval

1. Verify the exact hosted backup and complete an isolated restore. Obtain approval for the hosted development project and deploy the approved database/application revision using the release runbook.
2. Choose the approved provider using the [provider comparison](providers.md). Obtain a written India quote and confirm sender route, required registration, eligible OTP template, delivery reports, minimum spend and taxes before any purchase.
3. Complete applicable Indian DLT Principal Entity, sender/header and content-template approvals. Keep the approved template exact, including variables. Confirm bilingual SMS support and any Unicode segmentation charges before translating templates.
4. Implement the chosen Supabase-supported CAPTCHA token flow in the client, then enable and test it in hosted development. Supabase documents Turnstile and hCaptcha. Use a public site key in the client and the secret only in Supabase. Check missing and expired tokens, inaccessible challenge fallback and mobile accessibility.
5. In hosted development only, open **Authentication → Providers → Phone** after approval. Configure provider credentials in Supabase, or deploy a signed **Send SMS Hook** with server-only provider credentials. Preserve existing Auth settings and review allowed signup and redirect settings. Review **Authentication → Rate Limits** to set SMS/send and verification limits, OTP lifetime and resend cooldown. The local 60-second countdown is only a UX control.
6. Use low quotas, per-number cooldown, IP/device abuse controls, provider fraud protection, delivery and cost alerts, and an incident cutoff. Avoid logging OTPs, session tokens, or full phones. Verify production builds and hosted configuration contain zero fixture numbers or fixed codes. Agree controls before public signup.
7. With consent and approved budget, test actual delivery and successful verification on a small South India carrier sample, including resend, late and failed delivery, throttling, returning users and cross-shop denial. Obtain separate production approval before rolling out. Turn off the development email entry route for a public mobile-first release if approved.

No hosted Supabase, Vercel production or main changes were made during this phase. Local test codes verify fixture accounts only. The supervised preview remains separate from V0.14 production.
