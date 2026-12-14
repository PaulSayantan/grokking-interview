/**
 * Every authored question ref is `concepts.md#<anchor>` within its own topic.
 *
 * Lives in its own import-free module so client code (the quick check) can use
 * it without pulling `manifest.ts` — which statically imports the ~380 KB
 * `question-refs.json` — into a browser bundle. `manifest.ts` re-exports it.
 */
export const REF_PREFIX = "concepts.md#";
