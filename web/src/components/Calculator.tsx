/** @jsxImportSource preact */
import { render } from "preact";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "preact/hooks";
import { estimate, type BoeInput } from "@lib/boe";
import { BOE_PRESETS, formatAmount, formatCompact, matchPreset } from "@lib/tools";

/**
 * Calculator — the back-of-envelope capacity estimator (Task 1.6, spec §5).
 *
 * Lazy-imported by `src/scripts/tools.ts` on first use; `mountCalculator(host)`
 * renders a native modal `<dialog>` (BaseLayout's `.tool-*` skin) and returns an
 * imperative controller, the same pattern as `CommandPalette.tsx`.
 *
 * Six inputs (DAU in millions, requests per user per day, peak multiplier,
 * payload KB, write %, per-server QPS) feed `estimate()` from `@lib/boe` on every
 * keystroke; the outputs are formatted by `@lib/tools` (k/M/B for counts and
 * rates, grouped numbers in fixed units for MB/s, Gbps, GB and TB). Presets fill
 * all six inputs; the first is the worked example (200M DAU → 66 servers). The
 * inputs persist for the page's lifetime, so reopening shows the last estimate.
 * A half-typed field never produces NaN: `estimate` clamps it to 0.
 *
 * Keyboard: only the dialog's own (Tab, and Esc to close). Focus goes to the
 * first input on open and back to the opener on close.
 */

export interface CalculatorOpenOptions {
  /** Element to refocus on close. Defaults to the focused element at open time. */
  opener?: HTMLElement | null;
}

export interface CalculatorController {
  open(opts?: CalculatorOpenOptions): void;
  close(): void;
  readonly isOpen: boolean;
}

type Field = keyof BoeInput;
type Values = Record<Field, string>;

const FIELDS: { key: Field; label: string; unit: string }[] = [
  { key: "dauMillions", label: "Daily active users", unit: "M" },
  { key: "reqPerUserPerDay", label: "Requests per user per day", unit: "/day" },
  { key: "peakMultiplier", label: "Peak multiplier", unit: "×" },
  { key: "payloadKb", label: "Payload per request", unit: "KB" },
  { key: "writePct", label: "Share that are writes", unit: "%" },
  { key: "serverQps", label: "QPS one server handles", unit: "QPS" },
];

const toValues = (i: BoeInput): Values =>
  Object.fromEntries(FIELDS.map((f) => [f.key, String(i[f.key])])) as Values;

function toInput(v: Values): BoeInput {
  const out = {} as BoeInput;
  for (const f of FIELDS) {
    const raw = v[f.key].trim();
    out[f.key] = raw === "" ? 0 : Number(raw);
  }
  return out;
}

/** Survives closing and reopening (page lifetime), so the last estimate stays. */
let lastValues: Values = toValues(BOE_PRESETS[0].input);

