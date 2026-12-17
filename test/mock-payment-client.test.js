import test from "node:test";
import assert from "node:assert/strict";
import { pay } from "../public/js/api.js";

test("mock checkout accepts only the documented approval and decline codes", async () => {
  const originalFetch = globalThis.fetch;
  const requests = [];
  globalThis.fetch = async (url, options) => {
    requests.push({ url, options });
    return {
      ok: true,
      json: async () => ({ payment: { status: "succeeded" } }),
    };
  };

  try {
    await pay("ET-APPROVE", { cardCode: "4242" });
    await pay("ET-DECLINE", { cardCode: "4000" });

    assert.deepEqual(requests.map(({ options }) => JSON.parse(options.body)), [
      { decline: false },
      { decline: true },
    ]);
    assert.ok(requests.every(({ options }) => !options.body.includes("cardCode")));

    for (const cardCode of ["1234", "0000", "4001", "123", "42420", "abcd", ""]) {
      await assert.rejects(
        pay("ET-INVALID", { cardCode }),
        (error) => error.error.code === "INVALID_CARD_CODE",
      );
    }
    assert.equal(requests.length, 2);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
