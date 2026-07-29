import { Controller, Get, Inject } from "@nestjs/common";
import { Client, AccountId, PrivateKey } from "@x402/hedera";
import { HederaAdapter } from "@x500/shared";
import { MetricsService } from "./metrics.service.js";

@Controller()
export class HealthController {
  constructor(@Inject(MetricsService) private readonly metrics: MetricsService) {}

  @Get("health")
  async health() {
    const accountId = process.env.X500_SETTLER_ACCOUNT_ID?.trim();
    const key = process.env.HEDERA_SETTLER_PRIVATE_KEY?.trim();
    const minTinybars = BigInt(
      process.env.SETTLER_MIN_HBAR_TINYBARS?.replace(/_/g, "") ?? "50000000",
    );

    let balanceTinybars: string | null = null;
    let lowWatermark = false;
    if (accountId && key) {
      const client = Client.forTestnet();
      client.setOperator(
        AccountId.fromString(accountId),
        PrivateKey.fromStringECDSA(key),
      );
      try {
        const adapter = new HederaAdapter({ client });
        const bal = await adapter.getNativeHbarBalance(accountId);
        balanceTinybars = bal.toString();
        lowWatermark = bal < minTinybars;
      } finally {
        client.close();
      }
    }

    return {
      ok: true,
      service: "settler",
      network: process.env.HEDERA_NETWORK ?? null,
      settlerAccountId: accountId ?? null,
      balanceTinybars,
      minTinybars: minTinybars.toString(),
      lowWatermark,
      metrics: this.metrics.snapshot(),
    };
  }

  @Get("metrics")
  metricsGet() {
    return this.metrics.snapshot();
  }
}
