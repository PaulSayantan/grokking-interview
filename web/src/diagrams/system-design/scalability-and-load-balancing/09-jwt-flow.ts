/**
 * Replaces the JWT authentication sequence (concepts.md "JWT: Moving
 * authentication state into a token", "How JWT authentication works").
 * Captions draw on that section's claims example, its session-vs-JWT table,
 * and its security note. "Authentication Service" is shortened for the header.
 */
import type { SequenceSpec } from "../../schema";

const spec: SequenceSpec = {
  id: "scalability-and-load-balancing/09-jwt-flow",
  topic: "scalability-and-load-balancing",
  family: "sequence",
  title: "App Node B verifies a JWT instead of looking up a session",
  source: { kind: "mermaid", hash: "d9c218554d730fee", heading: "JWT: Moving authentication state into a token" },
  participants: [
    { id: "u", label: "User / Client" },
    { id: "a", label: "Auth service" },
    { id: "b", label: "App Node B" },
  ],
  intro:
    "A JWT carries claims that describe a user or authentication context, signed by the issuer. An app node verifies the signature instead of looking up a session on every request.",
  steps: [
    {
      from: "u",
      to: "a",
      label: "Login with credentials",
      caption: "The client logs in to the authentication service with its credentials.",
    },
    {
      kind: "self",
      at: "a",
      label: "Create claims and sign JWT",
      caption:
        "The issuer creates claims such as sub, role, iat and exp, then signs the token. The signature lets an API verify the claims came from a trusted issuer and kept their original values.",
    },
    {
      from: "a",
      to: "u",
      label: "Return signed JWT",
      reply: true,
      caption:
        "The client receives the signed JWT. It is not encrypted, so anyone who obtains it can read its claims; never put passwords or sensitive secrets in it.",
    },
    {
      from: "u",
      to: "b",
      label: "API request + JWT",
      caption: "The client sends the signed token with its API request, where a shared session would send a session ID.",
    },
    {
      kind: "self",
      at: "b",
      label: "Verify signature, issuer, audience, and expiry",
      caption: "App Node B verifies the signature, issuer, audience, and expiry instead of looking up a session.",
    },
    {
      kind: "self",
      at: "b",
      label: "Check permissions",
      caption: "The claims are carried in the token, so App Node B checks permissions without a session store.",
    },
    {
      from: "b",
      to: "u",
      label: "Return authorized response",
      reply: true,
      caption: "App Node B returns the authorized response. The JWT let it avoid a shared session lookup.",
    },
  ],
};

export default spec;
