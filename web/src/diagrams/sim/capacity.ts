/**
 * Fleet sizing (topic 2, "N plus one redundancy and capacity planning"):
 * serving servers = ceil(peak / (per-server rate × target utilization)), plus
 * spares; Little's Law concurrency L = λ × W and instances = ceil(L / limit).
 * Pure: shared by the build renderer and the client.
 */
export function servers(peak: number, perServer: number, target: number, spares: number): { serving: number; total: number; perPlanned: number } {
  const perPlanned = perServer * target;
  const serving = perPlanned > 0 ? Math.ceil(peak / perPlanned - 1e-9) : 0;
  return { serving, total: serving + spares, perPlanned };
}

export function concurrency(rps: number, latencyMs: number, limit: number): { inFlight: number; instances: number } {
  const inFlight = (rps * latencyMs) / 1000;
  return { inFlight, instances: limit > 0 ? Math.ceil(inFlight / limit - 1e-9) : 0 };
}
