import { describe, expect, it } from "vitest";
import { bottomItemsFor, featureItemsFor, navItemsFor } from "./Shell";

// The navigation with every module off is the app's base list, item for item; modules add their
// sections in place and move the phone bar's overflow into More.

describe("navigation and modules", () => {
  it("is the base list for each role with no modules", () => {
    expect(navItemsFor("owner")).toEqual(["time", "reports", "projects", "clients", "tasks", "team", "mcp", "settings"]);
    expect(navItemsFor("member")).toEqual(["time", "reports", "projects", "mcp"]);
    expect(navItemsFor("manager", [])).toEqual(["time", "reports", "projects", "clients", "tasks", "team", "mcp", "settings"]);
    expect(bottomItemsFor(navItemsFor("owner"))).toEqual({ bar: ["time", "reports", "projects", "clients"], more: ["tasks", "team", "mcp", "settings"] });
  });

  it("adds the sections of the modules a person sees", () => {
    const all = ["expenses", "invoices", "estimates"] as const;
    expect(navItemsFor("owner", [...all])).toEqual(["time", "reports", "projects", "clients", "tasks", "team", "mcp", "expenses", "invoices", "estimates", "settings"]);
    expect(navItemsFor("member", ["expenses"])).toEqual(["time", "reports", "projects", "mcp", "expenses"]);
    const owner = bottomItemsFor(navItemsFor("owner", [...all]));
    expect(owner.bar).toEqual(["time", "reports", "projects", "clients"]);
    expect(owner.more).toEqual(["tasks", "team", "mcp", "expenses", "invoices", "estimates", "settings"]);
    expect(bottomItemsFor(navItemsFor("member", ["expenses"]))).toEqual({ bar: ["time", "reports", "projects", "mcp", "expenses"], more: [] });
  });

  it("groups the modules under Other Features, with the ones that are off for owners and admins", () => {
    expect(featureItemsFor("owner")).toEqual([
      { section: "expenses", on: false },
      { section: "invoices", on: false },
      { section: "estimates", on: false },
    ]);
    expect(featureItemsFor("admin", ["invoices"])).toEqual([
      { section: "expenses", on: false },
      { section: "invoices", on: true },
      { section: "estimates", on: false },
    ]);
    expect(featureItemsFor("manager")).toEqual([]);
    expect(featureItemsFor("member", ["expenses"])).toEqual([{ section: "expenses", on: true }]);
  });
});
