// Evaluate the embedded resolver without the editor's module scope. It must
// work as standalone JavaScript and agree with the editor at clip boundaries.
import { describe, expect, it } from "vitest";
import { resolveAt, type EDL } from "./edl";
import { renderStandaloneHtml } from "./exportHtml";

const EDL_FIXTURE: EDL = {
  id: "parity",
  name: "Parity fixture",
  duration: 20,
  width: 1920,
  height: 1080,
  layers: [
    {
      id: "top",
      name: "Top",
      index: 2,
      elements: [
        {
          id: "caption",
          layerId: "top",
          type: "text",
          start: 5,
          duration: 4,
          trimIn: 0,
          props: { x: 10, y: 20, w: 500, h: 80, text: "caption" },
        },
      ],
    },
    {
      id: "bottom",
      name: "Bottom",
      index: 0,
      elements: [
        {
          id: "bg",
          layerId: "bottom",
          type: "image",
          start: 0,
          duration: 20,
          trimIn: 0,
          props: { x: 0, y: 0, w: 1920, h: 1080, src: "/bg.jpg" },
        },
        {
          id: "clip",
          layerId: "bottom",
          type: "video",
          start: 3,
          duration: 6,
          trimIn: 2.5,
          props: { x: 0, y: 0, w: 1920, h: 1080, src: "/clip.mp4" },
        },
      ],
    },
    {
      id: "middle",
      name: "Middle",
      index: 1,
      elements: [
        {
          id: "overlay",
          layerId: "middle",
          type: "image",
          start: 5,
          duration: 10,
          trimIn: 0,
          props: { x: 100, y: 100, w: 400, h: 300, src: "/overlay.jpg" },
        },
      ],
    },
  ],
};

function extractVanillaResolveAt(html: string): typeof resolveAt {
  const match = html.match(/\n(const resolveAt = [\s\S]*?);\n<\/script>/);
  if (!match) throw new Error("Missing timing resolver in exported HTML");
  return new Function(`${match[1]}; return resolveAt;`)() as typeof resolveAt;
}

describe("exported timing resolver parity with lib/edl.ts", () => {
  const html = renderStandaloneHtml(EDL_FIXTURE);
  const vanillaResolveAt = extractVanillaResolveAt(html);

  // Includes every element's exact start and exact end, plus either side of them.
  const timestamps = [
    0, 2.999, 3, 3.001, 4.5, 4.999, 5, 5.001, 8.999, 9, 9.001, 12, 14.999, 15, 15.001,
    19.999, 20, 25, -1,
  ];

  it.each(timestamps)("agrees on which elements are visible at t=%s", (t) => {
    const ts = resolveAt(EDL_FIXTURE, t).map((e) => e.id);
    const vanilla = vanillaResolveAt(EDL_FIXTURE, t).map((e) => e.id);
    expect(vanilla).toEqual(ts);
  });

  it.each(timestamps)("agrees on localTime for every visible element at t=%s", (t) => {
    const ts = resolveAt(EDL_FIXTURE, t).map((e) => [e.id, e.localTime]);
    const vanilla = vanillaResolveAt(EDL_FIXTURE, t).map((e) => [e.id, e.localTime]);
    expect(vanilla).toEqual(ts);
  });

  it("agrees at the left boundary, which must be inclusive", () => {
    expect(vanillaResolveAt(EDL_FIXTURE, 3).map((e) => e.id)).toContain("clip");
    expect(resolveAt(EDL_FIXTURE, 3).map((e) => e.id)).toContain("clip");
  });

  it("agrees at the right boundary, which must be exclusive", () => {
    expect(vanillaResolveAt(EDL_FIXTURE, 9).map((e) => e.id)).not.toContain("clip");
    expect(resolveAt(EDL_FIXTURE, 9).map((e) => e.id)).not.toContain("clip");
  });

  it("agrees that video localTime carries trimIn and text localTime does not", () => {
    const t = 6;
    const vanilla = vanillaResolveAt(EDL_FIXTURE, t);
    const clip = vanilla.find((e) => e.id === "clip");
    const caption = vanilla.find((e) => e.id === "caption");
    expect(clip?.localTime).toBe(2.5 + (t - 3));
    expect(caption?.localTime).toBe(t - 5);
    const tsClip = resolveAt(EDL_FIXTURE, t).find((e) => e.id === "clip");
    expect(clip?.localTime).toBe(tsClip?.localTime);
  });

  it("agrees on paint order across layers declared out of index order", () => {
    // The fixture declares the layers out of order.
    const ts = resolveAt(EDL_FIXTURE, 6).map((e) => e.id);
    const vanilla = vanillaResolveAt(EDL_FIXTURE, 6).map((e) => e.id);
    expect(ts).toEqual(["bg", "clip", "overlay", "caption"]);
    expect(vanilla).toEqual(ts);
  });
});
