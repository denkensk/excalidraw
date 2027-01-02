import { FONT_FAMILY } from "@excalidraw/common";
import { elementWithCanvasCache } from "@excalidraw/element";

import { onFontsSettled } from "../fonts/excalidrawZFontRedraw";
import { Excalidraw } from "../index";

import { API } from "./helpers/api";
import { act, render, unmountComponent, waitFor } from "./test-utils";

const { h } = window;

/** like WebKit's: fires "loading" and settles `ready`, but no "loadingdone" */
class WebKitFontFaceSet extends EventTarget {
  faces: FontFace[] = [];
  ready: Promise<unknown> = Promise.resolve();

  [Symbol.iterator]() {
    return this.faces[Symbol.iterator]();
  }

  /** starts loading a font, and returns what finishes it */
  startLoading(unicodeRange: string) {
    const face = {
      family: "LXGW WenKai",
      style: "normal",
      weight: "400",
      unicodeRange,
      status: "loading",
    };
    this.faces.push(face as FontFace);

    let settle!: () => void;
    this.ready = new Promise<void>((resolve) => (settle = resolve));
    this.dispatchEvent(new Event("loading"));

    return async (status: FontFaceLoadStatus = "loaded") => {
      face.status = status;
      settle();
      await this.ready;
    };
  }
}

describe("ExcalidrawZ: redraw once fonts have loaded", () => {
  it("reports the loaded faces only, and only once they are there", async () => {
    const fonts = new WebKitFontFaceSet();
    const onLoaded = vi.fn();
    onFontsSettled(fonts as unknown as FontFaceSet, onLoaded);

    const finish = fonts.startLoading("U+7b97");
    const [face] = fonts.faces;
    fonts.faces.push({ status: "unloaded" } as FontFace);
    await new Promise((resolve) => setTimeout(resolve));
    expect(onLoaded).not.toHaveBeenCalledWith([face]);

    await finish();
    await waitFor(() => expect(onLoaded).toHaveBeenCalledWith([face]));
  });

  it("picks up a load that is underway when it starts listening", async () => {
    const fonts = new WebKitFontFaceSet();
    const onLoaded = vi.fn();
    const stop = onFontsSettled(fonts as unknown as FontFaceSet, vi.fn());

    const finish = fonts.startLoading("U+7b97");
    stop();
    onFontsSettled(fonts as unknown as FontFaceSet, onLoaded);
    await finish();

    await waitFor(() => expect(onLoaded).toHaveBeenCalledWith(fonts.faces));
  });

  it("doesn't report after it was stopped, even for a load underway", async () => {
    const fonts = new WebKitFontFaceSet();
    const onLoaded = vi.fn();
    const stop = onFontsSettled(fonts as unknown as FontFaceSet, onLoaded);

    const finish = fonts.startLoading("U+7b97");
    stop();
    await finish();
    await fonts.startLoading("U+6cd5")();
    await new Promise((resolve) => setTimeout(resolve));

    expect(onLoaded).not.toHaveBeenCalled();
  });

  describe("in the editor", () => {
    const fonts = new WebKitFontFaceSet();
    // setupTests makes `document.fonts` read-only, but not what it has
    const webKitParts = {
      addEventListener: fonts.addEventListener.bind(fonts),
      removeEventListener: fonts.removeEventListener.bind(fonts),
      [Symbol.iterator]: () => fonts[Symbol.iterator](),
    };

    beforeEach(async () => {
      unmountComponent();
      Object.assign(document.fonts, webKitParts);
      Object.defineProperty(document.fonts, "ready", {
        get: () => fonts.ready,
        configurable: true,
      });
      await render(<Excalidraw />);
    });

    afterEach(() => {
      unmountComponent();
      vi.restoreAllMocks();
      for (const key of [...Reflect.ownKeys(webKitParts), "ready"]) {
        Reflect.deleteProperty(document.fonts, key);
      }
    });

    it("drops text drawn in the fallback font, once per font", async () => {
      const text = API.createElement({
        type: "text",
        text: "楷书文字",
        fontFamily: FONT_FAMILY["LXGW WenKai"],
      });
      const box = API.createElement({ type: "rectangle" });
      API.setElements([text, box]);
      await waitFor(() => expect(elementWithCanvasCache.has(text)).toBe(true));
      const stale = elementWithCanvasCache.get(text);
      const boxCanvas = elementWithCanvasCache.get(box);

      const finish = fonts.startLoading("U+7b97");
      await act(async () => finish());
      await waitFor(() => {
        expect(elementWithCanvasCache.get(text)).toBeDefined();
        expect(elementWithCanvasCache.get(text)).not.toBe(stale);
      });
      expect(elementWithCanvasCache.get(box)).toBe(boxCanvas);

      // nothing new has loaded: keep the drawing
      const triggerUpdate = vi.spyOn(h.app.scene, "triggerUpdate");
      await act(async () => fonts.startLoading("U+7b97")());
      await act(async () => new Promise((resolve) => setTimeout(resolve)));
      expect(triggerUpdate).not.toHaveBeenCalled();
    });
  });
});
