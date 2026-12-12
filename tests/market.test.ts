import { afterEach, describe, expect, it, vi } from "vitest";
import { getLiquidityEvents } from "../lib/market";

/** Stubs fetch with one answer and records the URLs asked for. */
function answer(status: number, body: unknown) {
  const urls: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      urls.push(url);
      return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
    }),
  );
  return urls;
}

describe("getLiquidityEvents", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("asks for 50 a page, CoinGecko's most, and reads the events", async () => {
    vi.stubEnv("COINGECKO_API_KEY", "test-key");
    const urls = answer(200, {
      data: [
        {
          attributes: {
            kind: "remove",
            block_timestamp: "2026-10-31T00:25:46Z",
            tx_hash: "tx1",
            tx_from_address: "dev1",
            volume_in_usd: "130392.4",
          },
        },
      ],
    });
    const r = await getLiquidityEvents("PoolTrackedOne");
    expect(urls[0]).toContain("/pools/PoolTrackedOne/liquidity_events?per_page=50");
    expect(r?.data).toEqual([{ kind: "remove", at: "2026-10-31T00:25:46Z", txHash: "tx1", from: "dev1", usd: 130392.4 }]);
  });

  it("reads 'not tracked' as no events, so the certificate is still complete", async () => {
    vi.stubEnv("COINGECKO_API_KEY", "test-key");
    answer(400, { status: { error_code: 400, error_message: "Liquidity events are not tracked for this network or DEX." } });
    await expect(getLiquidityEvents("PoolOnOrca")).resolves.toBeNull();
  });

  it("still fails on any other error", async () => {
    vi.stubEnv("COINGECKO_API_KEY", "test-key");
    answer(400, { status: { error_code: 400, error_message: "Invalid per_page. must be an integer between 1 and 50 (inclusive)" } });
    await expect(getLiquidityEvents("PoolBadRequest")).rejects.toThrow(/Invalid per_page/);
  });
});
