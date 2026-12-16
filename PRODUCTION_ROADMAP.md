# Secret Santa SaaS Production Specification

**Document purpose:** Transform the current Secret Santa prototype into a secure, scalable, multi-organization gift-exchange platform suitable for public and commercial use.

**Target outcome:** Organizations can create recurring or one-time exchanges, invite employees or members, apply matching constraints, communicate securely, and manage participation without seeing other participants' assignments.

**Scope status:** This document describes the target state. It does not imply that the current prototype already implements the controls below.

---

## 1. Executive summary

The existing application proves the core experience:

- Create a group.
- Invite participants.
- Collect names and wishlists.
- Generate Secret Santa assignments.
- Reveal one participant's assigned recipient.

The prototype is not production-ready because it stores the entire data model in client-accessible Firestore documents, exposes secret codes and assignments, lacks real user roles, and performs sensitive matching in the browser.

The production design should preserve the simple user experience while introducing:

- Authentication and organizational membership.
- Server-controlled matching and reveal operations.
- Strict authorization and tenant isolation.
- Transactional, auditable writes.
- Duplicate and abuse protection.
- Notifications, billing, support, backups, and compliance controls.
- Responsive, accessible, tested, and observable infrastructure.

The recommended stack is:

- React, TypeScript, and Vite for the web application.
- A managed authentication provider.
- A server API implemented with Firebase Functions or a containerized backend.
- PostgreSQL for relational tenant, membership, billing, and audit data.
- Redis for rate limiting and short-lived workflows.
- Object storage for optional organization assets.
- Transactional email and a queue-backed notification system.
- Monitoring, structured logs, metrics, tracing, and error reporting.

---

## 2. Product goals

### 2.1 Primary users

| Role | Needs |
|---|---|
| Organization owner | Billing, security, organization settings, audits, and member administration |
| Organization administrator | Events, templates, invitations, notifications, matching, and reporting |
| Organizer | Create and operate exchanges within assigned organizational scope |
| Participant | Join securely, complete a profile, maintain a wishlist, and reveal an assignment |
| Support agent | Investigate approved incidents without exposing sensitive user data |

### 2.2 Customer outcomes

- An organization can launch an exchange in under five minutes.
- Members receive an auditable, personalized invitation.
- Matching can finish without an organizer manually pairing people.
- Participants can only reveal their own assignment.
- Administrators can recover from invalid or incomplete data.
- Recurring organizations can reuse templates and member lists.
- The platform can operate independently of one festival or traditional Secret Santa format.

### 2.3 Non-goals for the initial public release

- Cross-organization public discovery.
- Real-time auction or marketplace features.
- Physical gift fulfillment.
- Peer-to-peer payments.
- Fully anonymous chat.
- Public social profiles.
- Using participant address data unless explicitly configured and secured.

---

## 3. Feature requirements

### 3.1 Organization management

Organizations must support:

- Organization name and public description.
- Logo and brand colors.
- Default locale, currency, and time zone.
- Owner and administrator management.
- Domain-based or invitation-based membership.
- Department, team, or location groups.
- Custom roles and granular permissions.
- Data retention and deletion policies.
- Billing and plan information.
- Event, participant, and audit exports.
- Account recovery and support contacts.

Ownership transfer must require fresh authentication and confirmation from both parties when appropriate.

### 3.2 Membership and onboarding

The platform must support:

- Email/password or passwordless authentication.
- Optional enterprise SSO.
- Google, Microsoft, or approved identity providers.
- Email verification.
- Invitation acceptance.
- Invitation expiration and resend.
- Organization joining policies.
- Optional required participant profile fields.
- Removal and deactivation of members.
- Account deletion and data export.

Users who are invited to a private organization must not be able to discover unrelated organizations or users.

### 3.3 Exchange lifecycle

An exchange should support at least these states:

1. `draft`
2. `accepting_participants`
3. `matching_ready`
4. `matching_failed`
5. `locked`
6. `revealed`
7. `completed`
8. `cancelled`
9. `archived`

Allowed transitions must be state-machine controlled. A canceled exchange must not become directly reusable without a confirmed duplicate or clone operation.

### 3.4 Exchange setup

An organizer must be able to configure:

- Name and optional description.
- Exchange type.
- Event date and reveal date.
- Registration deadline.
- Invitation deadline.
- Time zone.
- Minimum and maximum participants.
- Gift budget and currency.
- Visibility and join policy.
- Participation eligibility.
- Exclusion rules.
- Pairing constraints.
- Assignment reveal method.
- Whether wishlists are required.
- Whether recipients may view sender identities.
- Optional anonymous questions.
- Optional gift shipping address collection.
- Communication and notification preferences.
- Privacy, terms, and consent text.

