/**
 * @x500/protocol-hedera-v1-client — ABIs, deployments loader, encode helpers.
 */
import { readFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Interface, hexlify, id, type InterfaceAbi } from "ethers";

export const PACKAGE_NAME = "@x500/protocol-hedera-v1-client" as const;
export const HEDERA_TESTNET = "hedera:testnet" as const;

/** keccak256("SETTLER_ROLE") */
export const SETTLER_ROLE = id("SETTLER_ROLE");

const __dirname = dirname(fileURLToPath(import.meta.url));

function loadArtifact(name: string): { abi: InterfaceAbi; bytecode: string } {
  const p = join(__dirname, "..", "abis", `${name}.json`);
  if (!existsSync(p)) {
    throw new Error(`Missing ABI ${p} — run pnpm --filter @x500/protocol-hedera-v1 compile`);
  }
  return JSON.parse(readFileSync(p, "utf8")) as { abi: InterfaceAbi; bytecode: string };
}

export function registryInterface(): Interface {
  return new Interface(loadArtifact("X500Registry").abi);
}
export function poolInterface(): Interface {
  return new Interface(loadArtifact("X500Pool").abi);
}
export function settlerInterface(): Interface {
  return new Interface(loadArtifact("X500Settler").abi);
}

export function getBytecode(name: "X500Registry" | "X500Pool" | "X500Settler"): string {
  const j = loadArtifact(name);
  if (!j.bytecode || j.bytecode === "0x") {
    throw new Error(`Missing bytecode for ${name}`);
  }
  return j.bytecode;
}

export interface DeployedContract {
  contractId: string;
  evmAddress: string;
}

export interface TestnetDeployments {
  network: typeof HEDERA_TESTNET;
  deployedAt?: string;
  authorityEvm: string;
  registry: DeployedContract;
  pool: DeployedContract;
  settler: DeployedContract;
}

export function loadDeployments(
  path = join(process.cwd(), "config", "deployments.testnet.json"),
): TestnetDeployments {
  if (!existsSync(path)) {
    throw new Error(`Missing deployments file ${path}. Run pnpm protocol:deploy first.`);
  }
  const d = JSON.parse(readFileSync(path, "utf8")) as TestnetDeployments;
  if (d.network !== HEDERA_TESTNET) {
    throw new Error(`deployments.network must be ${HEDERA_TESTNET}, got ${d.network}`);
  }
  return d;
}

/** Encode a UTF-8 slug into bytes16 (right-padded with zeros). */
export function encodeSlug(slug: string): string {
  if (slug.length === 0 || slug.length > 16) {
    throw new Error(`slug must be 1–16 chars, got "${slug}"`);
  }
  const buf = Buffer.alloc(16, 0);
  Buffer.from(slug, "utf8").copy(buf);
  return hexlify(buf);
}

/** UUID or hex string → bytes16 (first 16 bytes). */
export function encodeCallId(callId: string): string {
  const cleaned = callId.replace(/-/g, "").replace(/^0x/, "");
  const hex = cleaned.padEnd(32, "0").slice(0, 32);
  return "0x" + hex;
}

export interface FeeRecipientInput {
  destination: string;
  bps: number;
}

export interface SettleBatchCallInput {
  callId: string;
  agentEvm: string;
  endpointSlug: string;
  premiumTinybars: bigint;
  refundTinybars: bigint;
  latencyMs: number;
  breach: boolean;
  feeRecipientCountHint: number;
  timestampSec: bigint;
}

export interface DecodedEndpointConfig {
  registered: boolean;
  paused: boolean;
  owner: string;
  flatPremiumTinybars: bigint;
  percentBps: number;
  slaLatencyMs: number;
  imputedCostTinybars: bigint;
  apiPriceTinybars: bigint;
  feeRecipientCount: number;
  hostname: string;
  contactAccountId: string;
}

