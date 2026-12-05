/**
 * Image processing state on Locations Update (components/ui/ApiImage.tsx, hooks/useImageStatusPoll.ts): a
 * stored image in ERROR, a PROCESSING image that turns READY through the `imageStatus` poll (every 5 s), and an
 * error answer that ends the poll.
 *
 * The last test fakes only `setInterval`/`clearInterval` (the poll's timer); every other timer stays real.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { page } from "vitest/browser";
import { ImageStatus } from "@culturemap/core";
import { LocationsUpdate } from "~/modules/Locations/Update";
import { mockWindowFetch, renderWithProviders } from "../../support/render";
import type { GqlHandler } from "../../support/apollo";
import {
  locationFixture,
  locationHandlers,
  locationImage,
  locationUpdateRoute,
} from "../../support/data";
import {
  NO_MAP,
  PROCESSING,
  PROCESSING_FAILED,
  reserveHeaderSpace,
} from "./helpers";

beforeEach(reserveHeaderSpace);
afterEach(() => {
  vi.useRealTimers();
});

/** The poll runs every 5 s; wait for its first answer with some headroom. */
const POLL_WAIT = { timeout: 12_000 };
const POLL_INTERVAL_MS = 5_000;

/**
 * Counts the poll's own interval (the 5 s one) on top of the faked `setInterval`/`clearInterval`.
 * `vi.getTimerCount()` cannot tell it from the 100 ms intervals of the form fields, which are alive
 * for about 800 ms of fake time after the mount (fake time moves 50 ms per 50 ms while an
 * `expect.element` or `expect.poll` waits), so a page-wide count depends on how long the page took.
 * Call it right after `vi.useFakeTimers`, before the render.
 */
const watchPollInterval = () => {
  const alive = new Set<unknown>();
  const faked = { set: window.setInterval, clear: window.clearInterval };
  window.setInterval = ((
    handler: TimerHandler,
    ms?: number,
    ...args: unknown[]
  ) => {
    const id = faked.set(handler, ms, ...args);
    if (ms === POLL_INTERVAL_MS) alive.add(id);
    return id;
  }) as typeof window.setInterval;
  window.clearInterval = ((id?: number) => {
    alive.delete(id);
    faked.clear(id);
  }) as typeof window.clearInterval;
  return () => alive.size;
};

const ready = locationImage(301);
/** Image 301 as stored while the API still converts it: no sizes yet. */
const imageInStatus = (status: ImageStatus) => ({
  ...ready,
  status,
  meta: { ...ready.meta, availableSizes: undefined },
});

const renderUpdate = (
  heroImage: Record<string, unknown>,
  imageStatus: GqlHandler,
  strict = false
) => {
  mockWindowFetch();
  return renderWithProviders(<LocationsUpdate />, {
    ...locationUpdateRoute(),
    user: "editor",
    handlers: {
      ...locationHandlers({ location: locationFixture({ heroImage }) }),
      imageStatus,
    },
    config: NO_MAP,
    strict,
  });
};

const hero = () => page.getByRole("group", { name: "Featured image" });
const heroPicture = () => hero().getByRole("img", { name: "Featured image" });