Supported exchange types should initially include:

- Classic Secret Santa.
- White Elephant.
- Custom recipient game.
- Secret Buddy.
- Secret Mentor.
- Team-based gift exchange.
- Randomized pair exchange.

### 3.5 Participant experience

Participants must be able to:

- Accept or decline an invitation.
- Verify their email.
- Add a display name and profile photo.
- Select departments or teams.
- Add a wishlist.
- Add gift preferences and exclusions.
- Indicate accessibility or dietary requirements if relevant.
- Update a shipping address before the configured cutoff.
- View match status and reveal availability.
- Reveal only their own assignment.
- Acknowledge or report a recipient after reveal.
- Opt into or out of nonessential notifications.
- Remove their own participation before a lock deadline.
- Request an organizer correction or support review.

Gift ideas must support text, optional links, priority, and price range.

### 3.6 Matching

The matching engine must support:

- Uniform random assignment.
- No self-matches.
- Configurable circular or non-circular assignments.
- Exclusion pairs.
- Reciprocal-pair prevention.
- Prior year participant-pair exclusion.
- Department/team balancing.
- Maximum number of cross-team matches.
- Coupled or household exclusion.
- Gender or custom-tag constraints if legally and organizationally appropriate.
- Minimum-distance constraints for remote or regional groups.
- Soft preferences with scoring.
- Required and forbidden pair sets.
- Partial invalid match detection.
- Preview and validation before locking.
- Deterministic preview using a server-generated seed.
- Transactional finalization.
- A complete audit event for every finalization.

Every matching operation must produce:

- A unique operation ID.
- Input participant version IDs.
- Applied rule configuration.
- Random seed or escrowed seed reference.
- A match graph.
- Validation result.
- Success or structured failure reason.
- Actor, timestamp, and environment.

### 3.7 Reveal

Reveal requirements:

- A participant must authenticate or possess a verified high-entropy invite token.
- The server must independently verify the participant.
- The reveal endpoint must only return the calling participant's recipient.
- The recipient's wishlists and permitted profile fields should be included.
- Reveal timestamps and access counts must be recorded.
- One-time reveal is optional and configurable.
- Unmatched or locked assignments must not leak via API responses.
- Screenshots are not preventable, so confidentiality depends on server and UI boundaries.

### 3.8 Communication

Notifications may include:

- Organization invitation.
- Exchange invitation.
- Registration reminders.
- Matching completion.
- Reveal opening.
- Deadline reminders.
- Cancellation or rescheduling.
- Match or participation changes.
- Administrative announcements.
- Wishlist updates.
- Optional in-app inbox messages.

Email delivery must:

- Use verified sender domains.
- Include plain-text and HTML alternatives.
- Support unsubscribe rules.
- Retry transient failures.
- Record delivery and bounce status.
- Not expose tokens in open analytics or referrer URLs.
- Avoid including assignment information in notification text.

---

## 4. Target architecture

### 4.1 Logical components

```text
Browser Web Application
          |
          v
Authenticated API Gateway
          |
  +-------+--------+----------------+
  |                |                |
Identity        Application     Invitation
Provider          Services          Service
  |                |                |
  +-------+--------+----------------+
          |
   PostgreSQL / Object Storage / Queue / Redis
```

### 4.2 Component boundaries

#### Web application

- Receives only data authorized for the current user.
- Performs client validation for UX, not security.
- Uses route guards and server-provided capability responses.
- Handles loading, retry, and permission states consistently.
- Does not store assignment or secret data in browser storage.
- Uses short-lived access tokens and secure session mechanisms.

#### API

- Authenticates every request.
- Authorizes organization, exchange, and participant operations.
- Applies schema validation.
- Controls state transitions.
- Executes transactions.
- Creates audit records.
- Applies rate limits.
- Returns stable, documented error codes.

#### Matching worker

- Consumes matching jobs from a queue.
- Loads a consistent snapshot.
- Runs the matching engine.
- Applies constraints and validation.
- Stores the result in an isolated matching table.
- Sends success or failure events.
- Is never directly readable by browsers.

#### Notification worker

- Consumes notification jobs.
- Applies user preferences and quiet hours.
- Renders templates.
- Sends email or push notifications.
- Records delivery status.
- Supports retries and dead-letter handling.

### 4.3 Deployment

