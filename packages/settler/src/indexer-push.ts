import type { SettlementEvent } from "@x500/wrap";

export interface IndexerPushBody {
  callId: string;
  agentAccountId: string;
  endpointSlug: string;
  outcome: string;
  latencyMs: number;
  premiumTinybars: string;
  refundTinybars: string;
  breach: boolean;
  status: string;
  settlementTxId: string;
  network: string;
  asset: string;
}

export async function pushIndexerEvent(opts: {
  indexerUrl: string;
  pushSecret: string;
  body: IndexerPushBody;
  fetchImpl?: typeof fetch;
  retries?: number;
}): Promise<void> {
  const fetchImpl = opts.fetchImpl ?? fetch;
  const base = opts.indexerUrl.replace(/\/$/, "");
  const retries = opts.retries ?? 3;
  let lastErr: Error | null = null;
  for (let i = 0; i < retries; i++) {
    try {
      const res = await fetchImpl(`${base}/events`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-indexer-push-secret": opts.pushSecret,
        },
        body: JSON.stringify(opts.body),
      });
      const text = await res.text();
      if (!res.ok) {
        throw new Error(`indexer HTTP ${res.status}: ${text.slice(0, 200)}`);
      }
      let parsed: { ok?: boolean; error?: string } = {};
      try {
        parsed = JSON.parse(text) as { ok?: boolean; error?: string };
      } catch {
        /* empty */
      }
      if (parsed.ok === false) {
        throw new Error(`indexer rejected: ${parsed.error ?? text}`);
      }
      return;
    } catch (err) {
      lastErr = err instanceof Error ? err : new Error(String(err));
      await new Promise((r) => setTimeout(r, 250 * (i + 1)));
    }
  }
  throw lastErr ?? new Error("indexer push failed");
}

export function eventFromPayload(
  payload: Record<string, unknown>,
): Pick<
  SettlementEvent,
  | "callId"
  | "agentAccountId"
  | "endpointSlug"
  | "premiumTinybars"
  | "refundTinybars"
  | "latencyMs"
  | "outcome"
  | "network"
  | "asset"
> {
  const callId = String(payload.callId ?? "");
  const agentAccountId = String(payload.agentAccountId ?? "");
  const endpointSlug = String(payload.endpointSlug ?? "");
  if (!callId || !agentAccountId || !endpointSlug) {
    throw new Error("settle job payload missing callId/agentAccountId/endpointSlug");
  }
  const network = String(payload.network ?? "hedera:testnet");
  const asset = String(payload.asset ?? "0.0.0");
  if (network !== "hedera:testnet" || asset !== "0.0.0") {
    throw new Error(`settle job rejected network/asset: ${network}/${asset}`);
  }
  return {
    callId,
    agentAccountId,
    endpointSlug,
    premiumTinybars: String(payload.premiumTinybars ?? "0"),
    refundTinybars: String(payload.refundTinybars ?? "0"),
    latencyMs: Number(payload.latencyMs ?? 0),
    outcome: String(payload.outcome ?? "ok") as SettlementEvent["outcome"],
    network: "hedera:testnet",
    asset: "0.0.0",
  };
}
