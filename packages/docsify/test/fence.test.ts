// SPDX-FileCopyrightText: 2026 partframe contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, expect, it } from "vitest";
import { renderFence, substituteFences } from "../src/fence.js";

describe("renderFence", () => {
  it("mounts the element with the fence's allow-listed attributes", () => {
    const html = renderFence('src=parts/plate.sc.json solidcraft=examples/site/solidcraft/0.59.0/ baked=parts/out/ preset="Small" params="length width" loading=visible mode=configure id=plate');
    expect(html).toBe('<part-frame src="parts/plate.sc.json" solidcraft="examples/site/solidcraft/0.59.0/" baked="parts/out/" preset="Small" params="length width" loading="visible" mode="configure" id="plate"></part-frame>');
  });

  it("passes the view options a viewing page needs", () => {
    const html = renderFence("src=parts/bracket.sc.json mode=view chrome=minimal loading=interaction");
    expect(html).toBe('<part-frame src="parts/bracket.sc.json" mode="view" chrome="minimal" loading="interaction"></part-frame>');
  });

  it("drops attributes the element does not have and escapes the values it keeps", () => {
    const html = renderFence('src="a<&>.sc.json" onclick="alert(1)" style="x" preset="VESA 100"');
    expect(html).toBe('<part-frame src="a&lt;&amp;&gt;.sc.json" preset="VESA 100"></part-frame>');
    expect(html).not.toContain("onclick");
  });

  it("refuses a fence without src", () => {
    expect(() => renderFence("preset=Small")).toThrow(/requires src/);
  });
});

describe("substituteFences", () => {
  it("replaces a part-frame fence and keeps the prose around it", () => {
    const markdown = ["# Page", "", "```part-frame", "src=plate.sc.json preset=Small", "```", "", "After."].join("\n");
    expect(substituteFences(markdown)).toBe('# Page\n\n<part-frame src="plate.sc.json" preset="Small"></part-frame>\n\nAfter.');
  });

  it("leaves a part-frame fence quoted inside a longer fence alone", () => {
    const markdown = ["````markdown", "```part-frame", "src=plate.sc.json", "```", "````"].join("\n");
    expect(substituteFences(markdown)).toBe(markdown);
  });

  it("leaves other fenced code, including a part-frame fence shown in one, untouched", () => {
    const markdown = ["```html", "<part-frame src='a.sc.json'></part-frame>", "```", "", "```part-frame", "src=b.sc.json", "```"].join("\n");
    expect(substituteFences(markdown)).toBe('```html\n<part-frame src=\'a.sc.json\'></part-frame>\n```\n\n<part-frame src="b.sc.json"></part-frame>');
  });

  it("mounts several fences in one page and tolerates a missing closing fence", () => {
    const two = ["```part-frame", "src=a.sc.json", "```", "text", "```part-frame", "src=b.sc.json", "```"].join("\n");
    expect(substituteFences(two).match(/<part-frame/g)).toHaveLength(2);
    expect(substituteFences("```part-frame\nsrc=a.sc.json")).toBe('<part-frame src="a.sc.json"></part-frame>');
  });

  it("reports a malformed fence instead of rendering an inert element", () => {
    expect(() => substituteFences("```part-frame\npreset=Small\n```")).toThrow(/requires src/);
  });
});
