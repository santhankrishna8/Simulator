import { spawn, type ChildProcess } from "node:child_process";
import { connect } from "node:net";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, expect, it } from "vitest";

const PORT = 20_000 + Math.floor(Math.random() * 20_000);
const url = `http://127.0.0.1:${PORT}`;
const auth = { authorization: "Bearer a-test-token-1234567" };
let server: ChildProcess;

beforeAll(async () => {
  server = spawn(process.execPath, [fileURLToPath(new URL("./server.mjs", import.meta.url))], { env: { ...process.env, PORT: String(PORT), COMPILE_TOKEN: "a-test-token-1234567" }, stdio: ["ignore", "pipe", "ignore"] });
  await new Promise((r) => server.stdout!.once("data", r));
});
afterAll(() => void server.kill());

it("asks for the token", async () => {
  expect((await fetch(`${url}/compile`, { method: "POST", body: "{}" })).status).toBe(401);
});

it("survives a visitor who hangs up half way through sending", async () => {
  await new Promise<void>((done) => {
    const s = connect(PORT, "127.0.0.1", () => {
      s.write(`POST /compile HTTP/1.1\r\nhost: x\r\nauthorization: ${auth.authorization}\r\ncontent-length: 1000\r\n\r\n{"sketch":`);
      setTimeout(() => { s.destroy(); done(); }, 100);
    });
  });
  await new Promise((r) => setTimeout(r, 200));
  expect(server.exitCode).toBeNull();
  expect((await fetch(`${url}/health`)).status).toBe(200);
});

it("answers a sketch that is too large, rather than cutting the line", async () => {
  const res = await fetch(`${url}/compile`, { method: "POST", headers: auth, body: JSON.stringify({ sketch: "x".repeat(3_000_000) }) });
  expect(res.status).toBe(413);
});
