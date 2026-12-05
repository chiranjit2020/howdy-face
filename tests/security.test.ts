import { describe, expect, it, vi } from "vitest";
import { AccessToken, WebhookReceiver } from "livekit-server-sdk";

vi.mock("server-only", () => ({}));

const { buildCsp } = await import("@/lib/csp");

describe("content security policy", () => {
  const prod = buildCsp({ nonce: "abc123", livekitUrl: "wss://howdy-face-x.livekit.cloud", host: "face.example.com", dev: false });

  it("only runs scripts that carry this request's nonce", () => {
    const script = prod.split("; ").find((d) => d.startsWith("script-src"))!;
    expect(script).toContain("'nonce-abc123'");
    expect(script).not.toContain("'unsafe-inline'");
    expect(script).not.toContain("'unsafe-eval'");
  });

  it("allows connections only to this site and LiveKit Cloud", () => {
    const connect = prod.split("; ").find((d) => d.startsWith("connect-src"))!;
    expect(connect).toBe("connect-src 'self' wss://*.livekit.cloud https://*.livekit.cloud");
  });

  it("forbids framing, plugins and base-tag tricks", () => {
    expect(prod).toContain("frame-ancestors 'none'");
    expect(prod).toContain("object-src 'none'");
    expect(prod).toContain("base-uri 'self'");
  });

  it("uses the page's own host for signaling on the LAN", () => {
    const lan = buildCsp({ nonce: "n", host: "192.168.0.5:3443", dev: false });
    expect(lan).toContain("connect-src 'self' wss://192.168.0.5:3443");
  });
});

describe("LiveKit webhook signature", () => {
  // The route uses WebhookReceiver; this pins the behaviour we rely on.
  const key = "test-key";
  const secret = "s".repeat(40);
  const body = JSON.stringify({ event: "room_finished", room: { name: "A".repeat(22) } });

  async function signed(payload: string, signingSecret: string) {
    const at = new AccessToken(key, signingSecret);
    at.sha256 = await sha256b64(payload);
    return at.toJwt();
  }

  async function sha256b64(s: string) {
    const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
    return Buffer.from(d).toString("base64");
  }

  it("accepts a correctly signed event", async () => {
    const ev = await new WebhookReceiver(key, secret).receive(body, await signed(body, secret));
    expect(ev.event).toBe("room_finished");
  });

  it("rejects an event signed with another secret", async () => {
    await expect(new WebhookReceiver(key, secret).receive(body, await signed(body, "x".repeat(40)))).rejects.toThrow();
  });

  it("rejects a body changed after signing", async () => {
    const auth = await signed(body, secret);
    const tampered = body.replace("A".repeat(22), "B".repeat(22));
    await expect(new WebhookReceiver(key, secret).receive(tampered, auth)).rejects.toThrow();
  });

  it("rejects a missing signature", async () => {
    await expect(new WebhookReceiver(key, secret).receive(body, undefined)).rejects.toThrow();
  });
});
