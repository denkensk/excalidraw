import { KEYS, ROUNDNESS } from "@excalidraw/common";
import { pointFrom, pointRotateRads } from "@excalidraw/math";

import { Excalidraw } from "@excalidraw/excalidraw";
import { API } from "@excalidraw/excalidraw/tests/helpers/api";
import { Keyboard, Pointer, UI } from "@excalidraw/excalidraw/tests/helpers/ui";
import { render } from "@excalidraw/excalidraw/tests/test-utils";

import type { GlobalPoint, LocalPoint, Radians } from "@excalidraw/math";

import { getBindingGap, updateBoundElements } from "../src/binding";
import { elementCenterPoint } from "../src/bounds";
import { distanceToElement } from "../src/distance";
import { setArrowTailsTouchShapes } from "../src/excalidrawZArrowTails";
import { syncInvalidIndices } from "../src/fractionalIndex";
import { LinearElementEditor } from "../src/linearElementEditor";
import { Scene } from "../src/Scene";

import type {
  Arrowhead,
  ExcalidrawArrowElement,
  ExcalidrawBindableElement,
  FixedPoint,
  NonDeleted,
  NonDeletedExcalidrawElement,
} from "../src/types";

const { h } = window;

const SIDES = {
  top: { fixedPoint: [0.5001, 0], angle: -90 },
  right: { fixedPoint: [1, 0.5001], angle: 0 },
  bottom: { fixedPoint: [0.5001, 1], angle: 90 },
  left: { fixedPoint: [0, 0.5001], angle: 180 },
} as const;

const SHAPES = {
  rectangle: { type: "rectangle" },
  "rounded rectangle": {
    type: "rectangle",
    roundness: { type: ROUNDNESS.ADAPTIVE_RADIUS },
  },
  "rotated rectangle": { type: "rectangle", angle: (Math.PI / 6) as Radians },
  ellipse: { type: "ellipse" },
  diamond: { type: "diamond" },
  "rounded diamond": {
    type: "diamond",
    roundness: { type: ROUNDNESS.PROPORTIONAL_RADIUS },
  },
} as const;

const createShape = (props: object = { type: "rectangle" }) =>
  API.createElement({
    x: 0,
    y: 0,
    width: 200,
    height: 100,
    strokeWidth: 2,
    ...props,
  } as any) as NonDeleted<ExcalidrawBindableElement>;

/** where arrows between a fixed point of the shape and the given points meet
 * the shape, once it has changed */
const bindArrows = (
  shape: NonDeleted<ExcalidrawBindableElement>,
  fixedPoint: Readonly<FixedPoint>,
  targets: GlobalPoint[],
  {
    end = "start" as "start" | "end",
    arrowhead = null as Arrowhead | null,
    elbowed = false,
  } = {},
) => {
  const from = pointFrom<GlobalPoint>(
    shape.x + shape.width * fixedPoint[0],
    shape.y + shape.height * fixedPoint[1],
  );
  const arrows = targets.map((target, index) => {
    const [origin, other] = end === "start" ? [from, target] : [target, from];
    return API.createElement({
      type: "arrow",
      id: `arrow-${index}`,
      elbowed,
      x: origin[0],
      y: origin[1],
      points: [
        pointFrom<LocalPoint>(0, 0),
        pointFrom<LocalPoint>(other[0] - origin[0], other[1] - origin[1]),
      ],
      [`${end}Binding`]: {
        elementId: shape.id,
        fixedPoint: [...fixedPoint] as FixedPoint,
        mode: "orbit",
      },
      startArrowhead: end === "start" ? arrowhead : "arrow",
      endArrowhead: end === "end" ? arrowhead : "arrow",
    } as any) as unknown as NonDeleted<ExcalidrawArrowElement>;
  });
  const scene = new Scene(
    syncInvalidIndices([
      {
        ...shape,
        boundElements: arrows.map(({ id }) => ({ id, type: "arrow" as const })),
      },
      ...arrows,
    ]),
  );
  const elementsMap = scene.getNonDeletedElementsMap();
  updateBoundElements(elementsMap.get(shape.id)!, scene);

  return arrows.map(({ id }) =>
    LinearElementEditor.getPointAtIndexGlobalCoordinates(
      elementsMap.get(id) as NonDeleted<ExcalidrawArrowElement>,
      end === "start" ? 0 : -1,
      elementsMap,
    ),
  );
};

