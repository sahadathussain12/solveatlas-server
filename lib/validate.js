// Shared input validation. Every helper returns { value } or { error }
// so routes never call .trim() on unchecked JSON (numbers/objects used
// to crash routes with a 500).
import { COUNTRIES, isCountry } from "./countries.js";

export { COUNTRIES, isCountry };

// Default categories, used until an admin creates categories in the DB.
export const DEFAULT_CATEGORIES = [
  { name: "Technology", icon: "💻", desc: "Devices, gadgets and tech trouble" },
  { name: "Software", icon: "🧩", desc: "Apps, code and software errors" },
  { name: "Internet", icon: "🌐", desc: "Wi-Fi, websites and online services" },
  { name: "Education", icon: "📚", desc: "Study, exams and learning" },
  { name: "Home", icon: "🏠", desc: "Household and family problems" },
  { name: "Business", icon: "💼", desc: "Work, money and small business" },
  { name: "Daily Life", icon: "☀️", desc: "Everyday life problems" },
  { name: "Travel", icon: "✈️", desc: "Trips, transport and places" },
];
export const CATEGORY_NAMES = DEFAULT_CATEGORIES.map((c) => c.name);
export const isDefaultCategory = (v) => typeof v === "string" && CATEGORY_NAMES.includes(v);

// cleanStr(value, { field, min, max, required })
// - required: missing/empty is an error
// - optional: missing/empty becomes "" (or undefined when allowUndefined)
export function cleanStr(value, { field = "Field", min = 0, max = 5000, required = false } = {}) {
  if (value === undefined || value === null || value === "") {
    if (required) return { error: `${field} is required.` };
    return { value: "" };
  }
  if (typeof value !== "string") return { error: `${field} must be text.` };
  const trimmed = value.trim();
  if (required && trimmed.length < Math.max(min, 1)) {
    return { error: min > 1 ? `${field} must be at least ${min} characters.` : `${field} is required.` };
  }
  if (!required && trimmed.length > 0 && trimmed.length < min) {
    return { error: `${field} must be at least ${min} characters.` };
  }
  if (trimmed.length > max) return { error: `${field} is too long (max ${max} characters).` };
  return { value: trimmed };
}

export function validateTags(tags) {
  if (tags === undefined || tags === null) return { value: [] };
  if (!Array.isArray(tags)) return { error: "Tags must be a list." };
  if (tags.length > 8) return { error: "Use at most 8 tags." };
  const out = [];
  for (const tag of tags) {
    if (typeof tag !== "string") return { error: "Each tag must be text." };
    const t = tag.trim().toLowerCase();
    if (!t) continue;
    if (t.length > 30) return { error: "Each tag must be at most 30 characters." };
    if (!out.includes(t)) out.push(t);
  }
  return { value: out };
}

// Accepts imageUrls or images (older field name). https URLs only, max 4.
export function validateImageUrls(body) {
  const raw = body?.imageUrls !== undefined ? body.imageUrls : body?.images;
  if (raw === undefined || raw === null) return { value: [] };
  if (!Array.isArray(raw)) return { error: "Images must be a list of URLs." };
  if (raw.length > 4) return { error: "Use at most 4 images." };
  const out = [];
  for (const url of raw) {
    if (typeof url !== "string") return { error: "Each image must be a URL." };
    const u = url.trim();
    if (!u) continue;
    let parsed;
    try { parsed = new URL(u); } catch { return { error: "Each image must be a valid URL." }; }
    if (parsed.protocol !== "https:") return { error: "Image URLs must start with https://." };
    if (u.length > 2000) return { error: "Image URL is too long." };
    out.push(u);
  }
  return { value: out };
}

export function validateCountry(value, { required = false } = {}) {
  if (value === undefined || value === null || value === "") {
    return required ? { error: "Country is required." } : { value: "" };
  }
  if (!isCountry(value)) return { error: "Choose a valid country." };
  return { value };
}

export function validateEmail(value) {
  const r = cleanStr(value, { field: "Email", max: 254, required: true });
  if (r.error) return r;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(r.value)) return { error: "Enter a valid email address." };
  return r;
}

// Username slug: lowercase letters, numbers, hyphen, underscore; 3-30.
export function validateUsername(value) {
  if (typeof value !== "string") return { error: "Username must be text." };
  const u = value.trim().toLowerCase();
  if (!/^[a-z0-9][a-z0-9_-]{2,29}$/.test(u)) {
    return { error: "Username must be 3-30 characters: lowercase letters, numbers, - or _." };
  }
  return { value: u };
}

export function validateWebsite(value) {
  if (value === undefined || value === null || value === "") return { value: "" };
  if (typeof value !== "string") return { error: "Website must be a URL." };
  const u = value.trim();
  if (u.length > 500) return { error: "Website URL is too long." };
  let parsed;
  try { parsed = new URL(u); } catch { return { error: "Website must be a valid URL (https://...)." }; }
  if (!["https:", "http:"].includes(parsed.protocol)) return { error: "Website must start with http:// or https://." };
  return { value: u };
}

// page/limit query params, clamped. limit max 50.
export function parsePage(query, { defaultLimit = 12, maxLimit = 50 } = {}) {
  let page = parseInt(query?.page, 10);
  let limit = parseInt(query?.limit, 10);
  if (!Number.isFinite(page) || page < 1) page = 1;
  if (!Number.isFinite(limit) || limit < 1) limit = defaultLimit;
  if (limit > maxLimit) limit = maxLimit;
  return { page, limit, skip: (page - 1) * limit };
}

export function escapeRegex(s) {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
