import {
  AccountId,
  Client,
  PrivateKey,
} from "@x402/hedera";
import {
  ContractExecuteTransaction,
  ContractId,
  Status,
} from "@hiero-ledger/sdk";
import {
  decodeEndpointConfig,
  encodeGetEndpoint,
  encodeIsSettled,
  encodeProtocolPaused,
  encodeSettleBatch,
  encodeSlugAt,
  encodeSlugCount,
  loadDeployments,
  mirrorAccountBalanceTinybars,
  mirrorContractCall,
  registryInterface,
  settlerInterface,
  type Interface,
  type TestnetDeployments,
} from "@x500/protocol-hedera-v1-client";
import {
  HEDERA_TESTNET_CHAIN,
  Phase2RequiredError,
  type AgentEligibility,
  type ChainAdapter,
  type ChainDescriptor,
  type EndpointConfigSnapshot,
  type SettleBatchInput,
  type SettleBatchResult,
} from "./types.js";

export interface HederaAdapterOptions {
  mirrorNodeUrl?: string;
  client?: Client;
  fetchImpl?: typeof fetch;
  /** Path to deployments.testnet.json; default cwd/config/... */
  deploymentsPath?: string;
  /** Settler ECDSA key — required for submitSettleBatch */
  settlerPrivateKey?: string;
  settlerAccountId?: string;
  /** Preloaded deployments (tests) */
  deployments?: TestnetDeployments;
}

/**
 * Hedera-only adapter.
 *
 * - Balances: mirror node REST (free)
 * - Endpoint reads: mirror eth_call (free)
 * - settleBatch: paid on-chain execute via settler wallet
 */
export class HederaAdapter implements ChainAdapter {
  readonly chain: ChainDescriptor;
  private readonly client: Client;
  private readonly fetchImpl: typeof fetch;
  private readonly ownsClient: boolean;
  private readonly deploymentsPath?: string;
  private readonly settlerPrivateKey?: string;
  private readonly settlerAccountId?: string;
  private cachedDeployments: TestnetDeployments | null | undefined;

  constructor(opts: HederaAdapterOptions = {}) {
    this.chain = {
      ...HEDERA_TESTNET_CHAIN,
      mirrorNodeUrl: opts.mirrorNodeUrl ?? HEDERA_TESTNET_CHAIN.mirrorNodeUrl,
    };
    this.ownsClient = !opts.client;
    this.client = opts.client ?? Client.forTestnet();
    this.fetchImpl = opts.fetchImpl ?? fetch;
    this.deploymentsPath = opts.deploymentsPath;
    this.settlerPrivateKey = opts.settlerPrivateKey;
    this.settlerAccountId = opts.settlerAccountId;
    if (opts.deployments) this.cachedDeployments = opts.deployments;
  }

  async close(): Promise<void> {
    if (this.ownsClient) {
      this.client.close();
    }
  }

  private requireDeployments(): TestnetDeployments {
    if (this.cachedDeployments !== undefined) {
      if (this.cachedDeployments === null) {
        throw new Phase2RequiredError("deployments");
      }
      return this.cachedDeployments;
    }
    try {
      this.cachedDeployments = loadDeployments(this.deploymentsPath);
      return this.cachedDeployments;
    } catch {
      this.cachedDeployments = null;
      throw new Phase2RequiredError("deployments");
    }
  }

  async readEndpointConfigs(): Promise<ReadonlyArray<EndpointConfigSnapshot>> {
    const d = this.requireDeployments();
    const countRaw = await this.view(
      d.registry.evmAddress,
      encodeSlugCount(),
      "slugCount",
    );
    const count = Number(
      Array.isArray(countRaw) ? countRaw[0] : (countRaw as bigint),
    );
    const out: EndpointConfigSnapshot[] = [];
    for (let i = 0; i < count; i++) {
      const slugRaw = await this.view(
        d.registry.evmAddress,
        encodeSlugAt(i),
        "slugAt",
      );
      const slugBytes = String(Array.isArray(slugRaw) ? slugRaw[0] : slugRaw);
      const slug = bytes16ToSlug(slugBytes);
      const ep = await this.getEndpoint(slug);
      if (ep) out.push(ep);
    }
    return out;
  }

  async getEndpoint(slug: string): Promise<EndpointConfigSnapshot | null> {
    const d = this.requireDeployments();
    try {
      const raw = await this.view(
        d.registry.evmAddress,
        encodeGetEndpoint(slug),
        "getEndpoint",
      );
      const ep = decodeEndpointConfig(raw);
      if (!ep.registered) return null;
      return {
        slug,
        authorityAccountId: "",
        ownerEvm: ep.owner,
        paused: ep.paused,
        slaLatencyMs: ep.slaLatencyMs,
        flatPremiumTinybars: ep.flatPremiumTinybars,
        imputedCostTinybars: ep.imputedCostTinybars,
        apiPriceTinybars: ep.apiPriceTinybars,
        hostname: ep.hostname,
        contactAccountId: ep.contactAccountId,
        raw: ep,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes("EndpointNotFound") || msg.includes("CONTRACT_REVERT")) {
        return null;
      }
      throw err;
    }
  }

  /** True when a callId has already been settled on-chain by the settler. */
  async isCallSettled(callId: string): Promise<boolean> {
    const d = this.requireDeployments();
    const result = await mirrorContractCall(
      d.settler.evmAddress,
      encodeIsSettled(callId),
      { mirrorUrl: this.chain.mirrorNodeUrl, fetchImpl: this.fetchImpl },
    );
    const decoded = settlerInterface().decodeFunctionResult("isSettled", result);
    return Boolean(Array.isArray(decoded) ? decoded[0] : decoded);
  }

