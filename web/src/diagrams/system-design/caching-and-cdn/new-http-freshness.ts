/**
 * New figure for "Freshness: max-age, s-maxage, and Age": the section's
 * header (`public, max-age=60, s-maxage=300`) as two lanes, the browser and
 * a shared cache, against one response age. The stale-while-revalidate
 * interval is an example value (the section writes it as N).
 */
import type { FreshnessSim } from "../../schema";

const spec: FreshnessSim = {
  id: "caching-and-cdn/new-http-freshness",
  topic: "caching-and-cdn",
  family: "sim",
  sim: "freshness",
  title: "One response, two freshness lifetimes",
  source: { kind: "new", heading: "Freshness: max-age, s-maxage, and Age", placement: "end-of-section" },
  header: "Cache-Control: public, max-age=60, s-maxage=300",
  lanes: [
    { id: "browser", label: "Browser", directive: "max-age=60", freshS: 60 },
    { id: "shared", label: "Shared cache (CDN)", directive: "s-maxage=300", freshS: 300 },
  ],
  swrS: 60,
  maxAge: 400,
  age0: 90,
  captions: {
    fresh: "This allows a shared cache to use a 300-second freshness lifetime while the browser uses 60 seconds.",
    stale:
      "Each cache must account for the response's existing age: the browser does not automatically receive a fresh 60 seconds simply because it just downloaded an old CDN copy.",
    swr: "stale-while-revalidate allows stale serving for a defined interval while revalidating. Use it only where the product allows the extra stale interval.",
  },
  note: "Ages are illustrative and the 60 s stale-while-revalidate interval is an example value; the header is the section's own. The Age header reports an estimate of the response's age through the cache chain, and revalidation sends a conditional request such as If-None-Match.",
};

export default spec;