describe("Locations Update: image processing state", () => {
  it("a stored image in ERROR shows the 'could not be processed' text and is not polled (AG-UP12)", async () => {
    const r = renderUpdate(imageInStatus(ImageStatus.ERROR), {
      data: { imageStatus: { id: 301, status: ImageStatus.ERROR, meta: {} } },
    });

    await expect.element(hero().getByText(PROCESSING_FAILED)).toBeVisible();
    await expect.element(heroPicture()).not.toBeInTheDocument();
    expect(r.apollo.callsOf("imageStatus")).toHaveLength(0);
  });

  it("a PROCESSING image shows the processing panel and switches to the picture once imageStatus answers READY (AG-UP12)", async () => {
    const r = renderUpdate(imageInStatus(ImageStatus.PROCESSING), (v) => ({
      data: {
        imageStatus: { id: v.id, status: ImageStatus.READY, meta: ready.meta },
      },
    }));
    await expect.element(hero().getByText(PROCESSING)).toBeVisible();
    await expect.element(heroPicture()).not.toBeInTheDocument();

    await expect.element(heroPicture(), POLL_WAIT).toBeVisible();

    expect(r.apollo.callsOf("imageStatus").map((c) => c.variables)).toEqual([
      { id: 301 },
    ]);
    await expect.element(hero().getByText(PROCESSING)).not.toBeInTheDocument();
    expect(heroPicture().element().getAttribute("src")).toBe(
      ready.meta.availableSizes.original.url
    );
  });

  it("a PROCESSING image that still answers PROCESSING is polled again and shows the picture once the second poll answers READY (AG-UP12)", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    const pollIntervals = watchPollInterval();
    let answers = 0;
    const r = renderUpdate(imageInStatus(ImageStatus.PROCESSING), (v) => {
      answers += 1;
      return {
        data: {
          imageStatus: {
            id: v.id,
            status: answers === 1 ? ImageStatus.PROCESSING : ImageStatus.READY,
            meta: ready.meta,
          },
        },
      };
    });
    await expect.element(hero().getByText(PROCESSING)).toBeVisible();
    await expect.poll(pollIntervals).toBe(1);

    vi.advanceTimersByTime(5_000);
    await expect.poll(() => r.apollo.callsOf("imageStatus").length).toBe(1);
    await expect.element(hero().getByText(PROCESSING)).toBeVisible();
    await expect.element(heroPicture()).not.toBeInTheDocument();

    vi.advanceTimersByTime(5_000);
    await expect.poll(() => r.apollo.callsOf("imageStatus").length).toBe(2);

    await expect.element(heroPicture()).toBeVisible();
    expect(r.apollo.callsOf("imageStatus").map((c) => c.variables)).toEqual([
      { id: 301 },
      { id: 301 },
    ]);
    await expect.element(hero().getByText(PROCESSING)).not.toBeInTheDocument();
    expect(heroPicture().element().getAttribute("src")).toBe(
      ready.meta.availableSizes.original.url
    );
  });

  it("an error answer to imageStatus shows the 'could not be processed' text and ends the poll (AG-UP12)", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    const pollIntervals = watchPollInterval();
    const r = renderUpdate(imageInStatus(ImageStatus.PROCESSING), {
      errors: [{ message: "Image not found" }],
    });
    await expect.element(hero().getByText(PROCESSING)).toBeVisible();
    expect(r.apollo.callsOf("imageStatus")).toHaveLength(0);
    // exactly one poll interval is alive
    await expect.poll(pollIntervals).toBe(1);

    vi.advanceTimersByTime(5_000);

    await expect.poll(() => r.apollo.callsOf("imageStatus").length).toBe(1);
    await expect.element(hero().getByText(PROCESSING_FAILED)).toBeVisible();

    await expect.poll(pollIntervals).toBe(0);
    vi.advanceTimersByTime(30_000);

    await expect.element(hero().getByText(PROCESSING_FAILED)).toBeVisible();
    expect(r.apollo.callsOf("imageStatus")).toHaveLength(1);
  });

  describe("under StrictMode", () => {
    it("a PROCESSING image that still answers PROCESSING is polled again and shows the picture once the second poll answers READY (AG-UP12)", async () => {
      vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
      const pollIntervals = watchPollInterval();
      let answers = 0;
      const r = renderUpdate(
        imageInStatus(ImageStatus.PROCESSING),
        (v) => {
          answers += 1;
          return {
            data: {
              imageStatus: {
                id: v.id,
                status:
                  answers === 1 ? ImageStatus.PROCESSING : ImageStatus.READY,
                meta: ready.meta,
              },
            },
          };
        },
        true
      );
      await expect.element(hero().getByText(PROCESSING)).toBeVisible();
      await expect.poll(pollIntervals).toBe(1);

      vi.advanceTimersByTime(5_000);
      await expect.poll(() => r.apollo.callsOf("imageStatus").length).toBe(1);
      await expect.element(hero().getByText(PROCESSING)).toBeVisible();
      await expect.element(heroPicture()).not.toBeInTheDocument();

      vi.advanceTimersByTime(5_000);
      await expect.poll(() => r.apollo.callsOf("imageStatus").length).toBe(2);

      await expect.element(heroPicture()).toBeVisible();
      expect(r.apollo.callsOf("imageStatus").map((c) => c.variables)).toEqual([
        { id: 301 },
        { id: 301 },
      ]);
      await expect
        .element(hero().getByText(PROCESSING))
        .not.toBeInTheDocument();
      expect(heroPicture().element().getAttribute("src")).toBe(
        ready.meta.availableSizes.original.url
      );
    });

    it("an error answer to imageStatus shows the 'could not be processed' text and ends the poll (AG-UP12)", async () => {
      vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
      const pollIntervals = watchPollInterval();
      const r = renderUpdate(
        imageInStatus(ImageStatus.PROCESSING),
        { errors: [{ message: "Image not found" }] },
        true
      );
      await expect.element(hero().getByText(PROCESSING)).toBeVisible();
      expect(r.apollo.callsOf("imageStatus")).toHaveLength(0);
      // under StrictMode the effect runs twice; exactly one poll interval stays alive
      await expect.poll(pollIntervals).toBe(1);

      vi.advanceTimersByTime(5_000);

      await expect.poll(() => r.apollo.callsOf("imageStatus").length).toBe(1);
      await expect.element(hero().getByText(PROCESSING_FAILED)).toBeVisible();

      await expect.poll(pollIntervals).toBe(0);
      vi.advanceTimersByTime(30_000);

      await expect.element(hero().getByText(PROCESSING_FAILED)).toBeVisible();
      expect(r.apollo.callsOf("imageStatus")).toHaveLength(1);
    });
  });
});
