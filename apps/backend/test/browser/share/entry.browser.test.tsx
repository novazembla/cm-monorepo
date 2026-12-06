/**
 * Which app a page load starts: the edit link page on `/share`, the admin app elsewhere, and the
 * admin session's tab channel that stays closed on the edit link page.
 */
import { describe, expect, it } from "vitest";

import { loadRoot } from "~/appRoot";
import { openSessionChannel } from "~/services/sessionShare";
import { isShareEntry } from "~/share/shareEntry";

describe("The entry switch", () => {
  it("takes /share, with or without a trailing slash, and nothing else", () => {
    expect(isShareEntry("/share")).toBe(true);
    expect(isShareEntry("/share/")).toBe(true);
    expect(isShareEntry("/")).toBe(false);
    expect(isShareEntry("/events")).toBe(false);
    expect(isShareEntry("/share-links")).toBe(false);
    expect(isShareEntry("/events/share")).toBe(false);
    expect(isShareEntry(undefined)).toBe(false);
  });

  it("reads the path of the page by default", () => {
    // the test page is not the edit link page
    expect(isShareEntry()).toBe(false);
  });

  it("starts the edit link page on /share and the admin app elsewhere", async () => {
    const share = await loadRoot("/share");
    const admin = await loadRoot("/events");
    const home = await loadRoot("/");

    expect(share.name).toBe("ShareApp");
    expect(admin.name).toBe("App");
    expect(home).toBe(admin);
    expect(share).not.toBe(admin);
  });

  it("opens no tab channel on the edit link page, and one in the admin app", () => {
    expect(openSessionChannel(true)).toBeNull();

    const channel = openSessionChannel(false);
    expect(channel).toBeInstanceOf(BroadcastChannel);
    expect(channel?.name).toBe("cm-admin-session");
    channel?.close();
  });
});
