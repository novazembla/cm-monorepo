/**
 * The base map layer asks the browser for a WebGL2 context once per page load. This file imports
 * the layer only inside the test and nothing else imports it first, so the test sees a fresh page
 * load (Vitest's browser mode cannot reset the module cache). Keep it that way: no setup file may
 * import the layer. It relies on each test file getting its own page (`isolate: true` in the
 * browser project of vitest.config.ts).
 *
 * Targets:
 * - apps/backend/src/utils/maplibreBaseLayer.ts › addMaplibreBaseLayer
 */
import { afterEach, describe, expect, it, vi, type MockInstance } from "vitest";
import L from "leaflet";

describe("the WebGL2 check", () => {
  let spy: MockInstance | undefined;
  afterEach(() => {
    spy?.mockRestore();
    spy = undefined;
  });

  it("asks the browser for a WebGL2 context once per page load, however many maps are built", async () => {
    const original = HTMLCanvasElement.prototype.getContext;
    const asked: unknown[] = [];
    spy = vi
      .spyOn(HTMLCanvasElement.prototype, "getContext")
      .mockImplementation(function (
        this: HTMLCanvasElement,
        ...args: Parameters<typeof original>
      ) {
        if (args[0] === "webgl2") {
          asked.push(args[0]);
          return null;
        }
        return original.apply(this, args);
      });
    const { addMaplibreBaseLayer } = await import("~/utils/maplibreBaseLayer");

    const results: boolean[] = [];
    for (let i = 0; i < 3; i++) {
      const container = document.createElement("div");
      document.body.appendChild(container);
      const map = L.map(container);
      results.push(
        addMaplibreBaseLayer(map, "https://example.invalid/style.json")
      );
      map.remove();
      container.remove();
    }

    expect(results).toEqual([false, false, false]);
    expect(asked).toHaveLength(1);
  });
});
