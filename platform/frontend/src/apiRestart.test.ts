import { afterEach, describe, expect, it, vi } from "vitest";
import { request } from "./api";

/** 1.28.0: the interface while Aftertime is updated - reading waits for the API, a change is not repeated. */
const html = "<html><head><title>502 Bad Gateway</title></head><body><center><h1>502 Bad Gateway</h1></center></body></html>";
const reply = (status: number, body: string) => new Response(body, { status, headers: { "Content-Type": status === 200 ? "application/json" : "text/html" } });

describe("request while the API restarts", () => {
  afterEach(() => { vi.unstubAllGlobals(); });

  it("a reading request waits out 502 and returns the answer", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(reply(502, html))
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockResolvedValueOnce(reply(200, JSON.stringify({ ok: true })));
    vi.stubGlobal("fetch", fetchMock);
    await expect(request("/x")).resolves.toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledTimes(3);
  }, 15_000);

  it("a change is not repeated and the error is readable, not the HTML of the proxy", async () => {
    const fetchMock = vi.fn().mockResolvedValue(reply(502, html));
    vi.stubGlobal("fetch", fetchMock);
    const error = await request("/x", { method: "POST", body: "{}" }).catch((e: Error) => e);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String((error as Error).message)).toMatch(/оновлюється/);
    expect(String((error as Error).message)).not.toMatch(/<html/);
  });

  it("an HTML error page of another status is shortened", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(reply(500, html)));
    const error = await request("/x").catch((e: Error) => e);
    expect((error as Error).message).toBe("Помилка сервера 500");
  });
});
