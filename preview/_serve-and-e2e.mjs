/* Serves the built app on a free port, runs the Playwright suite against it,
   and shuts the server down whatever the outcome — so the port is never left
   held by a previous run. */
import { spawn } from "node:child_process";
import net from "node:net";

const freePort = () => new Promise((res) => {
  const s = net.createServer();
  s.listen(0, () => { const p = s.address().port; s.close(() => res(p)); });
});

const port = await freePort();
const server = spawn("npx", ["vite", "preview", "--port", String(port), "--strictPort"], {
  stdio: "ignore", shell: true,
});

const ready = async () => {
  for (let i = 0; i < 40; i += 1) {
    try {
      const r = await fetch(`http://localhost:${port}`);
      if (r.ok) return true;
    } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 250));
  }
  return false;
};

let code = 1;
try {
  if (!await ready()) throw new Error("preview server did not start");
  const test = spawn("node", ["preview/_e2e.mjs"], {
    stdio: "inherit", env: { ...process.env, E2E_URL: `http://localhost:${port}` },
  });
  code = await new Promise((res) => test.on("exit", res));
} finally {
  server.kill();
  /* vite spawns a child on Windows; make sure the port is released */
  if (process.platform === "win32" && server.pid) {
    spawn("taskkill", ["/pid", String(server.pid), "/T", "/F"], { stdio: "ignore" });
  }
}
process.exit(code);
