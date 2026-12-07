import { describe, it, expect } from "vitest";
import { escapeHtml, escapeRegExp, sanitizeHtmlServer } from "@/lib/sanitize";

describe("sanitize utilities", () => {
  it("escapes HTML entities", () => {
    expect(escapeHtml(`<img src=x onerror="alert('xss')">`)).toBe(
      "&lt;img src=x onerror=&quot;alert(&#39;xss&#39;)&quot;&gt;"
    );
  });

  it("escapes RegExp metacharacters", () => {
    const escaped = escapeRegExp("hello [world] (test)? .*");
    expect(() => new RegExp(escaped, "gi")).not.toThrow();
    expect("hello [world] (test)? .*".match(new RegExp(escaped))).not.toBeNull();
  });

  it("strips dangerous tags, event handlers, and javascript URIs", () => {
    const dirty =
      `<p onclick="alert(1)">Hi</p><script>alert(2)</script><svg onload=alert(3)><a href="javascript:alert(4)">link</a>`;
    const clean = sanitizeHtmlServer(dirty);
    expect(clean).not.toContain("<script");
    expect(clean).not.toContain("<svg");
    expect(clean).not.toContain("onclick");
    expect(clean).not.toContain("onload");
    expect(clean).not.toContain("javascript:");
    expect(clean).toContain("<p>Hi</p>");
  });
});