- Deploy API and workers as separate services.
- Run multiple application instances behind a load balancer.
- Use managed TLS and automatic certificate renewal.
- Separate development, staging, and production environments.
- Require infrastructure-as-code.
- Keep secrets in a managed secret manager.
- Deploy database migrations through a controlled CI pipeline.
- Keep matching and notification workers horizontally scalable.
- Use queue-based retries, with bounded attempts and dead-letter queues.

---

## 5. Data model

The following data model is a relational target. Collections or tables may be adapted for the database selected at implementation.

### 5.1 Core entities

#### `organizations`

| Field | Type | Notes |
|---|---|---|
| id | UUID | Primary key |
| name | text | Required |
| slug | text | Unique |
| status | enum | active, suspended, deleted |
| locale | text | Default locale |
| timezone | text | IANA time zone |
| currency | text | ISO 4217 |
| settings | JSONB | Feature and privacy settings |
| created_at | timestamp | |
| updated_at | timestamp | |

#### `users`

| Field | Type | Notes |
|---|---|---|
| id | UUID | Primary key |
| identity_provider_id | text | Unique per provider |
| email | text | Unique/canonicalized |
| email_verified_at | timestamp | |
| display_name | text | |
| status | enum | active, disabled, deleted |
| locale | text | |
| timezone | text | |
| created_at | timestamp | |
| updated_at | timestamp | |

#### `organization_memberships`

| Field | Type | Notes |
|---|---|---|
| id | UUID | Primary key |
| organization_id | UUID | Tenant scope |
| user_id | UUID | |
| role | enum | owner, admin, organizer, participant |
| status | enum | invited, active, suspended, removed |
| invited_by | UUID | |
| joined_at | timestamp | |

#### `exchanges`

| Field | Type | Notes |
|---|---|---|
| id | UUID | Primary key |
| organization_id | UUID | Tenant scope |
| created_by | UUID | |
| name | text | |
| description | text | |
| exchange_type | enum | |
| status | enum | |
| registration_close_at | timestamp | |
| reveal_at | timestamp | |
| event_at | timestamp | |
| gift_budget_minor | bigint | |
| currency | text | |
| settings | JSONB | |
| version | bigint | Optimistic locking |
| created_at | timestamp | |
| updated_at | timestamp | |

#### `exchange_members`

| Field | Type | Notes |
|---|---|---|
| id | UUID | Primary key |
| exchange_id | UUID | |
| user_id | UUID | |
| display_name | text | Denormalized snapshot |
| status | enum | invited, accepted, declined, withdrawn, removed |
| profile | JSONB | Controlled fields |
| wishlist | JSONB | |
| constraints | JSONB | |
| joined_at | timestamp | |

#### `exchange_invitations`

| Field | Type | Notes |
|---|---|---|
| id | UUID | Primary key |
| exchange_id | UUID | |
| email | text | |
| token_hash | text | Never store raw token |
| role | enum | participant, organizer |
| expires_at | timestamp | |
| accepted_by | UUID | |
| accepted_at | timestamp | |
| revoked_at | timestamp | |

#### `matching_operations`

| Field | Type | Notes |
|---|---|---|
| id | UUID | Primary key |
| exchange_id | UUID | |
| requested_by | UUID | |
| mode | enum | preview, final |
| status | enum | queued, running, success, failed |
| input_snapshot | JSONB | IDs and constraints |
| rule_config | JSONB | |
| random_seed_reference | text | |
| result | JSONB | Internal only |
| error_code | text | |
| started_at | timestamp | |
| completed_at | timestamp | |

#### `assignments`

| Field | Type | Notes |
|---|---|---|
| id | UUID | Primary key |
| exchange_id | UUID | |
| giver_member_id | UUID | |
| recipient_member_id | UUID | |
| matching_operation_id | UUID | |
| status | enum | locked, released, voided |
| revealed_at | timestamp | |
| created_at | timestamp | |

Assignments must be separated from public participant views and restricted to the server or dedicated restricted database role.

#### `audit_events`

| Field | Type | Notes |
|---|---|---|
| id | UUID | Primary key |
| organization_id | UUID | |
| actor_user_id | UUID | Nullable for system events |
| actor_type | enum | user, service, system |
| exchange_id | UUID | Nullable |
| action | text | Stable action name |
| resource_type | text | |
| resource_id | UUID | |
| before | JSONB | Redacted |
| after | JSONB | Redacted |
| ip_hash | text | |
| user_agent_hash | text | |
| trace_id | text | |
| created_at | timestamp | |

