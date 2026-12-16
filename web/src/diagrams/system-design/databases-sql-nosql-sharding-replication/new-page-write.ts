/**
 * New figure for "Work through the page-size estimate carefully": approximate
 * page-write amplification = page_size / changed_row_size for an isolated
 * update that causes a whole page write. Presets are the section's two
 * examples (16 KB / 200 B ≈ 80×, 16 KB / 4 KB = 4×), using KB = 1,000 bytes.
 */
import type { PageWriteSim } from "../../schema";

const spec: PageWriteSim = {
  id: "databases-sql-nosql-sharding-replication/new-page-write",
  topic: "databases-sql-nosql-sharding-replication",
  family: "sim",
  sim: "pagewrite",
  title: "One small change, one whole page",
  source: { kind: "new", heading: "Work through the page-size estimate carefully", placement: "end-of-section" },
  pageBytes: 16000,
  pageLabel: "16 KB",
  presets: [
    {
      id: "small",
      label: "200-byte change",
      bytes: 200,
      caption: "A small logical update can cause much larger physical work: one 200-byte change can mean a whole 16 KB page write.",
    },
    {
      id: "large",
      label: "4 KB change",
      bytes: 4000,
      caption: "A 4 KB change in the same 16 KB page write carries more useful data, so the amplification falls to 4×.",
    },
  ],
  note: "For an isolated update that causes a whole page write. These rough figures exclude WAL, page splits, indexes, compression, and batching, and do not mean every 200-byte update independently writes a full page immediately.",
};

export default spec;
