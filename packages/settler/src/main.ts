import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import { AppModule } from "./app.module.js";

function assertBootEnv(): void {
  if (process.env.HEDERA_NETWORK?.trim() !== "hedera:testnet") {
    throw new Error(
      `Settler refuses boot: HEDERA_NETWORK must be hedera:testnet (got ${JSON.stringify(process.env.HEDERA_NETWORK)})`,
    );
  }
  for (const k of [
    "SUPABASE_URL",
    "SUPABASE_SERVICE_ROLE_KEY",
    "INDEXER_URL",
    "INDEXER_PUSH_SECRET",
    "X500_SETTLER_ACCOUNT_ID",
    "HEDERA_SETTLER_PRIVATE_KEY",
  ] as const) {
    if (!process.env[k]?.trim()) {
      throw new Error(`Settler refuses boot: missing ${k}`);
    }
  }
}

async function bootstrap(): Promise<void> {
  assertBootEnv();
  const app = await NestFactory.create(AppModule, {
    logger: ["error", "warn", "log"],
  });
  const port = Number(process.env.SETTLER_PORT ?? process.env.PORT ?? 8789);
  await app.listen(port);
  console.log(`[settler] listening on :${port}`);
}

bootstrap().catch((err) => {
  console.error("[settler] fatal", err);
  process.exit(1);
});