Do not place raw secrets or access tokens in audit events.

### 5.2 Data isolation

- Every tenant table must include `organization_id` where applicable.
- API authorization must verify membership and exchange ownership.
- Database policies or row-level security must enforce tenant boundaries.
- Cross-tenant references must be blocked.
- Backups must remain tenant-aware and deletion-ready.

---

## 6. Authorization model

### 6.1 Permission table

| Permission | Owner | Admin | Organizer | Participant |
|---|---:|---:|---:|---:|
| Manage organization | Yes | Limited | No | No |
| Manage billing | Yes | No | No | No |
| Manage roles | Yes | Yes | No | No |
| Create exchange | Yes | Yes | Yes | No |
| Edit exchange | Yes | Yes | If assigned | No |
| Invite participants | Yes | Yes | If assigned | No |
| Remove participants | Yes | Yes | Before lock | Own withdrawal |
| Preview matches | Yes | Yes | If assigned | No |
| Finalize matches | Yes | Yes | If assigned | No |
| Cancel exchange | Yes | Yes | If assigned | No |
| View own assignment | No | No | Participant only | Yes |
| View all assignments | No | No | No | No |

Administrators should not automatically view assignments. An explicit event recovery workflow may grant temporary access for a named support reason, subject to audit and policy.

### 6.2 API authorization rules

For every request:

1. Validate authentication.
2. Resolve the user and organization membership.
3. Validate tenant membership.
4. Validate exchange membership.
5. Validate role or capability.
6. Validate resource version and state.
7. Execute the operation in a transaction.
8. Record the audit event.

Use least privilege and deny by default.

---

## 7. Security requirements

### 7.1 Authentication

- Use short-lived access tokens.
- Use rotating refresh sessions.
- Rotate or revoke sessions on password reset or role change.
- Enforce MFA for organization owners and administrators.
- Support session review and remote logout.
- Implement account enumeration-safe recovery flows.
- Set strict JWT issuer, audience, and expiration validation.
- Add device, IP, and suspicious-login review where appropriate.

### 7.2 Secret handling

- Never store participant passcodes or reveal codes in plaintext.
- Never use an invite code directly as a permanent password.
- Hash invite tokens and secret codes with a password-hashing algorithm.
- Use unique salts.
- Reject weak reveal codes where applicable.
- Keep assignment data inaccessible to normal public database clients.

### 7.3 Browser security

- Configure a restrictive Content Security Policy.
- Use HttpOnly, Secure, SameSite cookies or a documented secure token strategy.
- Set security headers: HSTS, frame-denial, nosniff, and referrer policy.
- Prevent open redirects.
- Escape all user-provided content.
- Prevent rich HTML from executing in wishlists.
- Enforce file and URL allowlists if external links are permitted.

### 7.4 API security

- Validate request schemas and content types.
- Apply size limits to bodies and JSON fields.
- Normalize and validate email addresses.
- Limit participant counts according to the plan.
- Rate-limit authentication, invite, reveal, and matching operations.
- Return generic error responses for sensitive resource discovery.
- Prevent mass assignment.
- Use idempotency keys for create and finalization operations.
- Log security events with trace IDs and redaction.

### 7.5 Firestore migration

If Firebase remains the database:

- Remove direct browser access to assignments and admin fields.
- Move matching and reveal operations to trusted Cloud Functions.
- Use custom claims only for coarse identity signals.
- Add independent server-side role and tenant checks.
- Define separate Firestore collections for public and restricted data.
- Publish and test strict security rules.
- Remove development wildcard rules.
- Add App Check or equivalent device abuse control.
- Audit all documents for cross-tenant access.

---

## 8. Reliability and data correctness

### 8.1 Match transaction safety

Final matching must:

- Lock the exchange state.
- Verify the participant snapshot.
- Prevent participant changes during matching.
- Run validation inside the transaction or with a serialized matching operation.
- Store assignments atomically.
- Record success or failure.
- Change status only after assignment persistence succeeds.
- Produce a single finalization operation ID.

The system must prevent duplicate or concurrent finalizations.

### 8.2 Idempotency

Every mutation that may be retried must support idempotency:

- Exchange creation.
- Invitation creation.
- Invitation acceptance.
- Participant updates.
- Matching preview.
- Matching finalization.
- Cancellation.
- Notification dispatch.

### 8.3 Failure recovery

- Persist operations before work begins.
- Retry only safe, transient operations.
- Keep failed jobs visible and diagnosable.
- Provide a cancellation mechanism for stuck jobs.
- Support controlled retry with the same snapshot.
- Prevent partial assignment publication.

