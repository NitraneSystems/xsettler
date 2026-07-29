import { describe, expect, it } from "vitest";
import { HederaAdapter } from "./hedera-adapter.js";
import { Phase2RequiredError } from "./types.js";

describe("HederaAdapter", () => {
  it("throws Phase2RequiredError when deployments file is missing", async () => {
    const adapter = new HederaAdapter({
      client: {
        close: () => {},
      } as never,
      deploymentsPath: "/__x500_missing_deployments.json",
    });
    await expect(adapter.readEndpointConfigs()).rejects.toBeInstanceOf(
      Phase2RequiredError,
    );
    await expect(adapter.getEndpoint("dummy")).rejects.toBeInstanceOf(
      Phase2RequiredError,
    );
    await expect(
      adapter.submitSettleBatch({ slug: "dummy", calls: [] }),
    ).rejects.toBeInstanceOf(Phase2RequiredError);
  });
});
