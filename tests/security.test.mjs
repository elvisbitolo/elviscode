import test from "node:test";
import assert from "node:assert/strict";
import { readJsonBody } from "../src/lib/request-body.js";
import { validateToolArguments } from "../src/lib/tool-validation.js";

test("readJsonBody parses valid JSON within the byte limit", async () => {
  const request = new Request("https://example.test/api", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ message: "hello" }),
  });

  const result = await readJsonBody(request, 128);
  assert.equal(result.ok, true);
  assert.deepEqual(result.value, { message: "hello" });
});

test("readJsonBody rejects a declared oversized body before reading", async () => {
  const request = new Request("https://example.test/api", {
    method: "POST",
    headers: { "content-type": "application/json", "content-length": "1024" },
    body: "{}",
  });

  const result = await readJsonBody(request, 64);
  assert.equal(result.ok, false);
  assert.equal(result.status, 413);
});

test("readJsonBody enforces the byte limit for streamed bodies", async () => {
  const request = new Request("https://example.test/api", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: new ReadableStream({
      start(controller) {
        controller.enqueue(new TextEncoder().encode('{"payload":"' + "x".repeat(128) + '"}'));
        controller.close();
      },
    }),
    duplex: "half",
  });

  const result = await readJsonBody(request, 64);
  assert.equal(result.ok, false);
  assert.equal(result.status, 413);
});

test("readJsonBody rejects malformed JSON", async () => {
  const request = new Request("https://example.test/api", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: "{invalid",
  });

  const result = await readJsonBody(request, 64);
  assert.equal(result.ok, false);
  assert.equal(result.status, 400);
});

const schema = {
  parameters: {
    type: "object",
    required: ["code"],
    additionalProperties: false,
    properties: {
      code: { type: "string", maxLength: 20 },
      mode: { type: "string", enum: ["safe", "strict"] },
      count: { type: "integer" },
    },
  },
};

test("tool argument validation accepts valid arguments", () => {
  assert.equal(validateToolArguments(schema, { code: "console.log(1)", mode: "safe", count: 2 }), null);
});

test("tool argument validation rejects missing, unknown, mistyped, and oversized arguments", () => {
  assert.match(validateToolArguments(schema, {}), /Missing argument/);
  assert.match(validateToolArguments(schema, { code: "ok", unexpected: true }), /Unknown argument/);
  assert.match(validateToolArguments(schema, { code: 42 }), /must be a string/);
  assert.match(validateToolArguments(schema, { code: "x".repeat(21) }), /too long/);
  assert.match(validateToolArguments(schema, { code: "ok", mode: "unsafe" }), /unsupported value/);
  assert.match(validateToolArguments(schema, { code: "ok", count: 1.5 }), /safe integer/);
});
