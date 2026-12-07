import { describe, expect, it } from "vitest";
import { readCheckout } from "./pay";

const hash = (params: Record<string, string>) => `#${new URLSearchParams(params).toString()}`;
const good = {
  key: "rzp_live_abc",
  order: "order_123",
  amount: "177000",
  name: "Slice Three Gym",
  back: "gymmember://paid",
};

describe("readCheckout", () => {
  it("reads the order the member app sent", () => {
    expect(readCheckout(hash(good))).toEqual({
      key: "rzp_live_abc",
      orderId: "order_123",
      amountPaise: 177000,
      name: "Slice Three Gym",
      back: "gymmember://paid",
    });
  });

  it("only goes back into the app: Expo Go and local development, never another website", () => {
    expect(readCheckout(hash({ ...good, back: "exp://192.168.1.5:8081/--/paid" }))?.back).toBe(
      "exp://192.168.1.5:8081/--/paid",
    );
    expect(readCheckout(hash({ ...good, back: "http://localhost:8081/paid" }))?.back).toBe(
      "http://localhost:8081/paid",
    );
    for (const back of [
      "https://evil.example/paid",
      "javascript:alert(1)",
      "http://localhost.evil.example/paid",
      "//evil.example",
    ])
      expect(readCheckout(hash({ ...good, back }))?.back).toBeNull();
  });

  it("refuses anything that is not a whole order", () => {
    expect(readCheckout("")).toBeNull();
    expect(readCheckout(hash({ ...good, amount: "12.5" }))).toBeNull();
    expect(readCheckout(hash({ ...good, amount: "0" }))).toBeNull();
    expect(readCheckout(hash({ ...good, order: "" }))).toBeNull();
    expect(readCheckout(hash({ ...good, key: "not a key" }))).toBeNull();
  });
});
