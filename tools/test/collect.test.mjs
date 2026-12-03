import { describe, expect, it, vi } from "vitest";
import { fullNameFromUrl, probeHomepage, readmeLede, stripHtml } from "../collect-evidence.mjs";

/** A fake fetch that answers each call from a script, in order. */
const scripted = (...answers) => {
  const fn = vi.fn(async () => {
    const next = answers.shift();
    if (next instanceof Error) throw next;
    return { status: next, body: { cancel: async () => undefined } };
  });
  return fn;
};

describe("probeHomepage", () => {
  it("reports a 200 as live after one request", async () => {
    const f = scripted(200);
    expect(await probeHomepage("https://x.dev", f)).toBe("live");
    expect(f).toHaveBeenCalledTimes(1);
  });

  it("reports a 404 as down, having tried twice", async () => {
    const f = scripted(404, 404);
    expect(await probeHomepage("https://x.dev", f)).toBe("down");
    expect(f).toHaveBeenCalledTimes(2);
  });

  it("forgives a cold start: a timeout followed by a 200 is live", async () => {
    const f = scripted(new Error("timeout"), 200);
    expect(await probeHomepage("https://x.dev", f)).toBe("live");
  });

  it("reports a host that never answers as down", async () => {
    const f = scripted(new Error("ENOTFOUND"), new Error("ENOTFOUND"));
    expect(await probeHomepage("https://nowhere.invalid", f)).toBe("down");
  });

  it("counts a protected deployment answering 401 as live", async () => {
    expect(await probeHomepage("https://x.dev", scripted(401))).toBe("live");
  });

  it("asks with GET and follows redirects", async () => {
    const f = scripted(200);
    await probeHomepage("https://x.dev", f);
    expect(f.mock.calls[0][1]).toMatchObject({ method: "GET", redirect: "follow" });
  });
});

describe("fullNameFromUrl", () => {
  it("extracts owner/name from a repository URL", () => {
    expect(fullNameFromUrl("https://github.com/CODER7657/pramana")).toBe("CODER7657/pramana");
    expect(fullNameFromUrl("https://github.com/Hash-Hawks/roadside-app?tab=readme")).toBe("Hash-Hawks/roadside-app");
  });

  it("returns null for anything that is not one", () => {
    expect(fullNameFromUrl("https://example.com/x")).toBeNull();
    expect(fullNameFromUrl(undefined)).toBeNull();
  });
});

describe("stripHtml", () => {
  it("removes ordinary tags", () => {
    expect(stripHtml('<p align="center">Hello <b>there</b></p>')).toBe("Hello there");
  });

  it("does not leave a tag behind when tags are nested inside one another", () => {
    expect(stripHtml("<scr<b>ipt>alert(1)</scr</b>ipt>")).not.toMatch(/<\s*script/i);
    expect(stripHtml("<<script>script>x")).not.toMatch(/<\s*script/i);
  });

  it("drops a dangling opener that could still start a tag", () => {
    expect(stripHtml("before <img src=x onerror=alert(1)")).not.toContain("<img");
  });

  it("keeps a plain less-than sign in prose", () => {
    expect(stripHtml("latency < 5 ms")).toBe("latency < 5 ms");
  });

  it("returns text with no markup unchanged", () => {
    expect(stripHtml("Just words.")).toBe("Just words.");
  });
});

describe("readmeLede", () => {
  const prose = "Raksha is a scam checker that reads a message and explains, in plain words, why it looks risky to you.";

  it("returns the first real paragraph with its markup removed", () => {
    const md = `<p align="center"><img src="logo.png"></p>

# Title

<b>${prose}</b>
`;
    expect(readmeLede(md)).toBe(prose);
  });

  it("never returns markup smuggled through nested tags", () => {
    const md = `${prose} <scr<b>ipt>alert(1)</scr</b>ipt>`;
    expect(readmeLede(md)).not.toMatch(/<\s*script/i);
  });

  it("ignores html inside a fenced code block", () => {
    const md = "```html\n<div>code</div>\n```\n\n" + prose;
    expect(readmeLede(md)).toBe(prose);
  });

  it("returns null for an empty readme", () => {
    expect(readmeLede("")).toBeNull();
    expect(readmeLede(null)).toBeNull();
  });
});
