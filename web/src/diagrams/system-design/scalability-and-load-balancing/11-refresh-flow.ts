/**
 * Replaces the refresh-token sequence (concepts.md "The JWT problem:
 * Revocation", "Approach 2: Refresh tokens"). Example lifetimes are the
 * section's table values; "Authentication Server" is shortened for the header.
 */
import type { SequenceSpec } from "../../schema";

const spec: SequenceSpec = {
  id: "scalability-and-load-balancing/11-refresh-flow",
  topic: "scalability-and-load-balancing",
  family: "sequence",
  title: "A refresh token obtains a new access token",
  source: { kind: "mermaid", hash: "051de7dd040fa146", heading: "The JWT problem: Revocation" },
  participants: [
    { id: "c", label: "Client" },
    { id: "api", label: "Application API" },
    { id: "auth", label: "Auth server" },
  ],
  intro:
    "Access token: a short-lived pass to access APIs. Refresh token: a longer-lived credential to obtain another access pass.",
  steps: [
    {
      from: "c",
      to: "api",
      label: "Request with access token",
      caption: "The client calls the API with its access token, a short-lived pass (for example, 10 minutes).",
    },
    {
      from: "api",
      to: "c",
      label: "Access token expired",
      reply: true,
      caption: "The access token has expired, so the API does not accept it.",
    },
    {
      from: "c",
      to: "auth",
      label: "Send refresh token",
      caption:
        "The client sends its refresh token, a longer-lived credential (for example, several days) used to obtain a new access token.",
    },
    {
      kind: "self",
      at: "auth",
      label: "Validate refresh token",
      caption:
        "The authentication server validates the refresh token. Refresh tokens are usually managed with server-side controls such as rotation, expiration, and revocation.",
    },
    {
      from: "auth",
      to: "c",
      label: "Issue new access token",
      reply: true,
      caption: "The authentication server issues a new short-lived access token.",
    },
    {
      from: "c",
      to: "api",
      label: "Retry request with new access token",
      caption: "The client retries the request with the new access token.",
    },
    {
      from: "api",
      to: "c",
      label: "Request succeeds",
      reply: true,
      caption: "The request succeeds with the new access token.",
    },
  ],
};

export default spec;
