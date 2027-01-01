/**
 * ExcalidrawZ: arrows grow out of the shape they start from.
 *
 * Upstream keeps both ends of an arrow a gap away from the shapes it's bound
 * to. An arrowhead needs that room, but an end without one looks detached from
 * its shape. The gap also scatters arrows that leave from the same side
 * midpoint: each gets cut off along its own line, the flatter the farther from
 * the midpoint (`gap * tan(angle)`). So ends without an arrowhead touch the
 * border, and those on a side midpoint all touch it in the same spot.
 *
 * Bindings are stored like upstream's, only the points of the arrow differ.
 */
import {
  lineSegment,
  pointDistance,
  pointDistanceSq,
  pointFromVector,
  vector,
  vectorDot,
  vectorFromPoint,
  vectorNormalize,
  vectorScale,
  type GlobalPoint,
  type LineSegment,
  type Vector,
} from "@excalidraw/math";

import {
  getBindingGap,
  getGlobalFixedPointForBindableElement,
  normalizeFixedPoint,
} from "./binding";
import { elementCenterPoint } from "./bounds";
import { intersectElementWithLineSegment, isPointInElement } from "./collision";
import { distanceToElement } from "./distance";
import { isElbowArrow, isTextElement } from "./typeChecks";
import { getAllMidpoints } from "./utils";

import type { Heading } from "./heading";
import type {
  ElementsMap,
  ExcalidrawArrowElement,
  ExcalidrawBindableElement,
  FixedPointBinding,
} from "./types";

let tailsTouchShapes = false;

/** Off by default, so that the packages behave like upstream's */
export const setArrowTailsTouchShapes = (value: boolean) => {
  tailsTouchShapes = value;
};

const isTouchingTail = (
  arrow: Pick<ExcalidrawArrowElement, "startArrowhead" | "endArrowhead">,
  startOrEnd: "start" | "end",
  bindableElement: ExcalidrawBindableElement,
) =>
  tailsTouchShapes &&
  !(startOrEnd === "start" ? arrow.startArrowhead : arrow.endArrowhead) &&
  // has no border to touch
  !isTextElement(bindableElement);

/**
 * The outline runs along the middle of the border, this is its outer edge.
 * Above 0, as upstream asks for its own gap (see `BASE_BINDING_GAP`).
 */
const getTailGap = (bindableElement: ExcalidrawBindableElement) =>
  Math.max(bindableElement.strokeWidth / 2, 0.5);

/** How far from the outline of the shape an end of a simple arrow stays */
export const getArrowEndGap = (
  arrow: ExcalidrawArrowElement,
  startOrEnd: "start" | "end",
  bindableElement: ExcalidrawBindableElement,
) =>
  isTouchingTail(arrow, startOrEnd, bindableElement) && !isElbowArrow(arrow)
    ? getTailGap(bindableElement)
    : getBindingGap(bindableElement);

const getRay = (from: GlobalPoint, direction: Vector, length: number) =>
  lineSegment(from, pointFromVector(vectorScale(direction, length), from));

// snapped ratios are stored as 0.5001 (see `normalizeFixedPoint()`)
const isCenterRatio = (ratio: number) => Math.abs(ratio - 0.5) < 0.001;

/**
 * The line to cut a simple arrow off along, at an end that touches the shape.
 * `null` for other ends.
 *
 * @param towards where the arrow goes from this end
 */
export const getTailIntersector = (
  arrow: ExcalidrawArrowElement,
  startOrEnd: "start" | "end",
  binding: FixedPointBinding,
  bindableElement: ExcalidrawBindableElement,
  elementsMap: ElementsMap,
  towards: GlobalPoint,
): LineSegment<GlobalPoint> | null => {
  if (
    !isTouchingTail(arrow, startOrEnd, bindableElement) ||
    isElbowArrow(arrow)
  ) {
    return null;
  }

  const gap = getBindingGap(bindableElement);
  const focusPoint = getGlobalFixedPointForBindableElement(
    binding.fixedPoint,
    bindableElement,
    elementsMap,
  );

  const [ratioX, ratioY] = normalizeFixedPoint(binding.fixedPoint);
  // side midpoints are on one of the axes of the shape, its center on both
  if (isCenterRatio(ratioX) !== isCenterRatio(ratioY)) {
    const midpoint = getAllMidpoints(bindableElement, elementsMap).reduce(
      (nearest, candidate) =>
        pointDistance(candidate, focusPoint) <
        pointDistance(nearest, focusPoint)
          ? candidate
          : nearest,
    );
    const outwards = vectorNormalize(
      vectorFromPoint(
        midpoint,
        elementCenterPoint(bindableElement, elementsMap),
      ),
    );
    const distance = vectorDot(vectorFromPoint(focusPoint, midpoint), outwards);

    if (
      // the vertices of a rounded diamond shift when it's resized
      distance > -gap &&
      distance < gap * 2 &&
      // or it would run through the shape
      vectorDot(vectorFromPoint(towards, midpoint), outwards) >
        getTailGap(bindableElement)
    ) {
      return getRay(
        midpoint,
        outwards,
        Math.max(bindableElement.width, bindableElement.height),
      );
    }
  }

  // arrows that have been elbow arrows before are aimed a gap past the shape
  const [aim] = isPointInElement(focusPoint, bindableElement, elementsMap)
    ? [focusPoint]
    : intersectElementWithLineSegment(
        bindableElement,
        elementsMap,
        lineSegment(
          elementCenterPoint(bindableElement, elementsMap),
          focusPoint,
        ),
      );

  return aim ? lineSegment(aim, towards) : null;
};

/**
 * Elbow arrows are bound to a point a gap away from the shape. Extends the
 * given end from there up to the shape, the rest of the route stays the same.
 *
 * @param heading the direction the arrow leaves the shape in
 */
export const extendElbowTailToShape = (
  arrow: Pick<ExcalidrawArrowElement, "startArrowhead" | "endArrowhead">,
  startOrEnd: "start" | "end",
  point: GlobalPoint,
  heading: Heading,
  bindableElement: ExcalidrawBindableElement | null,
  elementsMap: ElementsMap,
): GlobalPoint => {
  if (
    !bindableElement ||
    !isTouchingTail(arrow, startOrEnd, bindableElement) ||
    isPointInElement(point, bindableElement, elementsMap)
  ) {
    return point;
  }

  const gap = getTailGap(bindableElement);
  // from there, the next crossing would be on the far side of the shape
  if (distanceToElement(bindableElement, elementsMap, point) < gap + 0.1) {
    return point;
  }

  return (
    intersectElementWithLineSegment(
      bindableElement,
      elementsMap,
      getRay(
        point,
        vector(-heading[0], -heading[1]),
        Math.max(bindableElement.width, bindableElement.height),
      ),
      gap,
    ).sort(
      (a, b) => pointDistanceSq(a, point) - pointDistanceSq(b, point),
    )[0] ?? point
  );
};
