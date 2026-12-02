import { afterEach, describe, it, expect, vi } from "vitest";
import { chunkMessage, sendTelegram } from "../src/notify/telegram";

describe("chunkMessage", () => {
  it("returns a single chunk when under the limit", () => {
    expect(chunkMessage("hello", 4000)).toEqual(["hello"]);
  });

  it("keeps every chunk within the limit", () => {
    const para = "x".repeat(300);
    const text = Array.from({ length: 50 }, () => para).join("\n\n");
    const chunks = chunkMessage(text, 1000);
    expect(chunks.length).toBeGreaterThan(1);
    for (const c of chunks) expect(c.length).toBeLessThanOrEqual(1000);
  });

  it("splits on paragraph boundaries so entries stay intact", () => {
    const entries = ["<b>A</b>: role", "<b>B</b>: role", "<b>C</b>: role"];
    const text = entries.join("\n\n");
    const chunks = chunkMessage(text, 20);
    // No <b> tag is broken across a chunk boundary.
    for (const c of chunks) {
      expect((c.match(/<b>/g) ?? []).length).toBe((c.match(/<\/b>/g) ?? []).length);
    }
    expect(chunks.join("\n\n")).toContain("<b>C</b>: role");
  });

  it("hard-splits a single oversized line as a last resort", () => {
    const long = "y".repeat(50);
    const chunks = chunkMessage(long, 20);
    expect(chunks.every((c) => c.length <= 20)).toBe(true);
    expect(chunks.join("")).toBe(long);
  });
});

describe("sendTelegram", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("reports false when not configured, without calling the API", async () => {
    vi.stubEnv("TELEGRAM_BOT_TOKEN", "");
    vi.stubEnv("TELEGRAM_CHAT_ID", "");
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(await sendTelegram("hi")).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("reports whether every part was accepted", async () => {
    vi.stubEnv("TELEGRAM_BOT_TOKEN", "tok");
    vi.stubEnv("TELEGRAM_CHAT_ID", "chat");
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 200 })));
    expect(await sendTelegram("hi")).toBe(true);
    vi.stubGlobal("fetch", vi.fn(async () => new Response("bad", { status: 400 })));
    expect(await sendTelegram("hi")).toBe(false);
  });
});