### 8.4 Availability

Initial target:

| Metric | Target |
|---|---:|
| API availability | 99.9% monthly |
| Matching completion | P95 under 30 seconds for 1,000 participants |
| Reveal P95 | under 500 ms |
| Exchange page P95 | under 2 seconds |
| Notification enqueue | under 10 seconds |

Targets should be measured and revised after public load testing.

---

## 9. API design

### 9.1 REST resources

Example endpoints:

```text
POST   /v1/organizations
GET    /v1/organizations/{organizationId}
PATCH  /v1/organizations/{organizationId}

POST   /v1/organizations/{organizationId}/memberships
GET    /v1/organizations/{organizationId}/memberships

POST   /v1/organizations/{organizationId}/exchanges
GET    /v1/organizations/{organizationId}/exchanges/{exchangeId}
PATCH  /v1/organizations/{organizationId}/exchanges/{exchangeId}

POST   /v1/exchanges/{exchangeId}/invitations
POST   /v1/invitations/{token}/accept

GET    /v1/exchanges/{exchangeId}/participants
POST   /v1/exchanges/{exchangeId}/participants
PATCH  /v1/exchanges/{exchangeId}/participants/{participantId}
DELETE /v1/exchanges/{exchangeId}/participants/{participantId}

POST   /v1/exchanges/{exchangeId}/matching/previews
POST   /v1/exchanges/{exchangeId}/matching/finalize
GET    /v1/exchanges/{exchangeId}/matching/{operationId}

GET    /v1/exchanges/{exchangeId}/reveal
POST   /v1/exchanges/{exchangeId}/withdraw
```

The API should:

- Use stable UUIDs.
- Use cursor pagination.
- Use `Idempotency-Key` for writes.
- Return rate-limit headers.
- Use JSON:API or a consistent custom JSON shape.
- Version endpoints without exposing internal database fields.

### 9.2 Error format

Every error should use:

```json
{
  "error": {
    "code": "EXCHANGE_MATCHING_CONSTRAINTS_IMPOSSIBLE",
    "message": "A valid match could not be created.",
    "traceId": "trace_123",
    "details": []
  }
}
```

High-value error codes include:

- `AUTHENTICATION_REQUIRED`
- `FORBIDDEN`
- `ORGANIZATION_SUSPENDED`
- `INVITATION_EXPIRED`
- `INVITATION_ALREADY_ACCEPTED`
- `EXCHANGE_LOCKED`
- `PARTICIPANT_WITHDRAWN`
- `MATCHING_IN_PROGRESS`
- `MATCHING_CONSTRAINTS_IMPOSSIBLE`
- `RATE_LIMITED`
- `IDEMPOTENCY_KEY_CONFLICT`

---

## 10. Matching engine specification

### 10.1 Input

```text
Participants
  id
  active status
  teams/groups
  region
  household_id
  previous assignments
  preferences

Rules
  allow_self_match
  allow_mutual_match
  required pairs
  forbidden pairs
  prior pair exclusion
  cross-team limits
  exact and soft constraints
```

Household and personally identifying fields must be used only for matching and must not be exposed through generic participant APIs.

### 10.2 Core algorithm

Use constraint evaluation and backtracking or optimization rather than relying only on one shuffle:

1. Validate every participant and rule.
2. Build a valid directed or paired graph.
3. Remove prohibited edges.
4. Order nodes by constraint strictness.
5. Search for a complete assignment.
6. Score soft constraints.
7. Prefer a bounded search rather than an unbounded operation.
8. Return structured failure information when no solution exists.
9. Never expose the internal solution to users until the finalization state is ready.

For very large groups, use:

- A constraint solver or optimization library.
- A two-phase strict validation and soft optimization process.
- Configurable maximum search time.
- A server-generated random seed.
- A deterministic replay mechanism.

### 10.3 Safety properties

The engine must guarantee:

- No self-match unless explicitly allowed.
- No participant receives multiple or missing assignments.
- Every configured hard rule is satisfied.
- A mutual match is avoided if prohibited.
- Atomic replacement and finalization.
- Replayable output for the same snapshot and seed.

### 10.4 Preview versus finalization

A preview must not release assignment data to participants and must not lock the exchange.

Preview output may include:

- Participant and recipient IDs for organizers.
- Cross-team statistics.
- Constraint warnings.
- Match graph completeness.
- Estimated participant count.
- Warnings for unusual or sensitive constraints.

Finalization must create:

