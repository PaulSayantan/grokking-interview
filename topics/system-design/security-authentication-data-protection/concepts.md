# Security, Authentication and Data Protection

The previous topic left one user's ID in millions of append-only log lines, about 388 TB across 30 days and three copies. One erasure request cannot be met by rewriting them. [PII, GDPR, tokenization and data residency](#pii-gdpr-tokenization-and-data-residency) settles it.

The 200M-DAU timeline serves about 80,000 reads per second at peak, and each one arrives with a cookie or token that claims to be some user. The server must check that claim and decide whether that user may see what they asked for, inside the latency budget. Behind the API sit a password table, card numbers and personal data that attackers want and that regulators make you protect, keep in-region and delete on request. Each control costs latency, money or operating work, and buys a smaller blast radius, meaning less is exposed when something is stolen. The right set depends on the threat model: the attacker you defend against and what they can already reach. How do you prove who each request belongs to, decide what it may touch, and keep stolen data useless, while naming the price of each control?

> [!TIP]
> **Reading map.** About 51 minutes. The first five sections build login, tokens and OAuth in order, so read them together. [Encryption in transit](#encryption-in-transit) and [Rate limiting, WAF and DDoS defense](#rate-limiting-waf-and-ddos-defense) mostly recall what the networking and rate-limiting topics built, so skip them if you read those. If you already run OAuth with PKCE in production, start at [Encryption at rest and envelope encryption](#encryption-at-rest-and-envelope-encryption).

---

## Authentication versus authorization

*Used to separate the 401 identity check from the 403 per-action permission check, and to choose whether each control fails open or closed.*

Every request passes two separate checks that fail with different status codes: first who the caller is, then what that caller may do.

Take a request `DELETE /orders/124` that arrives carrying a token for user_42. Before anything else, the server must establish that the token was issued to user_42 and has not expired. That check is **authentication** (authN): proving who the caller is. Its output is a principal, also called the subject. A principal is the identity the rest of the request runs as, such as a user ID, a tenant and a set of scopes.

Order 124 belongs to another customer, so knowing that the caller is user_42 is not enough. **Authorization** (authZ) decides what an already-identified principal may do. It takes the principal, its roles or attributes, the resource and the action, and returns allow or deny. The two run as separate stages. You authenticate once, then authorize on every action.

```mermaid
flowchart TD
    Request["Request"] --> AuthN["AuthN: who is this?"]
    AuthN --> Identity["identity (userId, tenant, scopes)"]
    AuthN -->|fail| E401["401 Unauthorized"]
    AuthN --> AuthZ["AuthZ: may they do X?"]
    AuthZ --> Allow["allow / deny"]
    AuthZ -->|fail| E403["403 Forbidden"]
    AuthZ --> Logic["Business logic"]
```

A failed authentication returns `401 Unauthorized`, which despite its name means unauthenticated: the identity is missing or invalid. That name is a long-standing naming bug in HTTP. A failed authorization returns `403 Forbidden`, which means the server knows who you are and you are not permitted.

An API gateway commonly runs authentication. It validates the token or session, attaches the identity to the request, and forwards it to services that authorize close to the data. AWS IAM separates the stages the same way: it authenticates a caller by checking the request's SigV4 signature, then evaluates policies to authorize it. Google's BeyondCorp keeps the two apart as well.

The usual split is to centralize authentication and distribute authorization. Authentication gains from one hardened path, because every extra place that validates tokens is another place to get validation wrong. Authorization has to live next to the data whenever the rule depends on facts only the owning service stores, such as who owns order 124 and which fine-grained rules apply. A central policy service such as Google Zanzibar, Amazon Verified Permissions (AVP) or Open Policy Agent (OPA) gives one consistent, auditable answer. The price is a network hop on every authorization check. The service also becomes an availability dependency on every request's hot path.

That dependency forces a choice when the authorization service is down. The rate-limiting topic met the same choice for its counter store as [fail open](/study/system-design/rate-limiting-and-consistent-hashing#distributed-rate-limiting) versus fail closed. Here, failing open keeps the service available and lets unauthorized requests through. Failing closed is safe and turns the authorization outage into your outage. Security-critical systems fail closed, and you should measure what that costs in availability.

Once a request is authenticated, the server needs a way to recognize the same user on the next request without asking for the password again.

---

## Sessions versus tokens

*Used to choose between server-stored sessions and self-contained tokens by weighing revocation, scaling and browser-storage risk.*

After login the server must recognize the same user on every later request, either by keeping that user's state itself or by handing the client a signed copy of it.

A timeline user logs in once and then loads the timeline 20 times a day. Asking for the password on every load is not an option, so login has to leave something behind that later requests present. The first family is the **server-side session**: the server stores the user's state, in Redis or a database, and the client holds only an opaque random ID, usually in a cookie.

The second family hands the state itself to the client. A **self-contained token** is a token that carries the user's identity and expiry, signed by the server, so any server holding the right key can check it without a lookup. The common format is the JWT (JSON Web Token).

```mermaid
sequenceDiagram
    participant Client
    participant Server
    participant Store as Session store (Redis/DB)
    Note over Client,Store: Session (stateful)
    Client->>Server: login
    Server->>Store: create session row
    Server->>Client: Set-Cookie sid=opaque
    Client->>Server: each request sends sid
    Server->>Store: look up sid
    Store->>Server: user
    Note over Client,Server: Token (stateless JWT)
    Client->>Server: login
    Server->>Client: token signed with key, carrying sub, exp, scopes
    Client->>Server: each request sends token
    Server->>Server: verify signature + exp locally, no lookup
```

A JWT is three base64url strings joined by dots: `base64(header).base64(payload).signature`. The signature is either an HMAC, a hash computed over the token with a shared secret, or an RSA or ECDSA signature made with a private key. Anyone holding the right key can use it to check that nobody altered the token, without a database lookup. A session cookie, by contrast, is only a random handle to state that never leaves the server.

> [!WARNING]
> A signed JWT is easy to mistake for an encrypted one. The payload is signed, not encrypted: anyone holding the token can base64url-decode the claims and read them, and the signature only proves nobody changed them. If the claims must stay hidden, use JWE (JSON Web Encryption).

| Dimension | Server session (opaque) | JWT / self-contained token |
|---|---|---|
| Validation | DB/cache lookup each request | Local signature check (fast, no I/O) |
| Revocation | Instant (delete the row) | Hard — valid until `exp` unless you add a denylist |
| Horizontal scale | Needs shared session store | Stateless; no shared store on hot path |
| Payload visibility | Server-only | Readable by client (unless JWE) |
| Size on wire | ~tens of bytes | 500 B–1 KB+, sent every request |
| Blast radius of key/store leak | Session store dump | Signing-key leak = forge any identity |

Run the timeline through the first row. At 80,000 peak reads per second, sessions mean 80,000 session-store lookups per second. JWTs mean 80,000 local signature checks and no shared store on the hot path.

Pick sessions when revocation must be instant and control central: banking, admin consoles, anything where "log everyone out now" has to take effect in real time. You pay for a store lookup on every request, about 0.2–1 ms with Redis, and a shared store to run. Pick JWTs when you need stateless horizontal scaling or authentication across services, as in microservices where each service verifies a token itself instead of calling an auth database. You pay with weak revocation, because a stolen token stays valid until it expires.

Most designs take both. A short-lived access JWT, 5–15 min, sits beside a long-lived refresh token that is stateful: stored on the server and revocable. Requests on the hot path, the code every request runs, verify the JWT locally, and revocation happens on the cold path, at the rare refresh call. This split is the modern default, and [the refresh-token section](#refresh-tokens-rotation-and-revocation) runs it.

### Where it breaks: where the browser keeps the token

In a browser the token must live somewhere, and each place leaves a different hole. A cross-site scripting (XSS) bug lets an attacker run their own script inside your page. That script can read anything in `localStorage`, so avoid putting JWTs there if you can. A cookie marked `HttpOnly` cannot be read by JavaScript at all, and `Secure` limits it to HTTPS. The browser attaches that cookie to every request to your site, though, including requests a hostile page triggers. So a cookie needs CSRF (cross-site request forgery) defense: a double-submit token (a random value the page echoes in a header, which the server compares with the cookie's copy), or `SameSite=strict` or `lax`, which limit when the browser attaches the cookie to cross-site requests.

Single-page apps commonly split the two tokens. The short-lived access token stays in memory, in a JavaScript variable and never in `localStorage`. The refresh token sits in an `HttpOnly` `Secure` `SameSite` cookie. JavaScript reads the access token to attach it to API calls but cannot see the long-lived refresh token. XSS can still steal the in-memory access token while the page is open. That token dies on refresh or tab close, and the attacker cannot mint new ones, because their script cannot reach the refresh cookie.

The pure-cookie design puts the access token in an `HttpOnly` cookie too. JavaScript never touches any token, so XSS cannot steal one, but the browser now attaches the cookie to every request automatically, so you need CSRF defense. Each design keeps one residual risk. In-memory storage trades a small XSS theft window for no CSRF surface. Pure cookies trade CSRF exposure for no readable token.

A JWT is only as trustworthy as the checks its verifier runs, and the next section names the checks that verifiers skip.

---

## JWT structure, signing and pitfalls

*Used to name the claims and algorithm checks a verifier must run, rotate signing keys, and keep embedded claims from going stale.*

A JWT is trustworthy only because of its signature and the checks around it, and most JWT vulnerabilities are misuse of those checks rather than broken cryptography.

Here is an access token, three base64url chunks joined by dots:
`eyJhbGciOiJSUzI1NiIsImtpZCI6ImtleS0xIn0.eyJzdWIiOiJ1c2VyXzQyIiwiaXNzIjoiaHR0cHM6Ly9hdXRoLmV4YW1wbGUuY29tIiwiYXVkIjoiYXBpLmV4YW1wbGUuY29tIiwiZXhwIjoxNzM1Njg5NjAwLCJpYXQiOjE3MzU2ODg3MDB9.<signature-bytes>`

Anyone can base64url-decode the first two segments, because they are not encrypted:

```
header  = {"alg":"RS256","kid":"key-1"}
payload = {"sub":"user_42","iss":"https://auth.example.com",
           "aud":"api.example.com","exp":1735689600,"iat":1735688700}
```

So `exp − iat = 1735689600 − 1735688700 = 900 seconds = a 15-minute access token`. The header declares `alg`, the signing algorithm, and `kid`, the ID of the key that signed it. The payload carries registered claims, which answer three questions about the token:

- Who issued it, about whom, and for whom: `iss` (issuer), `sub` (subject) and `aud` (audience).
- When it is valid: `exp` (expiry), `iat` (issued at) and `nbf` (not before).
- Which token it is: `jti`, a unique ID that is useful for denylisting.

Symmetric signing (HS256) uses one shared secret both to sign and to verify. Asymmetric signing (RS256, ES256, EdDSA) signs with a private key and verifies with a public key. The issuer publishes its public keys at a **JWKS** endpoint, a JSON Web Key Set listing each key under its `kid`. Here the verifier fetches the RSA public key with `kid:"key-1"` from that endpoint and checks the signature over `base64url(header) + "." + base64url(payload)`. Because the JWKS can list several keys at once, the issuer can rotate signing keys without downtime. It publishes the new key before signing with it, and keeps the old key listed until the tokens it signed expire. During that overlap, each token's `kid` tells verifiers which key to use.

A verifier that trusts a token too readily usually skipped one of four checks:

- It accepted `alg: none`. Some libraries accepted an unsigned token whose header said `alg: none`. Always pin the allowed algorithms.
- It let the header choose the algorithm, the RS256 → HS256 confusion traced below.
- It did not validate `aud` and `iss`. A token minted for service A is then replayed at service B, which accepts it. Always check the audience and the issuer.
- It tolerated claim bloat. Embedding roles and permissions grows the token, which travels on every request, inflating bandwidth and risking header-size limits.

### Where it breaks: the token chooses its own algorithm

The server signs with RS256: its private key signs, and its public key `P` verifies. `P` is published openly at the JWKS endpoint, so anyone can download it.

1. Attacker takes the header and flips one field: `{"alg":"RS256",...}` → `{"alg":"HS256",...}`.
2. Attacker edits the payload freely, e.g. `"sub":"user_42"` → `"sub":"admin"`.
3. Attacker computes `HMAC-SHA256(message, key = the raw PEM bytes of P)`. Because `P` is public, the attacker *has* this "secret", and the result is a valid HS256 signature.
4. A naive verifier reads `alg` from the header, sees `HS256`, and calls `verifyHMAC(token, P)`, using the same public key `P` as the HMAC secret. The HMAC matches, so the forged `admin` token is accepted.

The attack is **algorithm confusion**: the verifier let the attacker-controlled header pick the algorithm, then reused the public key as an HMAC secret. The fix is to pin the expected algorithm, `RS256` only, on the server. Never let `alg` select the verification path, and never feed a public key to an HMAC verifier.

With HS256, every verifier holds the shared secret, and the secret that verifies also signs. One leaked verifier can therefore mint tokens for any user. Asymmetric keys let many services verify with a public key while only the issuer can sign. That shrinks the blast radius at a higher CPU cost per verification, still under a millisecond. Use asymmetric keys for multi-service or third-party verification, and keep HS256 for a single trusted verifier. ES256 and EdDSA give smaller signatures than RS256.

Claims carried in the token avoid a lookup but go stale and leak information. A role you revoke stays valid in every token until it expires, and anyone holding the token can read the claims. Thin tokens plus a permission lookup stay fresh and bring the I/O back. Carry claims in the token only when a role that stays stale for one token lifetime is acceptable.

A short access-token lifetime bounds a stolen token, which leaves the problem of issuing new ones without logging the user in again.

---

## Refresh tokens, rotation and revocation

*Used to bound a stolen long-lived token through short access lifetimes, rotation, reuse detection and targeted revocation.*

Short access tokens bound the damage of a leak only if the long-lived refresh token behind them can be revoked and its theft detected.

A user's access token lives 15 minutes and their refresh token 30 days. When the access token expires, the client posts the refresh token to `/refresh` and receives a new access token without entering the password. A stolen refresh token is therefore a 30-day master key, and it gets two defenses.

```mermaid
flowchart TD
    Login["login → {access(15m), refresh(30d)}"] --> Expire["access expires → POST /refresh with refresh token"]
    Expire --> Check{"refresh token already used?"}
    Check -->|no| Rotate["issue NEW access + NEW refresh, invalidate old refresh (rotation)"]
    Check -->|yes| Revoke["token theft: revoke the entire token family, force re-login (reuse detection)"]
```

**Rotation** makes each refresh token single-use. Every refresh mints a new refresh token and invalidates the one presented. Rotation needs server-side state, a store of valid and used refresh tokens or of whole token families, each family being the chain of refresh tokens descended from one login. So refresh is stateful even when access is stateless.

Rotation is what makes theft visible. Suppose an attacker copies refresh token R1 and the real client redeems it first, receiving R2. When the attacker later presents R1, the server sees a token that was already used. That signal is **reuse detection**. The server cannot tell which party is the thief, so it revokes the entire token family and forces a re-login.

Access tokens verify locally, so revoking one before it expires needs one of three strategies:

1. Keep them short, so revocation means waiting out at most one lifetime.
2. Keep a denylist of `jti` values checked on the hot path. That brings a lookup back, usually against a small, fast cache.
3. Embed a per-user `token_version` in each token and bump it to invalidate all of that user's tokens at once. Verifiers compare the embedded version with the current one, which also needs a lookup, but of one cached value per user rather than one entry per token.

Access-token lifetime is a dial between security and load. At 5 minutes a stolen token is nearly useless, but each active client refreshes 12 times an hour and the auth service carries that traffic. At several hours refresh traffic drops, but a stolen token is dangerous and in practice unrevocable. 15 minutes is a common middle; tune it to your threat model.

A denylist gives near-instant revocation but adds a lookup on every request and a store to run, so you have partly re-created sessions. Pure short expiry keeps the hot path clean and leaves a revocation window as long as the token lifetime.

Rotation with reuse detection is the current best practice. RFC 9700, the OAuth 2.0 Security Best Current Practice, sets a rule for public clients, which are apps that cannot keep a secret, such as SPAs and mobile apps. Their refresh tokens must be either sender-constrained or rotated. Sender-constrained means tied to a key the client holds, so a stolen token is useless without that key. Auth0 and Okta both offer rotation with reuse detection. It turns a stolen refresh token into a detectable, self-limiting event. The cost is token-family state on the server. It can also log out a legitimate user who raced two refreshes with the same token. A small grace window that briefly accepts the previous token mitigates that race.

Tokens so far came from your own login, and the next section lets a third-party app act for a user without ever seeing the password.

---

## OAuth 2.0 and OpenID Connect flows

*Used to let a third-party app act for a user without the password, and to pick the flow for users, devices and services.*

OAuth 2.0 lets an app act on a user's behalf without seeing their password, and OpenID Connect adds the part that tells the app who the user is.

A scheduling app wants to read your Google Calendar. Giving it your Google password would hand it your whole account, with no way to limit or withdraw that access short of changing the password. OAuth 2.0 is a **delegated authorization** framework: it lets an app act on a user's behalf against a resource without the app seeing the password. Google issues the app a token scoped to reading your calendar.

OAuth alone grants access and tells the app nothing about who you are. OpenID Connect (OIDC) is a thin authentication layer on top of OAuth 2.0. It adds an ID token, a JWT describing the user, and "Sign in with Google" runs on it. A common confusion follows from this: OAuth alone is authorization (access), and OIDC adds authentication (identity).

The main flow below involves four parties:

- Resource owner: the user.
- Client: the app.
- Authorization server: issues tokens.
- Resource server: the API.

The authorization server issues up to three tokens: an access token to call the API, a refresh token, and in OIDC an ID token that says who the user is.

In the main flow the app redirects the browser to the authorization server, the user authenticates and consents, and the server redirects back with a one-time `code`. That redirect travels through the browser, the front channel, where browser history, referrers and malicious redirect handlers can see it. The app then exchanges the code for tokens on a direct call, the back channel. Anyone who intercepts the code could redeem it first, and a mobile app or SPA has no client secret to prove it is the real client. **PKCE** (Proof Key for Code Exchange) closes that gap. The client invents a random `code_verifier` and sends only its SHA-256 hash on the front channel, as the `code_challenge`. Later it proves possession by sending the verifier itself on the back channel. The Authorization Code flow with PKCE is the modern default for web, mobile and SPA clients.

```mermaid
sequenceDiagram
    participant App
    participant User
    participant AuthServer
    App->>AuthServer: /authorize?response_type=code&code_challenge=SHA256(verifier)
    User->>AuthServer: User authenticates + consents
    AuthServer->>App: redirect back with one-time ?code=...
    App->>AuthServer: /token code + code_verifier (server-to-server, back channel)
    AuthServer->>App: verifies SHA256(verifier)==challenge, returns access/refresh/id tokens
```

PKCE was created for mobile apps that cannot keep a client secret. RFC 9700 now requires it for public clients, such as SPAs and mobile apps, and recommends it for confidential clients that do hold a secret. A secret does not stop an attacker from feeding a stolen code to the real client, because that client authenticates correctly either way. The verifier does stop it, since it ties the code to the request that started the flow.

### Where it breaks: an intercepted authorization code

1. Client generates a random 43-char `code_verifier`, e.g. `dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk`.
2. Client derives `code_challenge = base64url(SHA256(verifier))`, a one-way hash, e.g. `E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM`. It sends only the *challenge* on the front channel: `/authorize?...&code_challenge=E9Mel...&code_challenge_method=S256`.
3. Auth server stores the challenge with the one-time code it issues, `?code=abc123`, and redirects back to the client.
4. Attacker intercepts `code=abc123` through a malicious redirect handler, browser history or a referer leak, and races to redeem it: `POST /token code=abc123 & code_verifier=???`.
5. The attacker saw only the *challenge* (`E9Mel...`), never the verifier. To forge a valid `code_verifier` they would have to invert SHA-256, finding an input that hashes to `E9Mel...`, which is computationally infeasible. Their `/token` call fails verification, and the stolen `code` is worthless.
6. The legitimate client sends the real `verifier`. The server recomputes `SHA256(verifier)`, compares it with the stored challenge, finds a match, and issues tokens.

The secret, the verifier, never travels on the interceptable channel. Only its hash does, and a hash cannot be reversed into the secret.

Two other flows serve callers that cannot do a browser redirect. A nightly billing job calls an internal API with no user involved. The Client Credentials flow covers it: the service authenticates as itself with a `client_id` and secret, for machine-to-machine and backend jobs. A smart TV has no keyboard worth typing a password on. The Device Authorization flow shows a short code on the TV, and the user enters it on their phone to finish the login.

Two older flows are deprecated, each for a reason. The Implicit flow returned tokens directly in the URL fragment, where browser history and referrers leak them, and it had no way to authenticate the client. The Implicit flow is deprecated in favor of the authorization code flow with PKCE, and RFC 9700 says clients SHOULD NOT use it. The Resource Owner Password Credentials (ROPC) flow has the app collect the user's password directly, which defeats the point of delegation. RFC 9700 says it MUST NOT be used.

PKCE adds one request, the token exchange, and makes the client hold a verifier briefly. In return no token ever appears in a URL, so Auth Code with PKCE is worth its extra request in every case today.

A JWT access token lets the resource server validate locally, with no call to the authorization server, but it is hard to revoke. An opaque token plus an `/introspect` call, which asks the authorization server whether the token is still valid, gives instant revocation and central control, at the cost of a network hop per request. Caching introspection results for a short TTL removes most of those hops and reopens a small revocation window. Google uses opaque access tokens; many internal microservice meshes use JWTs for speed. Choose opaque tokens when revocation must be real-time and audit central, and JWTs when verification must be local and fast.

OIDC beats rolling your own single sign-on (SSO). It standardizes discovery (a `.well-known` URL where the IdP publishes its endpoints and keys), JWKS key rotation and claims, so any compliant library works with any compliant identity provider (IdP), a large interoperability win. The cost is conceptual complexity and a hard dependency on the IdP's availability.

Tokens carry who the caller is, and the next section decides, per object, what that caller may do.

---

## RBAC versus ABAC and modern authorization

*Used to pick what an allow-or-deny decision reads (roles, attributes or relationships) and where policy is evaluated.*

Authorization models differ in what a decision reads (the user's roles, any attribute of the request, or a graph of relationships), and that choice sets what you can audit and how fast you can check.

A document editor needs three rules. Admins can delete any document. Managers can read documents from their own department during business hours. Anyone who can edit a folder can edit the documents inside it. **RBAC** (role-based access control) grants permissions to roles, such as "admin" or "editor", and assigns users to roles. It covers the first rule.

**ABAC** (attribute-based access control) decides from attributes of the subject, the resource, the action and the environment. The second rule needs it: "allow if user.dept == doc.dept AND time is business hours AND request.ip is corporate".

**ReBAC** (relationship-based access control), the Google Zanzibar style, decides from a graph of relationships. The third rule needs it: "user is an editor of folder X, and doc is in folder X".

| Model | Decision basis | Granularity | Scales with | Example |
|---|---|---|---|---|
| RBAC | user's roles | coarse (per role) | # roles | "admins can delete" |
| ABAC | arbitrary attributes + policy | fine, contextual | policy complexity | "same-region managers only, 9–5" |
| ReBAC | relationship graph | fine, per-object | # relationships | "editors of parent folder" |

AWS IAM works mostly as ABAC: its policy conditions test tags, source IP and whether the caller used MFA. Google Drive and GitHub permissions are ReBAC, built on Zanzibar and on GitHub's own graph respectively. Most enterprise apps start with RBAC and add ABAC conditions as needs grow. Policy engines include OPA with its Rego language, AWS Cedar (which Verified Permissions uses), and SpiceDB and OpenFGA, which follow the Zanzibar design.

RBAC is simple, auditable and cache-friendly, and it fails by **role explosion**: add tenants, regions and exceptions, and you end up with thousands of near-duplicate roles. RBAC fits while permissions stay stable and coarse.

ABAC can express any contextual rule, which makes it hard to audit. The question "who can access this document?" has no static answer, because it depends on attributes known only at request time. Policy evaluation also adds latency and a policy engine to run. Pick ABAC when access depends on context, such as location, time or data classification.

ReBAC fits sharing and hierarchies, and it needs a consistent, low-latency graph store. Zanzibar holds trillions of access control lists (ACLs), serves millions of authorization checks per second, and has kept 95th-percentile latency under 10 ms, according to its 2019 paper. Zanzibar is a serious distributed system. Without care, a check can read stale ACLs, and a user removed from a document still sees content added after the removal. This is the "new enemy" problem. Zanzibar's consistency tokens, called zookies, prevent it by making a check read ACLs at least as new as the change it must respect. Pick ReBAC for social and collaboration products with nested sharing.

Where you evaluate policy is a second choice. A central policy service gives consistency and one audit trail, at the price of a hop and a dependency on the hot path. An embedded library, such as OPA running as a sidecar, gives low latency and stays available when the policy service is not. You then have to distribute policy and data to every copy. A sidecar holds copies of the policy and data, and any decisions it caches, so a change reaches it only when its copy refreshes. A user removed from a folder can keep access for as long as the stale copy or cache entry lives.

So far every caller was a user, and the next section gives machines an identity of their own.

---

## API keys and mutual TLS

*Used to give a machine an identity when no user is present, choosing between a bearer key and a certificate-bound identity.*

A machine proves its identity with a secret it sends on every request or a private key it never sends, and the key is harder to steal and harder to run.

A partner's backend calls `GET /orders` every night with no human present to log in. The simplest machine identity is an **API key**: a long random string sent in a header (`Authorization: Bearer sk_live_...`). The server looks the key up, maps it to an account, and checks its scopes and rate limits. Store keys hashed, as you would passwords, and give them a recognizable prefix so that scanners can find leaked keys and you can rotate them.

Mutual TLS (mTLS), which the [networking topic](/study/system-design/networking-and-protocols#tls-handshake-and-mtls) set up, has the client present an X.509 certificate as well. The server validates that client certificate against a trusted CA, so each side proves its identity during the handshake. The identity is bound to the certificate, and its private key never leaves the client. Service meshes such as Istio and Linkerd issue short-lived workload certificates and rotate them automatically, which makes mTLS workable at scale. SPIFFE, with its reference implementation SPIRE, is a standard format for such workload identities. AWS App Mesh, by contrast, needed you to supply the certificates yourself, and it reached end of support on September 30, 2026.

API keys are trivial to adopt and hard to manage at scale. They have no built-in expiry, they leak easily into Git commits and logs, and they identify a caller only coarsely. They fit low-risk read APIs, developer onboarding and simple partner integrations. Hashing, scoping, rotation, prefixes that GitHub secret scanning can detect, and rate limits reduce the risk.

mTLS gives strong, mutual identity with no shared bearer secret to steal in transit, and it is heavy to operate. It needs a public key infrastructure (PKI): the certificate authority and tooling that issue, rotate and revoke certificates. Revocation runs through a certificate revocation list (CRL) or the Online Certificate Status Protocol (OCSP), and every client certificate needs management. Certificate management is painful for public and browser clients and natural inside a mesh. Pick mTLS for zero-trust service-to-service traffic and high-value B2B, and pick API keys or OAuth client credentials for public developer APIs.

mTLS and OAuth client credentials both authenticate machine to machine. mTLS binds identity to the transport and resists bearer-token theft, because there is no token to replay. Client credentials issue a bearer token (anyone who holds it can use it), which is simpler to use across the internet and can be stolen. Combining them gives the strongest posture: mTLS-bound tokens (RFC 8705) are tied to the client's certificate, so a stolen token fails without the matching private key.

Both mechanisms rely on TLS to protect the bytes on the wire, and the next section places that encryption.

---

## Encryption in transit

TLS protects data on the network from eavesdropping and tampering, and the design choice it leaves you is where the encryption ends.

The networking topic priced the Netherlands reader's first timeline request at 3 round trips, about 450 ms, and the TLS 1.3 handshake was one of them. [That topic](/study/system-design/networking-and-protocols#tls-handshake-and-mtls) built the handshake. An authenticated ECDHE key exchange derives a shared symmetric key, and an AEAD cipher (AES-GCM or ChaCha20-Poly1305) encrypts the traffic. A certificate signed by a trusted CA proves the server's identity. TLS 1.3 cut the handshake to 1-RTT, with 0-RTT resumption for repeat visits, and dropped legacy ciphers. It also gives forward secrecy by default: its ephemeral keys mean a later private-key compromise cannot decrypt traffic captured earlier.

HTTPS everywhere is the baseline, with certificates automated by Let's Encrypt, and internal traffic increasingly uses mTLS. TLS commonly terminates at the load balancer or CDN edge. From there traffic is either re-encrypted to the origin, for defense in depth, or sent as plaintext inside a trusted VPC, which is cheaper and violates zero trust.

Terminating TLS at the load balancer is cheaper, because it offloads the crypto and lets the balancer do L7 routing and WAF inspection. It leaves a plaintext hop inside your network. End-to-end TLS, or mTLS to the origin, closes that gap at a cost in CPU and operations. Zero trust says to encrypt internal hops too. 0-RTT resumption cuts latency but can be replayed, so it is safe only for [idempotent](/study/system-design/networking-and-protocols#idempotency-and-safe-methods) requests. Forward secrecy costs a little CPU, one ephemeral key exchange per session, and is now standard, so that trade is settled in its favor.

TLS protects data only while it moves, and the next section protects it on disks, backups and snapshots.

---

## Encryption at rest and envelope encryption

*Used to keep a stolen disk useless and rotate keys without rewriting data, through a key hierarchy, key caching and crypto-shredding.*

Encrypting stored data is the easy part; the hard part is key management, meaning where the key lives and who can use it, and envelope encryption keeps that cheap.

A `pg_dump` of the orders database leaks from a misconfigured S3 bucket, or a disk leaves the data center inside a failed drive. Encryption at rest protects data on disks, backups and snapshots against exactly that: whoever holds the stolen medium gets ciphertext.

Encrypting every object directly with a key held in a key management service (KMS) means one KMS call per object, and KMS calls are rate-limited. Rotating that one key means re-encrypting every object it ever touched. **Envelope encryption** avoids both by using two layers of keys.

```mermaid
flowchart LR
    Plaintext["Plaintext"] -->|"encrypt locally with DEK"| Ciphertext["ciphertext"]
    DEK["DEK (data encryption key, random, per-object/per-tenant)"] -->|"encrypt with KEK"| Envelope["encrypted DEK (the envelope)"]
    KEK["KEK (key encryption key, lives in KMS/HSM, never leaves)"] --> Envelope
    Ciphertext --> Store["Store: ciphertext + encrypted DEK"]
    Envelope --> Store
```

A data encryption key (DEK) is a random key, one per object or per tenant, that encrypts the data locally. A key encryption key (KEK) lives in the KMS or a hardware security module (HSM) and encrypts only DEKs. You store the ciphertext next to its encrypted DEK, and the pair is the envelope. To read, KMS decrypts the DEK, you decrypt the data locally with it, and then you discard the plaintext DEK.

The KEK never leaves the KMS or HSM; only DEKs travel in and out, in small, cheap calls. So you can rotate the KEK cheaply, by re-encrypting only the small DEKs instead of petabytes of data. You can also cache decrypted DEKs briefly to avoid a KMS call per object. AWS KMS, GCP Cloud KMS and HashiCorp Vault all implement this pattern, and managed disk and S3 encryption under KMS keys (server-side encryption with KMS keys, SSE-KMS) is envelope encryption underneath.

### What it costs: KMS calls and key rotation

Suppose you must encrypt 1,000,000 objects and later read all of them once. With direct KMS encryption, every object is encrypted and decrypted by a KMS call, so one full read is 1,000,000 KMS decrypt calls. AWS KMS bills about $0.03 per 10,000 requests, so that run costs `1,000,000 ÷ 10,000 × $0.03 = $3`. It also runs into KMS's request quota. Symmetric cryptographic operations share a default quota of 10,000 requests per second, raised to 20,000 in some Regions and to 100,000 in US East (N. Virginia), US West (Oregon) and Europe (Ireland). Operations with RSA or ECC keys get 1,000 per second. At the symmetric cap the million calls take about 10 to 100 seconds, a hot loop that throttles every other KMS caller sharing that quota.

With envelope encryption you generate one DEK per object or per tenant, encrypt each object locally with AES-GCM, and store the KEK-wrapped DEK beside it. Reading everything then means decrypting each DEK once. If one tenant's 1M objects share one cached DEK, that collapses to 1 KMS call followed by 1,000,000 local AES-GCM operations at memory speed, millions per second on one core. KMS cost drops from $3 and up to 100 s of throttling to a single call with no throttle risk.

Now rotate the master key. Suppose those 1M objects sit under 2,000 DEKs, one per tenant, and the ciphertext totals 50 TB. Without envelope encryption, rotation means re-encrypting all 50 TB: read, decrypt, re-encrypt and rewrite it, hours to days of I/O. With envelope encryption the data stays put, and you re-wrap only the 2,000 DEKs under the new KEK. The re-wrap is 2,000 tiny KMS operations of a few KB each, done in seconds, and the 50 TB of ciphertext is never touched. Rotating the KEK cheaply means re-encrypting the keys and leaving the data where it is.

Where you encrypt sets what the encryption defends against. Encrypting in the application, before data reaches the database, protects against a compromised database and allows per-tenant or per-field keys and crypto-shredding. It breaks indexing, search and range queries on the encrypted column and adds code. Storage-level encryption such as transparent data encryption (TDE) or server-side encryption (SSE) is transparent and cheap but protects only against stolen media, because a compromised app or DBA still reads plaintext.

Envelope encryption needs one KMS call per DEK, then local symmetric crypto, and it makes rotation cheap. You pay with more moving parts to manage, the DEKs and their caches. Encrypting large data directly with the KMS key is slow and rate-limited.

Key granularity trades blast radius against overhead. Per-tenant DEKs limit what one compromise exposes and allow crypto-shredding, which [the PII section](#pii-gdpr-tokenization-and-data-residency) uses for GDPR erasure: delete the key and the data is unrecoverable. They multiply key-management overhead and KMS cost. One key for everything is simple, but a single compromise exposes all data and you cannot shred selectively.

Managed KMS is easy and cheap. A dedicated HSM such as CloudHSM gives you sole custody and meets strict compliance, FIPS 140-2/3 (US standards for validating cryptographic modules) with a key the provider never sees, at much higher cost and operational burden.

Encryption assumes you will decrypt later, and passwords should never be decryptable at all, which needs a different tool.

---

## Password hashing and credential storage

*Used to make a database dump expensive to crack one password at a time while keeping login capacity affordable.*

Store each password as a slow, salted, one-way hash, so that a full database dump costs an attacker years of computation per password instead of seconds.

An attacker dumps your `users` table, `password_hash` column included. If it holds passwords in any reversible form, every account is gone at once. Store a slow, salted, one-way hash instead, so the dump does not hand over plaintext passwords. Use a function built for passwords, slow and memory-hard by design: **Argon2id** (OWASP's first choice), scrypt or bcrypt. Memory-hard means each guess needs a large block of RAM, so an attacker cannot run thousands of guesses in parallel on a GPU with little memory per core. General-purpose hashes such as SHA-256 and MD5 are wrong here because they are fast, and a GPU tries billions per second.

Two users who pick the same password would get the same hash, and an attacker could look common hashes up in a precomputed rainbow table. A **salt** is a unique random value per user, hashed together with the password, and it defeats that: equal passwords now hash differently, and precomputation is useless.

A database dump alone should not be enough to start cracking either. A **pepper** is one secret added to every password and stored separately from the database, for example in an HSM or KMS. An attacker holding only the dump lacks it.

The **work factor** sets how slow each hash is: bcrypt's cost, or Argon2's memory and iterations. Tune it so one hash takes about 100–250 ms on your hardware, slow enough to throttle cracking and fast enough for login. OWASP's minimum for Argon2id is 19 MiB of memory, an iteration count of 2 and 1 degree of parallelism, and for legacy bcrypt a work factor of 10 or more.

### What it costs: crack time against login time

Take an 8-character *lowercase-only* password. The search space is `26^8 ≈ 2.09 × 10^11` candidates. A single modern GPU computes roughly `10^10` SHA-256 hashes per second; hashcat measures about 2.2 × 10^10 on an RTX 4090. Cracking the whole space takes `2.09 × 10^11 ÷ 10^10 ≈ 21 seconds`, so the entire keyspace falls in under half a minute, per stolen hash.

Now hash with bcrypt at cost 12, tuned to about 250 ms per hash on one server core. One guess at a time at that speed is `1 ÷ 0.25 = 4 hashes/sec`. The same space then takes `2.09 × 10^11 ÷ 4 ≈ 5.2 × 10^10 sec ≈ 1,650 years`. A GPU runs many bcrypt guesses in parallel, so a real attacker does better than one core. Hashcat measures about 184,000 bcrypt hashes per second on an RTX 4090 at cost 5. bcrypt's cost is a base-2 exponent, so cost 12 is 2^7 = 128 times more work than cost 5. That scales 184,000 per second down to about 1,400 per second at cost 12, which still needs about 4.6 years for this space.

Same password, same keyspace: 21 seconds against 4.6 years on the GPU. Only the cost per guess changed. Cost 13 doubles the work again. The crack stretches to about 3,300 years one guess at a time, or about 9 years on the GPU. Your login latency also doubles, to about 500 ms, and each login burns twice the CPU. Every +1 of cost doubles both the attacker's work and your own login bill.

> [!KEY-TAKEAWAY]
> "Don't use a fast hash" is a number. At 10^10 guesses per second a weak password dies in seconds, and a 250 ms hash pushes the same search out to years even on a GPU. You are buying crack time with login latency, so rate-limit logins and size the auth tier for peak, because a login spike now costs real CPU and RAM.

bcrypt is battle-tested and ubiquitous, but it is capped at 72 bytes of input and is not memory-hard, so GPUs and ASICs attack it more cheaply. Argon2id is memory-hard, which resists GPUs, and is OWASP's current recommendation. Argon2id is also newer, and its parameters need careful tuning, because too much memory per hash can exhaust your own login service under load. scrypt sits between the two.

A pepper adds a layer and an operational dependency: if the pepper or its HSM is lost, no one can log in. It also cannot easily be rotated per user.

Relying less on passwords beats hashing them well. Passkeys, built on WebAuthn and FIDO2, use public-key cryptography bound to the device. The server stores only a public key, so nothing crackable sits in the database, and the login resists phishing. You pay in account-recovery and UX complexity, and in binding the credential to devices.

A well-hashed password still falls to one phished login, so a second factor is the next layer.

---

## Multi-factor authentication

*Used to stop a stolen password with a second factor, comparing factors by whether a phishing site can relay them, recovery cost and friction.*

A second factor of a different kind stops a stolen or guessed password, and the factors differ mainly in whether a phishing site can relay them.

An attacker buys a list of leaked email and password pairs and tries each one on your `/login` endpoint. Stolen or guessed passwords are the most common way into an account. **Multi-factor authentication** (MFA) requires two or more factors from different categories: something you know (a password), something you have (a phone or security key) and something you are (a biometric).

TOTP (RFC 6238) derives a 6-digit code from a shared secret and the current time. Push approvals and SMS one-time passwords are common and weaker. WebAuthn/FIDO2 security keys answer a challenge with a public-key signature bound to the site's origin. That binding makes them phishing-resistant, because the key will not sign for a look-alike domain.

SMS one-time passwords work on every phone and are weak, because SIM swaps (an attacker moving your number to their own SIM) and interception defeat them. NIST SP 800-63B classifies authentication through the phone network as restricted: a service that offers it must also offer an unrestricted alternative and warn users of the risks. Use SMS only as a fallback. TOTP needs no network and is cheap, a good default. It can be phished, though: a phishing site asks for the code and relays it to the real site in real time.

Push approval has better UX. MFA fatigue is an attacker spamming approval requests until the user taps yes. Push resists it only with number matching, where the user must confirm a number shown on the login screen, and plain push can be fatigued. WebAuthn and passkeys are the strongest option, phishing-resistant and with the best UX. Recovery after a lost device is hard, and adoption and hardware support vary. Pick them for high-value accounts and provide backup factors.

Users can now prove who they are, and services need secrets of their own that must be stored somewhere safe.

---

## Secrets management

*Used to keep keys and passwords out of Git, images and config by fetching them at runtime with a platform-issued workload identity.*

Secrets belong in a service that encrypts, rotates and audits them, and each app should fetch them with an identity the platform gives it rather than with yet another stored secret.

A `DB_PASSWORD=...` line committed to Git stays in the history of every clone, and one baked into a container image ships wherever the image goes. Secrets (DB passwords, API keys, private keys and tokens) must never live in source code, images or plaintext config. A secrets manager stores them encrypted, controls access through IAM, rotates them and audits every access.

HashiCorp Vault, AWS Secrets Manager and GCP Secret Manager do this, as do Kubernetes Secrets when backed by KMS envelope encryption and RBAC. Apps fetch secrets at runtime using an authenticated identity: an IAM role, a Vault token, or a workload identity such as SPIFFE (a standard format for workload identities) or IRSA (IAM roles for Kubernetes service accounts on AWS). The platform vouches for the workload: the cloud or cluster signs a statement of which instance or pod is asking, and the secrets manager trusts that statement. That leaves no static credential to bootstrap. Vault can go further with **dynamic secrets**: short-lived, per-request database credentials that expire on their own, so a leak is bounded to their lifetime.

Static long-lived secrets are simple, but a leak stays open until someone notices, and rotation disrupts every consumer. Dynamic secrets shrink the leak window to minutes, at the price of a broker such as Vault integrated with every backend, which is real operational weight.

A central secrets service gives rotation, audit and revocation. It also becomes a runtime dependency on the startup and critical path, so you need a cache and graceful degradation for when it is down. Environment variables and files are simple, but they leak through process dumps and logs and are hard to rotate.

You still need some identity to fetch secrets, which is the bootstrapping problem. Solve it with platform-provided workload identity, such as an instance role or a Kubernetes service account, rather than a "secret to get secrets."

Secrets protect the credentials that prove identity, and the next section defends availability against callers who send too many requests.

---

## Rate limiting, WAF and DDoS defense

*Used to keep login and the API available under abusive volume by layering identity-aware throttling, WAF filtering and edge absorption.*

Availability is a security property too: rate limits bound each identity, a WAF filters attack-shaped requests, and DDoS defense absorbs floods before they reach your servers.

The rate-limiting topic opened on a scraper sending 30,000 requests per second with one stolen key, which is abuse as much as load. Rate limiting bounds request volume per identity, throttling per user, IP or API key with a [token bucket](/study/system-design/rate-limiting-and-consistent-hashing#token-bucket) or a sliding window. Rate limiting is essential on auth endpoints, where it stops brute force and credential stuffing, the replay of username and password pairs leaked from other sites.

A **WAF** (web application firewall) inspects L7 traffic for attack patterns such as SQL injection, XSS and path traversal. AWS WAF, Cloudflare and ModSecurity apply managed rule sets plus custom rules, and can also detect bots. DDoS protection absorbs or deflects volumetric floods. Cloudflare, AWS Shield and Google Cloud Armor spread a flood with [Anycast](/study/system-design/scalability-and-load-balancing#dns-load-balancing-and-gslb-geo-and-global), where many sites share one IP address so each site takes part of the flood. They send the flood through scrubbing centers, sites that drop attack traffic and forward clean traffic. They also filter at L3–L4 with SYN cookies, which let a server answer a connection flood without storing state for each half-open connection. Floods at L7 look like real requests and need application-aware rules.

Managed WAF rules block known attacks immediately, which makes them a good stopgap while you fix code. They also produce false positives that block legitimate traffic, so run new rules in count or monitor mode first, then enforce. A WAF is one layer of defense in depth and never a substitute for secure code.

Tight rate limits stop abuse but reject legitimate bursts, and loose limits let brute force and credential stuffing through. On login, layer per-IP, per-account and global limits, and add exponential backoff or a CAPTCHA after repeated failures.

Blocking at the CDN edge sheds attack traffic before it costs you compute, cheaply and at scale, but the edge sees less application context. Enforcing at the origin is precise, but by then the flood has already reached you.

Throttling and filtering slow attackers down, and the next section fixes the bugs those attackers are looking for.

---

## OWASP Top 10 and common vulnerabilities

*Used to name the bug classes the earlier controls do not catch in code and map each to its root-cause fix.*

Most web breaches come from a short list of bug classes, and each class has a fix that lives in your code rather than in a filter in front of it.

A customer changes `/orders/123` to `/orders/124` in the address bar and sees someone else's order. The bug is IDOR, an insecure direct object reference. It belongs to the top class on the OWASP Top 10, the Open Worldwide Application Security Project's ranked list of web application risks. The list answers one question, which bug classes cause most breaches and what removes each, and the 2021 edition's main items group by where the flaw lives.

Who may act on what:

- A01 Broken Access Control (#1), such as IDOR. Authorize every object access on the server against the principal, and never trust a client-supplied ID.
- A07 Identification and Authentication Failures, such as weak passwords, no MFA and session fixation.
- CSRF, a forged authenticated request. Fix it with SameSite cookies plus anti-CSRF tokens.

Untrusted input reaching an interpreter or a fetch:

- A03 Injection, covering SQLi, command injection and XSS, where untrusted input reaches an interpreter. Fix it with parameterized queries (prepared statements), output encoding and input validation. Parameterized queries are the root-cause fix, ahead of escaping or WAF rules, because the query structure is fixed before the data is bound, so input can never change what the query does.
- SSRF (server-side request forgery), where the server is tricked into fetching internal URLs. Allowlist destinations, and block the link-local `169.254.169.254` metadata endpoint. That endpoint serves a cloud host's temporary credentials to anything running on it. A server tricked into fetching it hands those credentials to the attacker. SSRF caused the Capital One breach.

What you configure and ship:

- A02 Cryptographic Failures: plaintext or weak crypto, missing TLS. Fix with TLS, strong hashing and proper key management.
- A05 Security Misconfiguration: default credentials, verbose errors, open S3 buckets.
- A08 Software and Data Integrity Failures: insecure deserialization, unsigned CI/CD artifacts and supply-chain risks (the SolarWinds update compromise is OWASP's own example).

The 2025 edition keeps Broken Access Control at #1 and folds SSRF into it. It moves Security Misconfiguration up from #5 to #2 and adds Software Supply Chain Failures at #3.

Validating input by allowlist rejects anything unexpected, which is safer and may block valid edge cases. Sanitization tries to clean input instead, which is convenient and error-prone. Prefer an allowlist plus parameterization. WAF rules buy time, but the durable fix is in the code, with the WAF kept as one more layer of defense in depth.

Fixing bugs protects data from attackers, and regulation adds duties toward the people the data describes.

---

## PII, GDPR, tokenization and data residency

*Used to erase one user from append-only storage, meet residency rules, and keep card numbers out of PCI scope.*

Privacy law turns into engineering requirements, and the hardest one, erasing one person from append-only storage, is met by destroying a key instead of the data.

One user asks the company to erase everything it holds about them. Their ID sits in the previous topic's structured logs, about 388 TB written once across three replicas, plus backups and event streams. GDPR's right to erasure, the "right to be forgotten", requires you to delete that user's data. Rewriting 388 TB of append-only segments to remove one user is not a plan. **Crypto-shredding** is erasing data by destroying the only key that can decrypt it. Encrypt each user's personal data under a per-user key before it is written, and store the key apart from the data. To erase the user, delete the key: every copy of their ciphertext, in logs, replicas and backups, becomes unrecoverable at once. Crypto-shredding is the common answer for append-only and backup systems.

Regulations such as GDPR, CCPA, HIPAA and PCI-DSS put duties on personal and sensitive data. You must collect little, protect it, let users access and delete it, and sometimes keep it in-region. The design has to make those duties technically feasible, because a policy document cannot delete a row from a backup that was written once.

A checkout service keeps card numbers so customers can pay again. Every system that sees a card number falls into PCI-DSS audit scope. **Tokenization** replaces the card number with a meaningless token and stores the real value in a separate, highly secured token vault. The token has no mathematical relationship to the card number, so a breach of the app's store yields nothing. Encryption is reversible with a key, while tokenization is reversible only through a vault lookup. PCI-DSS scope shrinks dramatically, because most systems only ever see tokens.

Data residency, also called sovereignty, means storing and processing EU users' data in the EU. You achieve it with regional deployments, by sharding by region, and by blocking cross-region replication of regulated fields. Pseudonymization and anonymization strip or hash direct identifiers, and minimization collects only what you need and sets retention limits.

Tokenization gives the smallest breach blast radius and shrinks compliance scope, and the token vault becomes a centralized bottleneck and single point of failure. The vault must be highly available and low-latency, it is the crown jewel itself, and every detokenization adds a lookup. Encryption keeps data self-contained and is simpler to operate, but a key leak exposes everything and it does not reduce PCI scope. Payments overwhelmingly use tokenization, at Stripe and Adyen for example. Pick it when the data is high-value and often does not need to be read.

Crypto-shredding makes GDPR erasure feasible across backups and immutable logs, where you cannot rewrite a WORM (write once, read many) backup. You pay with per-user key management and one caveat: the "deleted" data still exists as ciphertext, which most regulators accept. Physical deletion is unambiguous but often impossible across replicas, snapshots and streams.

Regional isolation satisfies sovereignty and breaks global single-table designs. It complicates a user who travels, raises cost through duplicate infrastructure per region, and hurts cross-region analytics. [Cell-based](/study/system-design/scalability-and-load-balancing#cell-based-architecture) and regionalized architectures are the modern answer, and they also isolate the blast radius of a failure.

Collecting less data reduces breach impact and compliance burden, and it limits analytics, personalization and ML features. The trade is a real product tension, and the design should name it.

Each control so far guards one place, and the next section arranges them so that no single failure exposes everything.

---

## Zero trust and defense in depth

*Used to stack the earlier controls and verify every hop, so one stolen login does not reach every service.*

Assume an attacker is already inside, verify every request, and layer independent controls so no single failure exposes the data.

An attacker phishes one engineer's `vpn.corp` login. In a castle-and-moat network, with a hard perimeter and a soft interior, that one foothold reaches every internal service, the orders database and the billing API included. **Zero trust**, "never trust, always verify", removes the trusted internal network: every request is authenticated, authorized and encrypted regardless of where it comes from. Google's BeyondCorp popularized it. Zero trust rests on two habits. Least privilege grants each identity the minimum access it needs. Assume breach means designing as if the network, a host or a credential is already compromised.

**Defense in depth** layers independent controls so that no single failure is catastrophic. Each layer below catches what the one above missed, and the audit layer watches all of them:

```mermaid
flowchart TD
    Edge["Edge: DDoS scrubbing, WAF, TLS, bot detection"] --> Network["Network: segmentation, mTLS between services, no implicit VPC trust"]
    Network --> Identity["Identity: strong authN (MFA/passkeys), short-lived creds, least privilege"]
    Identity --> App["App: authZ on every action, input validation, output encoding"]
    App --> Data["Data: encryption at rest, tokenization, per-tenant keys, field-level access"]
    Audit["Audit: logging, anomaly detection, secrets rotation"] -.-> Edge
    Audit -.-> Data
```

Zero trust replaces the castle-and-moat with per-request verification and micro-segmentation, which splits the network so each service accepts only the callers it expects. Verification is continuous: device posture, identity and context are checked on each access, where a VPN checks once at login. The same rule applies between services. Suppose a service trusts an `X-User-Id` header that the gateway sets. Any caller that reaches the service directly can set that header too. So each service verifies the token, or the caller's mTLS identity, itself.

After a breach, an attacker tries to hop from one compromised service to the next, which is called lateral movement. Zero trust contains it, because an attacker inside the network still cannot reach a service without a valid identity. Zero trust also supports remote and cloud work. It costs far more engineering, in identity-aware proxies, mTLS everywhere and policy engines, and it adds latency because every hop verifies. Perimeter models are cheap and simple and catastrophic once breached, because one foothold roams freely. A perimeter remains defensible only for a legacy or simple system on a tight budget, with that risk accepted.

Each layer of defense in depth lowers breach probability and blast radius, and each adds latency, cost and operating surface: more to run, more false positives, more to break. Security is risk management: you choose which layers earn their place for your threat model and data sensitivity, because you do not apply every control everywhere.

Every control here also has a failure mode, as [the authorization section](#authentication-versus-authorization) set out. A control that fails closed protects data and reduces availability, so know your SLA and which way each control fails.

Picking among all these controls for one system is the last problem, and the next section gives each choice a default.

---

## Trade-offs and when to use what

*Used to pick a default control from the earlier sections for one system, given its revocation, latency, compliance and blast-radius needs.*

Each choice in this file has a default and a condition that flips it, and the table pairs them.

| Decision | Pick A when… | Pick B when… |
|---|---|---|
| Sessions vs JWT | Need instant revocation, central control (banking, admin) | Need stateless scale, cross-service auth (microservices) |
| Access token lifetime | Threat is high, revocation matters → short (5–15m) + refresh | Load-sensitive, low risk → longer, but bounded |
| Opaque token + introspect vs JWT | Need real-time revocation, central audit | Need local, fast, offline verification |
| HS256 vs RS256/ES256 | Single trusted verifier, simplicity | Many verifiers / third parties (public-key verify) |
| RBAC vs ABAC vs ReBAC | Stable coarse perms → RBAC | Context-dependent → ABAC; sharing/hierarchy → ReBAC |
| API keys vs mTLS | Public dev APIs, low risk, easy onboarding | Zero-trust service mesh, high-value B2B |
| App-level vs storage-level encryption | Defend against compromised DB, need per-tenant keys/shredding | Only physical-theft threat, want transparency + queryability |
| Tokenization vs encryption | High-value data rarely read, want PCI scope reduction | Data must be read/computed on, want self-contained |
| bcrypt vs Argon2id | Ubiquity, proven, constrained env | Max GPU resistance, modern greenfield (OWASP pick) |
| Zero trust vs perimeter | Cloud/remote, contain lateral movement | Legacy/simple, cost-constrained (accept risk) |
| Fail closed vs open | Security-critical data | Availability-critical, low-sensitivity |

Six defaults hold whichever row you are on:

1. AuthN ≠ authZ; 401 = who are you, 403 = not allowed.
2. Short-lived access token + revocable refresh token with rotation + reuse detection is the modern default.
3. Encrypt in transit *and* at rest; the hard part is key management, so use envelope encryption + KMS.
4. Hash passwords with Argon2id/bcrypt (slow, salted), never with a fast hash.
5. Least privilege + assume breach; layer controls (defense in depth); prefer failing closed for sensitive data.
6. Every security control trades latency, cost or complexity for a smaller blast radius, so name the trade explicitly.

---

## Common interview follow-up questions

- "A user's laptop is stolen with an active session — how do you revoke access, and how
  does your answer differ between sessions and JWTs?"
- "Design 'Sign in with Google' for your app. Walk through the OAuth/OIDC flow and where
  PKCE fits."
- "Your JWT signing key leaked. What is the blast radius and your incident response?
  How would asymmetric keys have helped?"
- "How do you store passwords? Why not SHA-256? Tune the work factor for a login spike."
- "How do two internal microservices authenticate each other with zero trust?"
- "A GDPR user requests deletion but their data is in immutable event logs and backups.
  How do you comply?" (crypto-shredding)
- "Design tokenization for credit-card storage to minimize PCI scope. What's the SPOF?"
- "How do you stop credential stuffing on your login endpoint?" (rate limit layers, MFA,
  breached-password checks, CAPTCHA, device fingerprinting)
- "Where do you terminate TLS, and what are the trade-offs of edge vs end-to-end?"
- "Explain envelope encryption and why you'd use per-tenant DEKs."
- "What's the difference between RBAC and ABAC, and when does RBAC break down?"
- "Access-control-service is down — do you fail open or closed, and why?"
- "How would you prevent IDOR / SSRF in your design?"

## References

- Alex Xu, *System Design Interview* Vol. 1 & 2 (ByteByteGo) — auth, rate limiting,
  and security chapters.
- ByteByteGo blog & newsletter: "Password Storage", "JWT vs Session", "OAuth 2.0
  Explained", "How HTTPS Works" (bytebytego.com).
- OWASP Top 10 (2021) — owasp.org/Top10; OWASP Cheat Sheet Series (Password Storage,
  Authentication, JWT, Transport Layer Protection).
- OWASP Top 10:2025 — owasp.org/Top10/2025 (Broken Access Control stays #1 and absorbs SSRF;
  Security Misconfiguration #2; Software Supply Chain Failures #3).
- OWASP Password Storage Cheat Sheet — Argon2id / bcrypt guidance and work-factor tuning
  (Argon2id minimum 19 MiB, 2 iterations, parallelism 1; bcrypt work factor 10+, 72-byte limit).
- IETF: RFC 6749 (OAuth 2.0), RFC 7519 (JWT), RFC 7636 (PKCE), RFC 8705 (mTLS-bound
  tokens), RFC 6238 (TOTP), OAuth 2.0 Security Best Current Practice (draft-ietf-oauth-security-topics),
  published as RFC 9700 (January 2025): public clients MUST use PKCE, the implicit grant SHOULD NOT
  be used, ROPC MUST NOT be used, public-client refresh tokens MUST be sender-constrained or rotated.
- OpenID Connect Core spec (openid.net).
- AWS: KMS envelope encryption docs, IAM policy evaluation, AWS Shield/WAF, CloudHSM;
  AWS Well-Architected Security Pillar.
- AWS KMS request quotas (docs.aws.amazon.com/kms/latest/developerguide/requests-per-second.html)
  and AWS KMS pricing ($0.03 per 10,000 requests).
- Google: "BeyondCorp: A New Approach to Enterprise Security" (research.google);
  Zanzibar paper ("Google's Consistent, Global Authorization System", USENIX ATC 2019):
  trillions of ACLs, millions of checks per second, 95th-percentile latency under 10 ms.
- Hashcat benchmark, NVIDIA GeForce RTX 4090 (github.com/0x3444/hashcat_benchmarks): about
  21,975 MH/s for SHA2-256 (mode 1400) and 184 kH/s for bcrypt at 32 iterations (mode 3200).
- Cloudflare Learning Center: DDoS, WAF, mTLS, zero-trust articles.
- Kleppmann, *Designing Data-Intensive Applications* — data integrity, encryption,
  and derived-data/erasure discussions.
- WebAuthn / FIDO2 (w3.org/TR/webauthn), passkeys (fidoalliance.org).
- NIST SP 800-63B (Digital Identity Guidelines — MFA, SMS OTP guidance; out-of-band
  authentication over the PSTN is a restricted authenticator; providers must offer an
  unrestricted alternative and give notice of the risks, Sec. 3.2.9).
- AWS App Mesh mutual TLS guide (docs.aws.amazon.com/app-mesh/latest/userguide/mutual-tls.html:
  you provision the X.509 certificates) and the App Mesh end-of-support notice, effective
  September 30, 2026 (aws.amazon.com/blogs/containers/migrating-from-aws-app-mesh-to-amazon-ecs-service-connect/).
- Linkerd automatic mTLS (linkerd.io/2/features/automatic-mtls); Istio security concepts,
  identity and certificate management (istio.io/latest/docs/concepts/security/).
- OWASP A08:2021 Software and Data Integrity Failures (owasp.org/Top10/2021/A08_2021-Software_and_Data_Integrity_Failures/).
- YouTube: ByteByteGo ("Session vs Token Authentication", "OAuth 2.0"), Hussein Nasser
  ("JWT", "TLS 1.3 handshake", "mTLS"), Gaurav Sen (system design security), "Jordan has
  no life" (auth deep dives).
