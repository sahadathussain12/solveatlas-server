import { test } from "node:test";
import assert from "node:assert/strict";
import { createRateLimit, writeRateLimit } from "../lib/rate-limit.js";

function mockRes() {
  return {
    headers: {},
    statusCode: 200,
    body: null,
    setHeader(k, v) { this.headers[k] = v; },
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
}

test("rate limit allows up to max then returns 429", () => {
  const limiter = createRateLimit({ windowMs: 60000, max: 3 });
  const req = { ip: "1.2.3.4", method: "POST" };
  let passed = 0;
  for (let i = 0; i < 3; i++) {
    const res = mockRes();
    limiter(req, res, () => { passed += 1; });
    assert.equal(res.statusCode, 200);
  }
  assert.equal(passed, 3);
  const res = mockRes();
  let nextCalled = false;
  limiter(req, res, () => { nextCalled = true; });
  assert.equal(nextCalled, false);
  assert.equal(res.statusCode, 429);
  assert.ok(res.body.message);
  assert.ok(res.headers["Retry-After"]);
});

test("rate limit is per key (different IPs do not share)", () => {
  const limiter = createRateLimit({ windowMs: 60000, max: 1 });
  let passed = 0;
  limiter({ ip: "1.1.1.1", method: "POST" }, mockRes(), () => { passed += 1; });
  limiter({ ip: "2.2.2.2", method: "POST" }, mockRes(), () => { passed += 1; });
  assert.equal(passed, 2);
});

test("writeRateLimit lets reads through unlimited", () => {
  const limiter = writeRateLimit({ windowMs: 60000, max: 1 });
  let passed = 0;
  for (let i = 0; i < 10; i++) {
    limiter({ ip: "9.9.9.9", method: "GET" }, mockRes(), () => { passed += 1; });
  }
  assert.equal(passed, 10);
  // ...but writes are limited.
  limiter({ ip: "9.9.9.9", method: "POST" }, mockRes(), () => { passed += 1; });
  const res = mockRes();
  limiter({ ip: "9.9.9.9", method: "POST" }, res, () => { passed += 1; });
  assert.equal(passed, 11);
  assert.equal(res.statusCode, 429);
});
