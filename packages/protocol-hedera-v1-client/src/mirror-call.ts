/**
 * Free Hedera mirror-node contract reads (eth_call) and account balance lookups.
 * Replaces paid ContractCallQuery / AccountBalanceQuery for read-only paths.
 */

const DEFAULT_MIRROR = "https://testnet.mirrornode.hedera.com";

export function mirrorBaseUrl(): string {
  return (
    process.env.HEDERA_MIRROR_NODE_URL?.trim() || DEFAULT_MIRROR
  ).replace(/\/$/, "");
}

/** POST /api/v1/contracts/call — no HBAR cost. `to` is the contract EVM address. */
export async function mirrorContractCall(
  contractEvmAddress: string,
  calldata: string,
  opts?: { mirrorUrl?: string; fetchImpl?: typeof fetch },
): Promise<string> {
  const base = (opts?.mirrorUrl ?? mirrorBaseUrl()).replace(/\/$/, "");
  const fetchImpl = opts?.fetchImpl ?? fetch;
  const res = await fetchImpl(`${base}/api/v1/contracts/call`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      to: contractEvmAddress,
      data: calldata.startsWith("0x") ? calldata : `0x${calldata}`,
    }),
  });
  const body = await res.text();
  if (!res.ok) {
    throw new Error(`mirror contract call ${res.status}: ${body}`);
  }
  return (JSON.parse(body) as { result: string }).result;
}

/** GET /api/v1/accounts/{id} — no HBAR cost. Balance in tinybars. */
export async function mirrorAccountBalanceTinybars(
  accountId: string,
  opts?: { mirrorUrl?: string; fetchImpl?: typeof fetch },
): Promise<bigint> {
  const base = (opts?.mirrorUrl ?? mirrorBaseUrl()).replace(/\/$/, "");
  const fetchImpl = opts?.fetchImpl ?? fetch;
  const res = await fetchImpl(`${base}/api/v1/accounts/${accountId}`);
  if (!res.ok) {
    throw new Error(`mirror account ${accountId}: ${res.status}`);
  }
  const body = (await res.json()) as { balance?: { balance?: number | string } };
  return BigInt(body.balance?.balance ?? 0);
}
