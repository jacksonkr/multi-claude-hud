import { test } from "node:test";
import assert from "node:assert/strict";
import { INFRA_CHILD } from "../lib/localscan.mjs";

test("Claude's own infrastructure children are not background tasks", () => {
  // MCP servers.
  assert.ok(INFRA_CHILD.test("uvx mcp-proxy-for-aws@latest https://aws-mcp.us-east-1.api.aws/mcp"));
  assert.ok(INFRA_CHILD.test('cmd.exe /d /s /c "npx -y flanvas-mcp"'));
  // Claude's embedded ripgrep search server (a long-lived claude.exe child).
  assert.ok(INFRA_CHILD.test("rg --ant-search-server"));
});

test("real background work still counts as a background task", () => {
  assert.equal(INFRA_CHILD.test('"C:\\Program Files\\Git\\bin\\bash.exe" -c "npm run dev"'), false);
  assert.equal(INFRA_CHILD.test("node server.js"), false);
  // A plain ripgrep search the user runs is not the search *server*.
  assert.equal(INFRA_CHILD.test("rg TODO src"), false);
});