/** Normalize ethers decodeFunctionResult for getEndpoint (struct or [struct]). */
export function decodeEndpointConfig(raw: unknown): DecodedEndpointConfig {
  const pick = (obj: unknown, name: string, index: number): unknown => {
    if (obj == null || typeof obj !== "object") return undefined;
    const rec = obj as Record<string, unknown> & { length?: number };
    if (name in rec && rec[name] !== undefined) return rec[name];
    if (typeof rec.length === "number" && index < rec.length) {
      return (obj as unknown[])[index];
    }
    return undefined;
  };

  let ep: unknown = raw;
  if (
    ep &&
    typeof ep === "object" &&
    typeof (ep as { length?: number }).length === "number" &&
    (ep as { length: number }).length === 1
  ) {
    ep = (ep as unknown[])[0];
  }
  if (
    ep &&
    typeof ep === "object" &&
    typeof (ep as { toObject?: () => unknown }).toObject === "function"
  ) {
    try {
      ep = (ep as { toObject: () => unknown }).toObject();
    } catch {
      /* keep ep */
    }
  }

  const registered = pick(ep, "registered", 0);
  if (registered === undefined) {
    throw new Error("decodeEndpointConfig: unexpected getEndpoint decode shape");
  }

  return {
    registered: Boolean(registered),
    paused: Boolean(pick(ep, "paused", 1)),
    owner: String(pick(ep, "owner", 2) ?? ""),
    flatPremiumTinybars: BigInt(String(pick(ep, "flatPremiumTinybars", 3) ?? 0)),
    percentBps: Number(pick(ep, "percentBps", 4) ?? 0),
    slaLatencyMs: Number(pick(ep, "slaLatencyMs", 5) ?? 0),
    imputedCostTinybars: BigInt(String(pick(ep, "imputedCostTinybars", 6) ?? 0)),
    apiPriceTinybars: BigInt(String(pick(ep, "apiPriceTinybars", 7) ?? 0)),
    feeRecipientCount: Number(pick(ep, "feeRecipientCount", 8) ?? 0),
    hostname: String(pick(ep, "hostname", 9) ?? ""),
    contactAccountId: String(pick(ep, "contactAccountId", 10) ?? ""),
  };
}

export function encodeRegisterEndpoint(params: {
  slug: string;
  hostname: string;
  apiPriceTinybars: bigint;
  contactAccountId: string;
  slaLatencyMs?: number;
}): string {
  return registryInterface().encodeFunctionData("registerEndpoint", [
    encodeSlug(params.slug),
    params.hostname,
    params.apiPriceTinybars,
    params.contactAccountId,
    params.slaLatencyMs ?? 0,
  ]);
}

export function encodeSetEndpointSla(slug: string, slaLatencyMs: number): string {
  return registryInterface().encodeFunctionData("setEndpointSla", [
    encodeSlug(slug),
    slaLatencyMs,
  ]);
}

export function encodeUpdateEndpoint(params: {
  slug: string;
  hostname: string;
  apiPriceTinybars: bigint;
  contactAccountId: string;
}): string {
  return registryInterface().encodeFunctionData("updateEndpoint", [
    encodeSlug(params.slug),
    params.hostname,
    params.apiPriceTinybars,
    params.contactAccountId,
  ]);
}

export function encodeTopUp(slug: string): string {
  return poolInterface().encodeFunctionData("topUp", [encodeSlug(slug)]);
}

export function encodeDepositEscrow(): string {
  return poolInterface().encodeFunctionData("depositEscrow", []);
}

export function encodeSettleBatch(calls: SettleBatchCallInput[]): string {
  const events = calls.map((c) => ({
    callId: encodeCallId(c.callId),
    agent: c.agentEvm,
    endpointSlug: encodeSlug(c.endpointSlug),
    premium: c.premiumTinybars,
    refund: c.refundTinybars,
    latencyMs: c.latencyMs,
    breach: c.breach,
    feeRecipientCountHint: c.feeRecipientCountHint,
    timestamp: c.timestampSec,
  }));
  return settlerInterface().encodeFunctionData("settleBatch", [events]);
}

export function encodeGetEndpoint(slug: string): string {
  return registryInterface().encodeFunctionData("getEndpoint", [encodeSlug(slug)]);
}

export function encodeEscrowOf(agentEvm: string): string {
  return poolInterface().encodeFunctionData("escrowOf", [agentEvm]);
}

export function encodeBalanceOf(slug: string): string {
  return poolInterface().encodeFunctionData("balanceOf", [encodeSlug(slug)]);
}

export function encodeSlugCount(): string {
  return registryInterface().encodeFunctionData("slugCount", []);
}

export function encodeSlugAt(index: number): string {
  return registryInterface().encodeFunctionData("slugAt", [index]);
}

export function encodeGrantRole(role: string, account: string): string {
  return registryInterface().encodeFunctionData("grantRole", [role, account]);
}

export function encodeIsSettled(callId: string): string {
  return settlerInterface().encodeFunctionData("isSettled", [encodeCallId(callId)]);
}

export function encodeProtocolPaused(): string {
  return registryInterface().encodeFunctionData("protocolPaused", []);
}

export function encodeSetProtocolPaused(paused: boolean): string {
  return registryInterface().encodeFunctionData("setProtocolPaused", [paused]);
}

export function encodeSetEndpointPaused(slug: string, paused: boolean): string {
  return registryInterface().encodeFunctionData("setEndpointPaused", [
    encodeSlug(slug),
    paused,
  ]);
}

export { Interface };
export {
  mirrorBaseUrl,
  mirrorContractCall,
  mirrorAccountBalanceTinybars,
} from "./mirror-call.js";