const expectSamePoint = (actual: GlobalPoint, expected: GlobalPoint) => {
  expect(actual[0]).toBeCloseTo(expected[0], 1);
  expect(actual[1]).toBeCloseTo(expected[1], 1);
};

/** how far from the middle of the border the point is */
const distanceTo = (
  shape: NonDeleted<ExcalidrawBindableElement>,
  point: GlobalPoint,
) => distanceToElement(shape, new Map(), point);

/** a point around the shape, `angle` in degrees */
const around = (shape: ExcalidrawBindableElement, angle: number) => {
  const center = elementCenterPoint(shape, new Map());
  return pointRotateRads(
    pointFrom<GlobalPoint>(center[0] + 600, center[1]),
    center,
    ((angle * Math.PI) / 180) as Radians,
  );
};

describe("ExcalidrawZ: ends of arrows without an arrowhead", () => {
  beforeEach(() => setArrowTailsTouchShapes(true));
  afterEach(() => setArrowTailsTouchShapes(false));

  for (const [name, props] of Object.entries(SHAPES)) {
    for (const [side, { fixedPoint, angle }] of Object.entries(SIDES)) {
      it(`touch the ${side} of a ${name} in one spot`, () => {
        const shape = createShape(props);
        const rotation = (shape.angle * 180) / Math.PI;

        for (const end of ["start", "end"] as const) {
          const [headOn, ...others] = bindArrows(
            shape,
            fixedPoint,
            [0, -70, -35, 20, 65].map((offset) =>
              around(shape, angle + rotation + offset),
            ),
            { end },
          );
          others.forEach((point) => expectSamePoint(point, headOn));
          // up to the outer edge of the border
          expect(distanceTo(shape, headOn)).toBeCloseTo(1, 1);
        }
      });
    }
  }

  it("touch the shape anywhere else, too", () => {
    const shape = createShape(SHAPES["rounded rectangle"]);
    for (const fixedPoint of [
      [0.3, 0.3],
      [0.5001, 0.5001],
      [0.8, 1],
      // a gap away from the shape, as in arrows that have been elbow arrows
      [0.5001, 1.06],
      [-0.03, 0.4],
    ] as FixedPoint[]) {
      const targets = Array.from({ length: 24 }, (_, index) =>
        around(shape, index * 15 + 1),
      );
      bindArrows(shape, fixedPoint, targets).forEach((point) => {
        expect(distanceTo(shape, point)).toBeCloseTo(1, 1);
      });
    }
  });

  it("touch thick borders at their outer edge", () => {
    const shape = createShape({ type: "rectangle", strokeWidth: 8 });
    const [point] = bindArrows(shape, SIDES.bottom.fixedPoint, [
      pointFrom<GlobalPoint>(400, 400),
    ]);
    expectSamePoint(point, pointFrom<GlobalPoint>(100, 104));
  });

  it("are extended up to the shape in elbow arrows", () => {
    const shape = createShape();
    const gap = getBindingGap(shape);
    const fixedPoint: FixedPoint = [0.5001, 1 + gap / shape.height];
    const target = pointFrom<GlobalPoint>(500, 400);

    const [tail] = bindArrows(shape, fixedPoint, [target], { elbowed: true });
    expectSamePoint(tail, pointFrom<GlobalPoint>(100, 101));

    const [head] = bindArrows(shape, fixedPoint, [target], {
      elbowed: true,
      arrowhead: "arrow",
    });
    expectSamePoint(head, pointFrom<GlobalPoint>(100, 100 + gap));
  });

  it("don't jump through a shape they already touch", () => {
    const target = pointFrom<GlobalPoint>(500, 400);
    for (const props of Object.values(SHAPES).filter((p) => !("angle" in p))) {
      const shape = createShape(props);
      // the gap shrinks along with the shape it's stored relative to
      for (const gap of [0.2, 0.9, 1, 1.0001, 1.5]) {
        const [tail] = bindArrows(
          shape,
          [0.5001, 1 + gap / shape.height],
          [target],
          { elbowed: true },
        );
        expect(tail[0]).toBeCloseTo(100, 1);
        expect(Math.abs(tail[1] - 100)).toBeLessThan(6);
      }
    }
  });

  it("leave room for arrowheads", () => {
    const shape = createShape();
    const gap = getBindingGap(shape);
    for (const end of ["start", "end"] as const) {
      const [point] = bindArrows(
        shape,
        SIDES.bottom.fixedPoint,
        [pointFrom<GlobalPoint>(100 + 300, 100 + 300)],
        { end, arrowhead: "arrow" },
      );
      expectSamePoint(point, pointFrom<GlobalPoint>(100 + gap, 100 + gap));
    }
  });

  it("leave room for texts", () => {
    const text = API.createElement({
      type: "text",
      text: "text",
      x: 0,
      y: 0,
      width: 200,
      height: 100,
    } as any) as unknown as NonDeleted<ExcalidrawBindableElement>;
    const [point] = bindArrows(text, SIDES.bottom.fixedPoint, [
      pointFrom<GlobalPoint>(100, 400),
    ]);
    expect(point[1]).toBeCloseTo(text.y + text.height + getBindingGap(text), 1);
  });

  it("stay as they are in the packages", () => {
    setArrowTailsTouchShapes(false);
    const shape = createShape();
    const gap = getBindingGap(shape);
    const [point] = bindArrows(shape, SIDES.bottom.fixedPoint, [
      pointFrom<GlobalPoint>(100 + 300, 100 + 300),
    ]);
    expectSamePoint(point, pointFrom<GlobalPoint>(100 + gap, 100 + gap));
  });

  it("are brought together in older drawings when the shape is nudged", async () => {
    await render(<Excalidraw handleKeyboardGlobally />);
    const source = createShape({ type: "rectangle", id: "source" });
    const arrows = [-400, 300, 900].map((x, index) =>
      API.createElement({
        type: "arrow",
        id: `a${index}`,
        // cut off along its own line
        x: 100 + (6 * x) / 300,
        y: 106,
        points: [
          pointFrom<LocalPoint>(0, 0),
          pointFrom<LocalPoint>(x - (6 * x) / 300, 294),
        ],
        startBinding: {
          elementId: "source",
          fixedPoint: [0.5001, 1],
          mode: "orbit",
        },
        endArrowhead: "arrow",
      } as any),
    );
    API.setElements([
      {
        ...source,
        boundElements: arrows.map(({ id }) => ({ id, type: "arrow" as const })),
      },
      ...arrows,
    ]);

    API.setSelectedElements([source]);
    Keyboard.keyPress(KEYS.ARROW_RIGHT);
    Keyboard.keyPress(KEYS.ARROW_LEFT);

    expect([h.elements[0].x, h.elements[0].y]).toEqual([0, 0]);
    for (const arrow of h.elements.slice(1)) {
      expect(arrow.x).toBeCloseTo(100, 1);
      expect(arrow.y).toBeCloseTo(101, 1);
    }
  });

  it("touch the shape while drawing, and stay bound to it", async () => {
    await render(<Excalidraw handleKeyboardGlobally />);
    const mouse = new Pointer("mouse");
    UI.createElement("rectangle", { x: 0, y: 0, width: 200, height: 100 });

    for (const [x, y] of [
      [-200, 300],
      [110, 300],
      [500, 250],
    ]) {
      UI.clickTool("arrow");
      mouse.reset();
      mouse.downAt(104, 108);
      mouse.moveTo(x / 2, y / 2 + 80);
      mouse.moveTo(x, y);
      const drawn = h.state.newElement as ExcalidrawArrowElement;
      expect([drawn.x, drawn.y].map(Math.round)).toEqual([100, 101]);
      mouse.upAt(x, y);

      const arrow = API.getSelectedElement() as ExcalidrawArrowElement;
      expect(arrow.startBinding).toMatchObject({
        fixedPoint: [0.5001, 1],
        mode: "orbit",
      });
      expect([arrow.x, arrow.y].map(Math.round)).toEqual([100, 101]);

      // moving the shape keeps the kind of binding
      API.setSelectedElements([h.elements[0] as NonDeletedExcalidrawElement]);
      Keyboard.keyPress(KEYS.ARROW_DOWN);
      Keyboard.keyPress(KEYS.ARROW_UP);
      expect(arrow.startBinding?.mode).toBe("orbit");
      expect([arrow.x, arrow.y].map(Math.round)).toEqual([100, 101]);
    }
  });
});
