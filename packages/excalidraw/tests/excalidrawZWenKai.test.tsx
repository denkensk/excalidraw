import {
  DEFAULT_FONT_FAMILY,
  FONT_FAMILY,
  getFontString,
  getLineHeight,
  setDefaultFontFamily,
} from "@excalidraw/common";
import {
  convertToExcalidrawElements,
  newTextElement,
} from "@excalidraw/element";

import { getDefaultAppState } from "../appState";
import { commonProps } from "../charts/charts.constants";
import { restoreAppState, restoreElements } from "../data/restore";
import { Fonts } from "../fonts";
import { LXGWWenKaiFontFaces } from "../fonts/LXGWWenKai";
import { Excalidraw } from "../index";

import { API } from "./helpers/api";
import { act, render, waitFor } from "./test-utils";

const WENKAI = FONT_FAMILY["LXGW WenKai"];

const { h } = window;

// for the radix popover of the font list
(global as any).ResizeObserver ||= class ResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
};

// setupTests spreads this module into a copy, which would freeze
// DEFAULT_FONT_FAMILY at its first value
vi.mock("@excalidraw/common", (importOriginal) => importOriginal());

describe("ExcalidrawZ: LXGW WenKai", () => {
  const upstreamDefault = DEFAULT_FONT_FAMILY;

  beforeEach(() => setDefaultFontFamily(WENKAI));
  afterEach(() => setDefaultFontFamily(upstreamDefault));

  it("is stored by name, which Swift and apps without it rely on", () => {
    expect(WENKAI).toBe("LXGW WenKai");
    expect(getFontString({ fontSize: 20, fontFamily: WENKAI })).toBe(
      "20px LXGW WenKai, sans-serif, Segoe UI Emoji",
    );
    expect(getLineHeight(WENKAI)).toBe(1.25);
  });

  it("is the font of everything created without one", () => {
    expect(getDefaultAppState().currentItemFontFamily).toBe(WENKAI);
    expect(newTextElement({ x: 0, y: 0, text: "文" }).fontFamily).toBe(WENKAI);
    expect({ ...commonProps }.fontFamily).toBe(WENKAI);
    const label = convertToExcalidrawElements([
      { type: "rectangle", x: 0, y: 0, label: { text: "文" } },
    ]).find((element) => element.type === "text");
    expect(label).toMatchObject({ fontFamily: WENKAI });
  });

  it("leaves the fonts of existing files alone", () => {
    const fonts = [
      FONT_FAMILY.Excalifont,
      FONT_FAMILY.Nunito,
      FONT_FAMILY["Comic Shanns"],
      "Verdana",
      WENKAI,
    ];
    const restored = restoreElements(
      fonts.map((fontFamily) =>
        API.createElement({ type: "text", text: "文", fontFamily }),
      ),
      null,
    );
    expect(restored.map((element) => (element as any).fontFamily)).toEqual(
      fonts,
    );
    expect(
      restoreAppState({ currentItemFontFamily: FONT_FAMILY.Excalifont }, null)
        .currentItemFontFamily,
    ).toBe(FONT_FAMILY.Excalifont);
    // from before `fontFamily`: hand-drawn, not the new default
    const [legacy] = restoreElements(
      [
        {
          ...API.createElement({ type: "text", text: "a" }),
          font: "20px Virgil",
        } as any,
      ],
      null,
    );
    expect(legacy).toMatchObject({ fontFamily: FONT_FAMILY.Excalifont });
  });

  it("can be pinned to the font picker's strip", () => {
    expect(
      restoreAppState(
        { fontTopPicks: [FONT_FAMILY.Nunito, WENKAI, "Verdana"] } as any,
        null,
      ).fontTopPicks,
    ).toEqual([FONT_FAMILY.Nunito, WENKAI]);
  });

  it("has every character in exactly one font file", () => {
    expect(Fonts.registered.get(WENKAI)!.fontFaces).toHaveLength(
      LXGWWenKaiFontFaces.length,
    );

    const files = LXGWWenKaiFontFaces.map(({ descriptors }) =>
      descriptors!.unicodeRange!.split(",").map((range) => {
        const [start, end = start] = range.trim().slice(2).split("-");
        return { start: parseInt(start, 16), end: parseInt(end, 16) };
      }),
    );

    const ranges = files.flat().sort((a, b) => a.start - b.start);
    for (let i = 1; i < ranges.length; i++) {
      expect(ranges[i].start).toBeGreaterThan(ranges[i - 1].end);
    }

    const filesWith = (text: string) =>
      files.filter((file) =>
        Array.from(text, (char) => char.codePointAt(0)!).some((codepoint) =>
          file.some(({ start, end }) => codepoint >= start && codepoint <= end),
        ),
      );
    // latin text needs a single file, which the editor loads up front
    expect(filesWith("Excalidraw 0123 {}~ “é”…")).toHaveLength(1);
    expect(filesWith("，")).toHaveLength(1);
    expect(filesWith("龘")).toHaveLength(1);
  });

  it("is the first pick, and listed once even if added in Settings", async () => {
    (window as any).excalidrawZHelper = {
      availableFonts: ["LXGW WenKai", "Verdana"],
    };
    try {
      const { container, queryByTestId } = await render(<Excalidraw />);
      act(() => h.app.setActiveTool({ type: "text" }));
      const firstPick = container.querySelector<HTMLElement>(
        '.FontPicker__top-picks [data-top-pick-index="0"]',
      );
      expect(firstPick?.title).toBe("LXGW WenKai");
      expect(firstPick).toHaveClass("active");

      act(() => queryByTestId("font-family-show-fonts")!.click());
      const inList = (name: string) =>
        document.querySelectorAll(`.dropdown-menu.fonts [title="${name}"]`);
      await waitFor(() => expect(inList("Verdana")).toHaveLength(1));
      expect(inList("LXGW WenKai")).toHaveLength(1);
      expect(inList("Excalifont")).toHaveLength(1);
    } finally {
      delete (window as any).excalidrawZHelper;
    }
  });
});
