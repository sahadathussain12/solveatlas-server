import { test } from "node:test";
import assert from "node:assert/strict";
import {
  cleanStr, validateTags, validateImageUrls, validateCountry,
  validateEmail, validateUsername, validateWebsite, parsePage,
  isDefaultCategory, CATEGORY_NAMES,
} from "../lib/validate.js";
import { COUNTRIES, isCountry } from "../lib/countries.js";

test("cleanStr rejects non-strings instead of crashing", () => {
  assert.ok(cleanStr(123, { field: "Title", required: true }).error);
  assert.ok(cleanStr({ a: 1 }, { field: "Title", required: true }).error);
  assert.ok(cleanStr(null, { field: "Title", required: true }).error);
  assert.equal(cleanStr("  hello  ", { field: "Title", required: true }).value, "hello");
});

test("cleanStr enforces min and max", () => {
  assert.ok(cleanStr("abc", { field: "Title", min: 5, max: 140, required: true }).error);
  assert.ok(cleanStr("x".repeat(141), { field: "Title", min: 5, max: 140, required: true }).error);
  assert.equal(cleanStr("", { field: "Bio", max: 500 }).value, "");
});

test("validateTags caps at 8 and normalises", () => {
  assert.deepEqual(validateTags([" WiFi ", "wifi", "Router"]).value, ["wifi", "router"]);
  assert.ok(validateTags(Array(9).fill("a")).error);
  assert.ok(validateTags("wifi").error);
  assert.ok(validateTags([42]).error);
  assert.deepEqual(validateTags(undefined).value, []);
});

test("validateImageUrls requires https and max 4", () => {
  assert.deepEqual(
    validateImageUrls({ imageUrls: ["https://example.com/a.jpg"] }).value,
    ["https://example.com/a.jpg"]
  );
  assert.deepEqual(
    validateImageUrls({ images: ["https://example.com/b.jpg"] }).value,
    ["https://example.com/b.jpg"]
  );
  assert.ok(validateImageUrls({ imageUrls: ["http://example.com/a.jpg"] }).error);
  assert.ok(validateImageUrls({ imageUrls: ["not a url"] }).error);
  assert.ok(validateImageUrls({ imageUrls: Array(5).fill("https://e.com/a.jpg") }).error);
});

test("country list includes required countries and Other", () => {
  for (const c of ["Bangladesh", "India", "Pakistan", "Nepal", "Sri Lanka", "Other"]) {
    assert.ok(COUNTRIES.includes(c), c);
    assert.ok(isCountry(c), c);
  }
  assert.equal(validateCountry("Bangladesh", { required: true }).value, "Bangladesh");
  assert.ok(validateCountry("BD", { required: true }).error);
  assert.ok(validateCountry("", { required: true }).error);
  assert.equal(validateCountry("").value, "");
});

test("default categories are the 8 contract categories", () => {
  assert.deepEqual(CATEGORY_NAMES, [
    "Technology", "Software", "Internet", "Education",
    "Home", "Business", "Daily Life", "Travel",
  ]);
  assert.ok(isDefaultCategory("Technology"));
  assert.ok(!isDefaultCategory("Cooking"));
});

test("email, username and website validation", () => {
  assert.equal(validateEmail("a@b.com").value, "a@b.com");
  assert.ok(validateEmail("not-an-email").error);
  assert.equal(validateUsername("Sahadat_12").value, "sahadat_12");
  assert.ok(validateUsername("ab").error);
  assert.ok(validateUsername("has space").error);
  assert.equal(validateWebsite("https://example.com").value, "https://example.com");
  assert.ok(validateWebsite("javascript:alert(1)").error);
  assert.equal(validateWebsite("").value, "");
});

test("parsePage clamps page and limit", () => {
  assert.deepEqual(parsePage({}), { page: 1, limit: 12, skip: 0 });
  assert.deepEqual(parsePage({ page: "3", limit: "10" }), { page: 3, limit: 10, skip: 20 });
  assert.equal(parsePage({ limit: "999" }).limit, 50);
  assert.equal(parsePage({ page: "-2" }).page, 1);
  assert.equal(parsePage({ page: "abc", limit: "xyz" }).page, 1);
});
