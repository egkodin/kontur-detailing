import { test } from "node:test";
import assert from "node:assert/strict";
import { catalogSchema, classes, demoCatalog, initialSelection } from "../shared/catalog.ts";
import { applyBundle, calculate } from "../shared/pricing.ts";

test("the six classes and different work levels recalculate zone rates", () => {
  assert.deepEqual(classes.map((carClass) => calculate(demoCatalog, { ...initialSelection, carClass }).total), [4680, 5200, 5720, 6240, 7280, 8060]);
  assert.equal(calculate(demoCatalog, {
    ...initialSelection, interior: { ...initialSelection.interior, level: "heavy", zones: ["front", "rear", "front"] },
  }).total, 7540);
});

test("ceramic removes a duplicate add-on and keeps only the complexity premium", () => {
  const quote = calculate(demoCatalog, {
    ...initialSelection, ceramic: "two", extras: ["rain", "rain"],
    polish: { mode: "full", level: "medium", zones: ["hood"] },
  });
  assert.equal(quote.lines.filter((line) => line.id === "extra:rain").length, 1);
  assert.equal(quote.lines.find((line) => line.id === "extra:rain")?.amount, 0);
  assert.equal(quote.lines.find((line) => line.id === "polish")?.amount, 6265);
  assert.equal(quote.subtotal, 47365);
});

test("a full-work bundle takes its own eligible discount and never stacks the studio discount", () => {
  const bundle = demoCatalog.bundles[0];
  const selection = applyBundle(initialSelection, bundle);
  const quote = calculate(demoCatalog, selection);
  assert.equal(quote.discount, 3576);
  assert.equal(quote.total, 26224);
  assert.equal(quote.offer, bundle.name);
  assert.equal(calculate(demoCatalog, applyBundle(selection, bundle)).total, quote.total);
});

test("the fixed complexity surcharge applies once and only on selected work", () => {
  const catalog = structuredClone(demoCatalog);
  catalog.interior.surcharges.light = 700;
  assert.equal(calculate(catalog, initialSelection).total, 5900);
  assert.equal(calculate(catalog, { ...initialSelection, interior: { ...initialSelection.interior, mode: "none" } }).total, 0);
});

test("disabled services, empty selections and the minimum are handled consistently", () => {
  const catalog = structuredClone(demoCatalog);
  catalog.interior.enabled = false;
  assert.equal(calculate(catalog, initialSelection).total, 0);
  const quote = calculate(catalog, { ...initialSelection, extras: ["ozone"] });
  assert.equal(quote.minimumAdjustment, 600);
  assert.equal(quote.total, 2500);
});

test("previously saved catalogs retain prices and get defaults for new classes and flags", () => {
  const { wagon, van, ...classFactors } = demoCatalog.classFactors;
  const { enabled, ...interior } = demoCatalog.interior;
  const legacy = catalogSchema.parse({ ...demoCatalog, interior, classFactors, bundles: undefined });
  assert.equal(legacy.classFactors.sedan, 100);
  assert.equal(legacy.classFactors.wagon, 110);
  assert.equal(legacy.classFactors.van, 150);
  assert.equal(legacy.interior.enabled, true);
});
