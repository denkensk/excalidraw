import { addEventListener } from "@excalidraw/common";

/**
 * ExcalidrawZ: WebKit, which the app runs in, doesn't fire "loadingdone", so
 * text drawn before its font arrived would stay in the fallback font. It does
 * fire "loading", and settles `ready` once nothing is left to load.
 *
 * `onLoaded` gets every face loaded so far, including ones it has seen before.
 *
 * @returns a function that stops listening
 */
export const onFontsSettled = (
  fontFaceSet: FontFaceSet,
  onLoaded: (fontFaces: FontFace[]) => void,
) => {
  let isListening = true;

  const reportOnceReady = async () => {
    await fontFaceSet.ready;

    if (isListening) {
      onLoaded(
        Array.from(fontFaceSet).filter((face) => face.status === "loaded"),
      );
    }
  };

  const removeListener = addEventListener(
    fontFaceSet,
    "loading",
    reportOnceReady,
  );
  // The editor registers its listeners anew, e.g. when view mode is toggled:
  // pick up a load that the previous one was still waiting for.
  reportOnceReady();

  return () => {
    isListening = false;
    removeListener();
  };
};