- `locked` exchange state.
- Final assignments.
- A matching operation audit event.
- A notification event set.

---

## 11. User interface requirements

### 11.1 Shared design system

- Use accessible semantic HTML.
- Use reusable form, table, modal, toast, card, and empty states.
- Preserve keyboard focus on route changes and modal closing.
- Support reduced-motion preferences.
- Do not rely on color alone for status.
- Maintain WCAG 2.2 AA contrast and target size.
- Support browser zoom and 200% text scaling.
- Maintain minimum mobile layout width without horizontal overflow.
- Offer clear loading and retry states.

### 11.2 Required screens

#### Public

- Landing page.
- Pricing.
- Product overview.
- Security and privacy pages.
- Organization login.
- Invitation acceptance.
- Support and status links.

#### Organization

- Organization dashboard.
- Exchange list.
- Exchange overview.
- Participant roster.
- Invitation manager.
- Matching preview.
- Matching result and audit summary.
- Notification manager.
- Billing and plan settings.
- Member and role management.
- Audit log.
- Organization settings.
- Data export and deletion.

#### Participant

- Participant dashboard.
- Invitation and consent.
- Profile and wishlist.
- Exchange details.
- Matching status.
- Reveal screen.
- Withdrawal confirmation.
- Notification settings.

### 11.3 UX rules

- The form for creating an exchange should divide setup into focused steps.
- Destructive actions must use clear confirmation.
- Locking an exchange must show a summary of affected participants.
- Matching preview must show why constraints would pass or fail.
- Invitation and reveal links must have high entropy.
- Loading must never leave stale matched data visible.
- Participant codes must not be displayed in organizer views.
- Secret input fields must use password semantics where appropriate.
- Save, publish, and lock operations must indicate progress and success.

### 11.4 Localization

Initial support:

- English interface.
- Locale-aware dates and currencies.
- Time-zone-aware deadlines.
- Translatable UI text.
- RTL layout support on the design system level.

Do not hardcode pluralization or date formats.

---

## 12. Privacy and compliance

### 12.1 Data classification

| Data | Classification | Storage |
|---|---|---|
| Password or secret | Restricted | Auth provider or hash |
| Assignment | Restricted | Restricted service |
| Shipping address | Sensitive | Explicit consent and restricted access |
| Wishlist | Personal | Participant-controlled |
| Email | Personal | Tenant and notification service |
| Audit event | Operational | Append-only or tamper-evident |
| Organization settings | Confidential | Organization scoped |

### 12.2 Privacy controls

- Display a privacy notice and required consent before collection.
- Minimize profile data.
- Separate operational analytics from personal data.
- Provide data export.
- Provide account and organization deletion.
- Define and enforce deletion deadlines.
- Do not sell personal data.
- Do not use participant data for unrelated advertising.
- Sign data-processing terms for enterprise customers.
- Support standard Data Protection Agreements.
- Support data residency where contracted.

### 12.3 Compliance roadmap

Before enterprise sales:

- SOC 2 readiness and Type I/II evidence.
- GDPR processes and lawful basis.
- CCPA/CPRA processes.
- PCI scope avoidance by using managed billing.
- Incident response and breach notification procedures.
- Vendor due diligence.
- Penetration testing.
- Employee access controls.
- Secure SDLC documentation.

---

## 13. Observability

### 13.1 Required telemetry

- Structured application logs.
- Correlation and trace IDs.
- API latency and error rate.
- Matching duration and success rate.
- Reveal success and failure rate.
- Invitation delivery and bounce status.
- Queue depth and processing age.
- Database connection and lock information.
- Authentication failure and account lockout trends.
- Abuse and rate-limit events.
- Billing and webhook failures.

### 13.2 Metrics

Track:

- `api_requests_total`
- `api_request_duration_seconds`
- `matching_operations_total`
- `matching_duration_seconds`
- `assignment_publish_total`
- `reveal_requests_total`
- `invitation_delivery_total`
- `notifications_failed_total`
- `auth_failures_total`
- `active_sessions_total`

Metrics must include environment and operation labels but must not include emails, names, tokens, or IDs that create cardinality or privacy risks.

### 13.3 Alerting

Page or alert on:

- API availability below target.
- Elevated 5xx or auth failure rates.
- Matching queue stall.
- Database saturation or replication delay.
- Notification delivery degradation.
- Secret or audit service failures.
- Repeated impossible matching operations.
- Suspicious reveal or invitation patterns.

### 13.4 Auditability

Audit the following actions:

