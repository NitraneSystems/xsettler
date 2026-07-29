import { Injectable, OnModuleDestroy } from "@nestjs/common";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import WebSocket from "ws";
import type { SettleJobsClient } from "@x500/db";

@Injectable()
export class SupabaseService implements OnModuleDestroy {
  readonly client: SettleJobsClient;
  readonly raw: SupabaseClient;

  constructor() {
    const url = process.env.SUPABASE_URL?.trim();
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
    if (!url || !key) {
      throw new Error(
        "SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required for settler",
      );
    }
    this.raw = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false },
      realtime: {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        transport: WebSocket as any,
      },
    });
    this.client = this.raw as unknown as SettleJobsClient;
  }

  onModuleDestroy(): void {
    // no-op
  }
}
