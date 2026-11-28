import { describe, expect, it } from "vitest";
import { canEdit, canManage, canView, getAccess, getRole } from "@/lib/access";

const doc = {
  owner: "alice",
  shares: [
    { user: "bob", role: "editor" as const },
    { user: "carol", role: "viewer" as const },
  ],
};

describe("access rules", () => {
  it("resolves each user's role on a document", () => {
    expect(getRole(doc, "alice")).toBe("owner");
    expect(getRole(doc, "bob")).toBe("editor");
    expect(getRole(doc, "carol")).toBe("viewer");
    expect(getRole(doc, "mallory")).toBeNull();
  });

  it("maps roles to permissions", () => {
    const table = ["owner", "editor", "viewer", null] as const;
    expect(table.map(canView)).toEqual([true, true, true, false]);
    expect(table.map(canEdit)).toEqual([true, true, false, false]);
    expect(table.map(canManage)).toEqual([true, false, false, false]);
  });

  it("applies 'anyone with the link' only when enabled, below direct shares", () => {
    const linked = { ...doc, linkAccess: { enabled: true, role: "editor" as const } };
    expect(getAccess(linked, "mallory")).toEqual({ role: "editor", via: "link" });
    expect(getAccess(linked, "carol")).toEqual({ role: "viewer", via: "direct" }); // direct share wins
    expect(getAccess({ ...doc, linkAccess: { enabled: false, role: "editor" } }, "mallory")).toBeNull();
  });

  it("compares ids by value, so Mongo ObjectIds work", () => {
    const objectIdLike = { toString: () => "alice" };
    expect(getRole({ owner: objectIdLike, shares: [] }, "alice")).toBe("owner");
  });
});