- Organization creation and settings changes.
- Member role changes.
- Exchange creation and lock.
- Matching preview and finalization.
- Assignment reveal.
- Participant removal.
- Invitation revoke and resend.
- Exchange cancellation.
- Billing changes.
- Export and deletion requests.
- Security rule or role changes.

---

## 14. Testing strategy

### 14.1 Unit tests

- Matching engine.
- Constraint validation.
- State machine transitions.
- Authorization capability checks.
- Token hashing and validation.
- Input validation and normalization.
- Notification preference behavior.

### 14.2 Integration tests

- Authentication and membership flows.
- Invitation lifecycle.
- Exchange lifecycle.
- Participant registration.
- Matching preview and finalization.
- Reveal authorization.
- Billing webhooks.
- Notification delivery.
- Database transactions.
- Queue retries and dead-letter handling.

### 14.3 End-to-end tests

Automate the critical browser journeys:

1. Create an organization.
2. Add organizers.
3. Create an exchange.
4. Invite participants.
5. Accept invitations.
6. Update wishlists.
7. Preview matching.
8. Resolve an impossible constraint.
9. Finalize matching.
10. Reveal as each participant.
11. Cancel or reschedule an exchange.

Run at desktop, tablet, and mobile widths.

### 14.4 Security tests

- Cross-tenant access attempts.
- Direct object access.
- Missing-role access.
- Token replay.
- Expired invitation.
- Revoked invitation.
- Reused idempotency keys.
- Mass assignment attempts.
- Rate-limit bypass attempts.
- API enumeration.
- Stored and reflected input attacks.
- Audit and log redaction.

### 14.5 Load tests

Test at least:

- 100 organizations.
- 10,000 exchanges.
- 10,000 concurrent reveal requests.
- 1,000, 5,000, and 50,000 participant matching operations.
- Notification burst traffic.
- Database failover.
- Worker restart during active operations.

### 14.6 Browser checks

- Chrome, Firefox, Safari, Edge.
- iOS Safari and Android Chrome.
- WCAG automated checks.
- Keyboard-only operation.
- Screen-reader smoke tests.
- Reduced-motion mode.

---

## 15. Billing and subscription model

### 15.1 Suggested plans

| Plan | Suggested limits |
|---|---|
| Free | One active exchange, small participant limit, basic email support |
| Team | Multiple exchanges, team constraints, branding, higher limits |
| Organization | Unlimited exchanges, SSO, roles, audit log, priority support |
| Enterprise | Custom limits, DPA, data residency, SLA, private support |

Final commercial limits and pricing should be validated with customer interviews.

### 15.2 Billing rules

- Use Stripe or an equivalent managed billing provider.
- Avoid storing raw card data.
- Process subscription webhooks securely.
- Support plan upgrades and downgrades.
- Apply grace periods.
- Prevent feature bypass on failed payments.
- Preserve data according to the retention policy.
- Support invoices and tax information.
- Add cancellation and organization deletion workflows.

---

## 16. Migration and rollout

### Phase 1: Security and foundation

- Add Firebase Auth or a managed identity provider.
- Remove direct assignment access.
- Move sensitive operations to a server API.
- Add strict tenant and role checks.
- Add database migrations and typed models.
- Remove wildcard Firestore rules.
- Hash or otherwise protect reveal codes.
- Add environment configuration and CI.

### Phase 2: Core SaaS

- Add organizations and memberships.
- Add invitations and lifecycle state machine.
- Add transactional matching.
- Add participant withdrawal and organizer controls.
- Add notification delivery.
- Add audit events.
- Add accessible, responsive UI states.

### Phase 3: Enterprise readiness

- Add SSO and custom roles.
- Add advanced matching constraints.
- Add billing and usage limits.
- Add exports and deletion.
- Add monitoring and alerting.
- Add SOC 2/GDPR operational controls.
- Add status and incident procedures.

### Phase 4: Scale and differentiation

- Add recurring exchanges.
- Add templates and approval workflows.
- Add integrations and webhooks.
- Add Slack, Microsoft Teams, or organization chat integrations.
- Add regional hosting.
- Add analytics that preserve privacy.
- Add optional trust and safety workflows.

---

## 17. Engineering backlog

### P0: launch blockers

- [ ] Add authentication.
- [ ] Add organization and role models.
- [ ] Remove plaintext or public assignments.
- [ ] Add strict tenant isolation.
- [ ] Add server-side matching.
- [ ] Add server-side reveal.
- [ ] Add invitation signing and expiration.
- [ ] Add transactional state transitions.
- [ ] Add Firestore rules or migrate to an access-controlled database.
- [ ] Add privacy policy and terms.
- [ ] Add automated security testing.
- [ ] Add CI build, lint, test, and deployment.
- [ ] Add monitoring and alerting.
- [ ] Add backup and restore validation.

