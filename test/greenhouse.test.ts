import { afterEach, describe, it, expect, vi } from "vitest";
import { fetchGreenhouseDetail, normalizeGreenhouse } from "../src/adapters/greenhouse";
import { type CompanySource } from "../src/types";
import { BlockedError } from "../src/polite";

const gl: CompanySource = { name: "GitLab", ats: "greenhouse", ghToken: "gitlab" };

describe("normalizeGreenhouse", () => {
  it("maps board jobs to postings with a detail API url", () => {
    const out = normalizeGreenhouse(gl, {
      jobs: [
        {
          id: 123,
          title: "Data Analyst",
          location: { name: "Remote, US" },
          absolute_url: "https://boards.greenhouse.io/gitlab/jobs/123",
          updated_at: "2026-06-01T12:00:00Z",
        },
      ],
    });
    expect(out[0]).toEqual({
      id: "123",
      company: "GitLab",
      title: "Data Analyst",
      location: "Remote, US",
      url: "https://boards.greenhouse.io/gitlab/jobs/123",
      postedOn: "2026-06-01",
      detailApi: "https://boards-api.greenhouse.io/v1/boards/gitlab/jobs/123",
    });
  });
  it("handles an empty board", () => {
    expect(normalizeGreenhouse(gl, {})).toEqual([]);
  });
});

describe("fetchGreenhouseDetail under a rate limit", () => {
  afterEach(() => vi.unstubAllGlobals());
  const api = "https://boards-api.greenhouse.io/v1/boards/gitlab/jobs/42";

  it("waits out a 429 and returns the retry's detail", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response("", { status: 429, headers: { "retry-after": "0" } }))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ content: "&lt;p&gt;We sponsor visas.&lt;/p&gt;", location: { name: "Remote" } }), {
          status: 200,
        }),
      );
    vi.stubGlobal("fetch", fetchMock);
    const detail = await fetchGreenhouseDetail(api);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(detail).toEqual({ description: "We sponsor visas.", locations: ["Remote"] });
  });

  it("calls a Cloudflare challenge blocked, and does not retry it", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response("<html>", { status: 403, headers: { "cf-mitigated": "challenge" } }));
    vi.stubGlobal("fetch", fetchMock);
    await expect(fetchGreenhouseDetail(api)).rejects.toBeInstanceOf(BlockedError);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("throws the old error once the retries are spent", async () => {
    vi.stubGlobal("fetch", vi.fn().mockImplementation(async () => new Response("", { status: 429, headers: { "retry-after": "0" } })));
    await expect(fetchGreenhouseDetail(api)).rejects.toThrow("Greenhouse detail HTTP 429");
  });
});
