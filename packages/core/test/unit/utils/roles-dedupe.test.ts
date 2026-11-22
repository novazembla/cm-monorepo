/**
 * Role registry: adding the same extension or permission twice keeps one entry.
 * Works on a fresh registry built from the real methods, so the app's role matrix
 * (pinned by the contract snapshot) is never touched.
 */
import { describe, expect, it } from "vitest";
import { roles, type Roles } from "@culturemap/core";

const freshRegistry = (): Roles => ({ ...roles, roles: {} });

describe("role registry dedupe", () => {
  it("extending a role once lists the extended role once", () => {
    const r = freshRegistry();
    r.add("editor", ["eventRead"]);
    r.add("contributor", ["eventCreate"]);
    r.extend("editor", "contributor");
    expect(r.getExtendedRoles("editor")).toEqual(["editor", "contributor"]);
  });

  it("extending a role twice with the same role lists it once", () => {
    const r = freshRegistry();
    r.add("editor", ["eventRead"]);
    r.add("contributor", ["eventCreate"]);
    r.extend("editor", "contributor");
    r.extend("editor", ["contributor"]);
    expect(r.getExtendedRoles("editor")).toEqual(["editor", "contributor"]);
  });

  it("permission lookups return each permission once, also after adding it twice", () => {
    const r = freshRegistry();
    r.add("editor", ["eventRead", "eventRead"]);
    r.addPermissions("editor", "eventRead");
    expect(r.getOwnPermissions("editor")).toEqual(["eventRead"]);
    expect(r.getExtendedPermissions("editor")).toEqual(["eventRead"]);
  });

  it("adding a permission twice stores it once on the role itself", () => {
    const r = freshRegistry();
    r.add("editor", ["eventRead"]);
    r.addPermissions("editor", "eventRead");
    r.addPermissions("editor", ["eventRead", "eventRead"]);
    expect(r.roles.editor?.permissions).toEqual(["eventRead"]);
  });
});