### P1: public beta

- [ ] Add responsive design system.
- [ ] Add accessible dialogs and forms.
- [ ] Add email notifications.
- [ ] Add participant withdrawal.
- [ ] Add match previews and constraint explanations.
- [ ] Add audit history.
- [ ] Add duplicate participant protection.
- [ ] Add billing.
- [ ] Add account deletion.
- [ ] Add support and status pages.

### P2: enterprise

- [ ] Add SSO.
- [ ] Add custom roles.
- [ ] Add domain verification.
- [ ] Add data residency options.
- [ ] Add advanced matching.
- [ ] Add legal and compliance workflows.
- [ ] Add API and integrations.
- [ ] Add annual exchange templates.

---

## 18. Acceptance criteria

The application is ready for public beta only when:

- [ ] A non-authenticated user cannot read or change protected exchange data.
- [ ] A participant cannot read assignments except their own eligible reveal.
- [ ] An organizer cannot bypass the API by modifying browser or database state.
- [ ] Cross-organization access tests pass.
- [ ] Matching uses a server transaction and cannot be duplicated.
- [ ] No assignment is released before reveal eligibility.
- [ ] Participant secrets are hashed or otherwise protected.
- [ ] Firestore or database rules deny unauthorized access.
- [ ] The critical browser journeys pass on desktop and mobile.
- [ ] The production build and lint checks pass.
- [ ] Automated tests cover the matching engine and authorization.
- [ ] Error states preserve no stale assignment or secret data.
- [ ] Audit events exist for sensitive actions.
- [ ] Rate limits protect login, reveal, invitation, and matching endpoints.
- [ ] Privacy and deletion workflows exist.
- [ ] Monitoring and alerts cover service, queue, and database failures.

The application is ready for enterprise sales only when the public beta also has:

- [ ] MFA for privileged roles.
- [ ] SSO for enterprise organizations.
- [ ] Formal audit log access.
- [ ] Security and availability documentation.
- [ ] Tested backups and disaster recovery.
- [ ] Penetration test and remediation.
- [ ] SOC 2 or equivalent readiness evidence.
- [ ] Privacy and data-processing agreements.
- [ ] Incident response and breach notification procedures.

---

## 19. Repository target structure

```text
apps/
  web/
    src/
      app/
      components/
      features/
      hooks/
      services/
      test/

services/
  api/
    src/
      auth/
      organizations/
      exchanges/
      participants/
      invitations/
      matching/
      reveal/
      notifications/
      audit/
      middleware/

packages/
  types/
  matching-engine/
  validation/
  config/

infra/
  terraform/
  migrations/
  policies/

tests/
  api/
  browser/
  security/
  load/

docs/
  architecture/
  privacy/
  runbooks/
  api/
```

Keep feature code modular and avoid coupling UI components directly to database SDKs.

---

## 20. Operational runbooks

Before launch, document:

- Production deployment.
- Database migration and rollback.
- Matching service failure.
- Matching queue backlog.
- Notification provider outage.
- Authentication provider outage.
- Data export request.
- Account deletion request.
- Assignment data incident.
- Cross-tenant suspicion or report.
- Firestore or database rule change.
- Emergency role revocation.
- Billing webhook failure.
- Backup restore.
- Disaster recovery.
- Status page procedure.

Every incident runbook should identify:

- Detection.
- Severity.
- Immediate containment.
- Evidence preservation.
- Customer communication.
- Recovery.
- Root-cause review.
- Preventive follow-up.

---

## 21. Recommended validation sequence

1. Replace direct Firebase writes with authenticated API operations.
2. Add organization and exchange database migrations.
3. Implement authorization middleware and tenant policies.
4. Implement the matching engine and server finalization.
5. Implement reveal and audit APIs.
6. Update React routes and components for the new API.
7. Write unit, integration, security, and browser tests.
8. Run a limited internal pilot.
9. Complete a threat model and penetration test.
10. Run load tests.
11. Launch a closed beta.
12. Add billing and enterprise capabilities.
13. Launch publicly with measured feature limits.

---

## 22. Final definition of done

The project is complete as a commercial-grade Secret Santa platform only when security, tenant isolation, matching correctness, reveal privacy, accessibility, auditability, recoverability, and customer support are all treated as product features rather than technical follow-up work.
