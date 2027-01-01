import { FONT_FAMILY, setDefaultFontFamily } from "@excalidraw/common";

/**
 * New text is written in LXGW WenKai. Import this before the editor.
 *
 * The Swift side has its own copy of this default, in
 * ExcalidrawZDrawingFontFamily.swift: change both together.
 */
setDefaultFontFamily(FONT_FAMILY["LXGW WenKai"]);