function CalcBody() {
  const [values, setValues] = useState<Values>(lastValues);
  const [summary, setSummary] = useState("");
  const firstRef = useRef<HTMLInputElement>(null);

  const input = useMemo(() => toInput(values), [values]);
  const out = useMemo(() => estimate(input), [input]);
  const preset = matchPreset(input);

  useEffect(() => {
    lastValues = values;
  }, [values]);

  useEffect(() => {
    firstRef.current?.focus({ preventScroll: true });
  }, []);

  // One polite, debounced summary rather than every output on every keystroke.
  const spoken = `Peak ${formatCompact(out.peakQps)} QPS, ${formatAmount(out.bandwidthGbps)} gigabits per second, ${out.servers} ${out.servers === 1 ? "server" : "servers"}.`;
  useEffect(() => {
    const t = window.setTimeout(() => setSummary(spoken), 700);
    return () => window.clearTimeout(t);
  }, [spoken]);

  const rows: { label: string; value: string; unit: string; how: string; key?: boolean }[] = [
    { label: "Requests per day", value: formatCompact(out.dailyRequests), unit: "", how: "DAU × requests" },
    { label: "Average QPS", value: formatCompact(out.avgQps), unit: "QPS", how: "per day ÷ 86,400 s" },
    { label: "Peak QPS", value: formatCompact(out.peakQps), unit: "QPS", how: "average × peak", key: true },
    { label: "Peak bandwidth", value: formatAmount(out.bandwidthMBps), unit: "MB/s", how: "peak × payload" },
    { label: "Peak bandwidth", value: formatAmount(out.bandwidthGbps), unit: "Gbps", how: "MB/s × 8 ÷ 1024" },
    { label: "Storage per day", value: formatAmount(out.dailyStorageGB), unit: "GB", how: "per day × writes × payload" },
    { label: "Storage over 5 years", value: formatAmount(out.fiveYearStorageTB), unit: "TB", how: "per day × 365 × 5" },
    { label: "Servers", value: String(out.servers), unit: "", how: "⌈peak ÷ QPS per server⌉", key: true },
  ];

  return (
    <div class="tool-panel calc-panel">
      <div class="tool-head">
        <h2 id="calc-title" class="tool-title">
          <svg class="si" aria-hidden="true">
            <use href="#si-calc" />
          </svg>
          Back-of-envelope calculator
        </h2>
        <button type="button" class="tool-x" data-tool-close aria-label="Close calculator">
          <svg class="si" aria-hidden="true">
            <use href="#si-x" />
          </svg>
        </button>
      </div>
      <div class="tool-body calc-body">
        <div class="calc-presets" role="group" aria-label="Presets">
          {BOE_PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              class="calc-preset"
              aria-pressed={preset?.id === p.id ? "true" : "false"}
              onClick={() => setValues(toValues(p.input))}
            >
              {p.label}
            </button>
          ))}
        </div>
        <div class="calc-grid">
          <fieldset class="calc-in">
            <legend class="calc-lbl">Inputs</legend>
            {FIELDS.map((f, i) => (
              <label key={f.key} class="calc-field">
                <span class="calc-field-l">{f.label}</span>
                <span class="calc-field-c">
                  <input
                    ref={i === 0 ? firstRef : undefined}
                    type="number"
                    inputMode="decimal"
                    min="0"
                    step="any"
                    name={f.key}
                    value={values[f.key]}
                    onInput={(e) => {
                      const v = (e.currentTarget as HTMLInputElement).value;
                      setValues((prev) => ({ ...prev, [f.key]: v }));
                    }}
                  />
                  <span class="calc-unit" aria-hidden="true">
                    {f.unit}
                  </span>
                </span>
              </label>
            ))}
          </fieldset>
          <section class="calc-out" aria-labelledby="calc-out-h">
            <h3 id="calc-out-h" class="calc-lbl">
              Estimate
            </h3>
            <dl class="calc-dl">
              {rows.map((r, i) => (
                <div key={i} class={`calc-row${r.key ? " is-key" : ""}`}>
                  <dt>
                    <span class="calc-row-l">{r.label}</span>
                    <span class="calc-row-how">{r.how}</span>
                  </dt>
                  <dd>
                    <span class="calc-v">{r.value}</span>
                    {r.unit ? <span class="calc-u">{r.unit}</span> : null}
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        </div>
        <p class="calc-foot">
          Units are binary (1 KB = 1,024 bytes); a day is 86,400 s. Server count is linear: no
          headroom, replicas or failover.
        </p>
      </div>
      <p class="sr-only" aria-live="polite">
        {summary}
      </p>
    </div>
  );
}

function CalculatorDialog({
  open,
  seed,
  onClose,
}: {
  open: boolean;
  seed: number;
  onClose: () => void;
}) {
  const dlg = useRef<HTMLDialogElement>(null);

  useLayoutEffect(() => {
    const d = dlg.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open, seed]);

  return (
    <dialog
      ref={dlg}
      class="tool-dlg calc-dlg"
      aria-labelledby="calc-title"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClose={() => {
        if (open) onClose();
      }}
      onClick={(e) => {
        const t = e.target as Element | null;
        if (t === dlg.current || t?.closest?.("[data-tool-close]")) onClose();
      }}
    >
      <style>{CALC_CSS}</style>
      {open ? <CalcBody key={seed} /> : null}
    </dialog>
  );
}

interface CalcHostEl extends HTMLElement {
  __ipCalculator?: CalculatorController;
}

/** Mount (once per host element) and return the calculator controller. */
export function mountCalculator(host: HTMLElement): CalculatorController {
  const h = host as CalcHostEl;
  if (h.__ipCalculator) return h.__ipCalculator;

  let isOpen = false;
  let seed = 0;
  let opener: HTMLElement | null = null;

  const paint = () =>
    render(<CalculatorDialog open={isOpen} seed={seed} onClose={() => ctl.close()} />, host);

  const ctl: CalculatorController = {
    get isOpen() {
      return isOpen;
    },
    open(opts: CalculatorOpenOptions = {}) {
      if (isOpen) return;
      const focused = document.activeElement;
      opener =
        opts.opener ??
        (focused instanceof HTMLElement && focused !== document.body ? focused : null);
      isOpen = true;
      seed += 1;
      paint();
    },
    close() {
      if (!isOpen) return;
      isOpen = false;
      paint();
      const back = opener;
      opener = null;
      if (back && back.isConnected) back.focus({ preventScroll: true });
    },
  };

  h.__ipCalculator = ctl;
  paint();
  return ctl;
}

// --- styles (on the global tokens and BaseLayout's `.tool-*` dialog skin) -----

const CALC_CSS = `
.calc-dlg { padding-top: 7vh; }
.calc-panel { width: min(820px, 100%); }
.calc-body { display: grid; gap: 16px; padding: 16px 18px 18px; }
.calc-presets { display: flex; flex-wrap: wrap; gap: 6px; }
.calc-preset {
  min-height: 44px;
  padding: 0 14px;
  border: 1px solid var(--color-border);
  border-radius: 999px;
  background: var(--color-surface);
  color: var(--color-text-muted);
  font: inherit;
  font-weight: 500;
  cursor: pointer;
}
.calc-preset:hover { color: var(--color-text); border-color: var(--color-border-2, var(--color-border)); }
.calc-preset[aria-pressed="true"] {
  color: var(--color-primary);
  border-color: color-mix(in oklab, var(--color-primary) 40%, transparent);
  background: var(--color-accent-soft, transparent);
}
.calc-grid { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.1fr); gap: 16px; }
.calc-lbl {
  margin: 0 0 8px;
  padding: 0;
  font: 600 11px/1 var(--tool-mono);
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--color-text-faint, var(--color-text-muted));
}
.calc-in { display: grid; gap: 8px; min-width: 0; margin: 0; padding: 0; border: 0; }
.calc-field { display: grid; gap: 4px; min-width: 0; }
.calc-field-l { color: var(--color-text-muted); font-size: 12.5px; }
.calc-field-c {
  display: flex;
  align-items: center;
  min-width: 0;
  min-height: 44px;
  border: 1px solid var(--color-border-2, var(--color-border));
  border-radius: 8px;
  background: var(--color-surface);
  box-shadow: inset 0 1px 0 var(--color-sheen, transparent);
}
.calc-field-c:focus-within {
  border-color: color-mix(in oklab, var(--color-primary) 60%, var(--color-border-2, var(--color-border)));
  box-shadow: 0 0 0 3px color-mix(in oklab, var(--color-primary) 20%, transparent);
}
.calc-field input {
  flex: 1 1 0;
  width: 100%;
  min-width: 0;
  height: 42px;
  padding: 0 10px;
  border: 0;
  outline: 0;
  background: none;
  color: var(--color-text);
  font: 500 15px/1 var(--tool-mono);
  font-variant-numeric: tabular-nums;
}
.calc-field input:focus-visible { outline: none; }
.calc-unit {
  flex: none;
  padding: 0 10px 0 4px;
  color: var(--color-text-faint, var(--color-text-muted));
  font: 500 12px/1 var(--tool-mono);
}
.calc-out {
  min-width: 0;
  padding: 12px 14px 6px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md, 0.625rem);
  background: color-mix(in srgb, var(--color-surface-2) 70%, transparent);
  box-shadow: inset 0 1px 0 var(--color-sheen, transparent);
}
.calc-dl { margin: 0; }
.calc-row {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
  padding: 8px 0;
  border-top: 1px solid var(--color-border);
}
.calc-row:first-child { border-top: 0; }
.calc-row dt { display: grid; gap: 2px; min-width: 0; }
.calc-row-l { color: var(--color-text); font-size: 13px; }
.calc-row-how { color: var(--color-text-faint, var(--color-text-muted)); font: 11px/1.3 var(--tool-mono); }
.calc-row dd { display: inline-flex; align-items: baseline; gap: 5px; flex: none; margin: 0; }
.calc-v {
  color: var(--color-text);
  font: 600 16px/1.2 var(--tool-mono);
  font-variant-numeric: tabular-nums;
}
.calc-u { color: var(--color-text-muted); font: 500 12px/1 var(--tool-mono); }
.calc-row.is-key .calc-v { color: var(--color-primary); font-size: 20px; }
.calc-foot { margin: 0; color: var(--color-text-faint, var(--color-text-muted)); font-size: 12px; }
@media (max-width: 639px) {
  .calc-dl, .calc-grid { grid-template-columns: minmax(0, 1fr); }
  .calc-in { grid-template-columns: repeat(2, minmax(0, 1fr)); column-gap: 10px; }
  .calc-in .calc-lbl { grid-column: 1 / -1; }
  .calc-field-l { min-height: 2.6em; display: flex; align-items: flex-end; line-height: 1.3; }
  .calc-body { padding: 12px; }
}
`;