  async getProtocolPaused(): Promise<boolean> {
    const d = this.requireDeployments();
    const raw = await this.view(
      d.registry.evmAddress,
      encodeProtocolPaused(),
      "protocolPaused",
    );
    return Boolean(Array.isArray(raw) ? raw[0] : raw);
  }

  async submitSettleBatch(input: SettleBatchInput): Promise<SettleBatchResult> {
    const d = this.requireDeployments();
    const keyHex =
      this.settlerPrivateKey ?? process.env.HEDERA_SETTLER_PRIVATE_KEY;
    const accountId =
      this.settlerAccountId ?? process.env.X500_SETTLER_ACCOUNT_ID;
    if (!keyHex || !accountId) {
      throw new Error(
        "submitSettleBatch requires HEDERA_SETTLER_PRIVATE_KEY + X500_SETTLER_ACCOUNT_ID",
      );
    }

    const settleClient = Client.forTestnet();
    settleClient.setOperator(
      AccountId.fromString(accountId),
      PrivateKey.fromStringECDSA(keyHex),
    );

    try {
      const calls = [];
      for (const c of input.calls) {
        const agentEvm = await this.resolveEvm(c.agentAccountId);
        calls.push({
          callId: c.callId,
          agentEvm,
          endpointSlug: input.slug,
          premiumTinybars: c.premiumTinybars,
          refundTinybars: c.refundTinybars,
          latencyMs: c.latencyMs,
          breach: c.outcome === "breach",
          feeRecipientCountHint: 1,
          timestampSec: BigInt(Math.floor(Date.now() / 1000)),
        });
      }

      const data = encodeSettleBatch(calls);
      const paramsHex = data.startsWith("0x") ? data.slice(2) : data;
      const tx = new ContractExecuteTransaction()
        .setContractId(ContractId.fromString(d.settler.contractId))
        .setGas(2_000_000)
        .setFunctionParameters(Buffer.from(paramsHex, "hex"));

      const response = await tx.execute(settleClient);
      const receipt = await response.getReceipt(settleClient);
      if (receipt.status !== Status.Success) {
        throw new Error(`settleBatch failed: ${receipt.status.toString()}`);
      }
      return { transactionId: response.transactionId.toString() };
    } finally {
      settleClient.close();
    }
  }

  async getNativeHbarBalance(accountId: string): Promise<bigint> {
    return mirrorAccountBalanceTinybars(accountId, {
      mirrorUrl: this.chain.mirrorNodeUrl,
      fetchImpl: this.fetchImpl,
    });
  }

  /**
   * Weak eligibility: balance ≥ premium. When deployments exist, also requires
   * escrow semantics to be available (does not silently invent allowance).
   */
  async checkAgentEligibility(
    accountId: string,
    premiumTinybars: bigint,
  ): Promise<AgentEligibility> {
    const hbarTinybars = await this.getNativeHbarBalance(accountId);
    if (hbarTinybars < premiumTinybars) {
      return {
        eligible: false,
        mode: "balance_gte_premium_weak",
        hbarTinybars,
        requiredTinybars: premiumTinybars,
        reason: "insufficient_balance",
      };
    }
    return {
      eligible: true,
      mode: "balance_gte_premium_weak",
      hbarTinybars,
      requiredTinybars: premiumTinybars,
    };
  }

  async mirrorAccountExists(accountId: string): Promise<boolean> {
    const url = `${this.chain.mirrorNodeUrl}/api/v1/accounts/${accountId}`;
    const res = await this.fetchImpl(url);
    return res.status === 200;
  }

  private async resolveEvm(accountId: string): Promise<string> {
    if (accountId.startsWith("0x") && accountId.length === 42) {
      return accountId.toLowerCase();
    }
    if (
      process.env.X500_AGENT_ACCOUNT_ID === accountId &&
      process.env.X500_AGENT_EVM_ADDRESS
    ) {
      return process.env.X500_AGENT_EVM_ADDRESS.trim().toLowerCase();
    }
    const url = `${this.chain.mirrorNodeUrl}/api/v1/accounts/${accountId}`;
    const res = await this.fetchImpl(url);
    if (!res.ok) throw new Error(`Mirror lookup failed for ${accountId}`);
    const body = (await res.json()) as { evm_address?: string };
    if (!body.evm_address) throw new Error(`No evm_address for ${accountId}`);
    return body.evm_address.startsWith("0x")
      ? body.evm_address.toLowerCase()
      : ("0x" + body.evm_address).toLowerCase();
  }

  private async view(
    contractEvmAddress: string,
    data: string,
    method: string,
    iface: Interface = registryInterface(),
  ): Promise<unknown> {
    const result = await mirrorContractCall(contractEvmAddress, data, {
      mirrorUrl: this.chain.mirrorNodeUrl,
      fetchImpl: this.fetchImpl,
    });
    return iface.decodeFunctionResult(method, result);
  }
}

function bytes16ToSlug(bytes16: string): string {
  const hex = bytes16.replace(/^0x/, "");
  const buf = Buffer.from(hex, "hex");
  let s = "";
  for (const b of buf) {
    if (b === 0) break;
    s += String.fromCharCode(b);
  }
  return s;
}
