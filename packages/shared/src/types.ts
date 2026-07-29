/** Hedera-only VM family for x500 V1. */
export type ChainVm = "hedera";

export const HEDERA_TESTNET = "hedera:testnet" as const;
export const HBAR_ASSET_ID = "0.0.0" as const;

export interface ChainDescriptor {
  vm: ChainVm;
  network: typeof HEDERA_TESTNET;
  hbarAssetId: typeof HBAR_ASSET_ID;
  /** Tinybars per whole HBAR (10^8). */
  hbarDecimals: 8;
  mirrorNodeUrl: string;
}

export const HEDERA_TESTNET_CHAIN: ChainDescriptor = {
  vm: "hedera",
  network: HEDERA_TESTNET,
  hbarAssetId: HBAR_ASSET_ID,
  hbarDecimals: 8,
  mirrorNodeUrl: "https://testnet.mirrornode.hedera.com",
};

export class Phase2RequiredError extends Error {
  readonly code = "PHASE2_REQUIRED" as const;
  constructor(method: string) {
    super(
      `Phase2RequiredError: ${method} requires on-chain Registry/Pool/Settler (Phase 2). Not available yet.`,
    );
    this.name = "Phase2RequiredError";
  }
}

export interface EndpointConfigSnapshot {
  slug: string;
  authorityAccountId: string;
  ownerEvm: string;
  paused: boolean;
  slaLatencyMs: number;
  flatPremiumTinybars: bigint;
  imputedCostTinybars: bigint;
  apiPriceTinybars: bigint;
  hostname: string;
  contactAccountId: string;
  raw: unknown;
}

export interface SettleBatchCall {
  callId: string;
  agentAccountId: string;
  premiumTinybars: bigint;
  refundTinybars: bigint;
  outcome: "ok" | "breach";
  latencyMs: number;
}

export interface SettleBatchInput {
  slug: string;
  calls: ReadonlyArray<SettleBatchCall>;
}

export interface SettleBatchResult {
  transactionId: string;
}

export interface AgentEligibility {
  eligible: boolean;
  /** Weak V1: balance ≥ premium only (prepaid escrow is operator-side). */
  mode: "balance_gte_premium_weak";
  hbarTinybars: bigint;
  requiredTinybars: bigint;
  reason?: string;
}

export interface ChainAdapter {
  readonly chain: ChainDescriptor;
  readEndpointConfigs(): Promise<ReadonlyArray<EndpointConfigSnapshot>>;
  getEndpoint(slug: string): Promise<EndpointConfigSnapshot | null>;
  getProtocolPaused(): Promise<boolean>;
  isCallSettled(callId: string): Promise<boolean>;
  submitSettleBatch(input: SettleBatchInput): Promise<SettleBatchResult>;
  getNativeHbarBalance(accountId: string): Promise<bigint>;
  checkAgentEligibility(
    accountId: string,
    premiumTinybars: bigint,
  ): Promise<AgentEligibility>;
}
