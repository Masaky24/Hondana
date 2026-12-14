// SPDX-License-Identifier: MPL-2.0
const fs = require("node:fs");
const path = require("node:path");
const { spawn } = require("node:child_process");
const { once } = require("node:events");
const { createInterface } = require("node:readline");

const app = path.resolve(process.env.HONDANA_TEST_PACKAGE || path.join(__dirname, "..", "..", "..", "Final"));
const scratch = path.resolve(process.env.HONDANA_TEST_SCRATCH || path.join(__dirname, "..", "..", "pruebas"));
const python = path.join(app, "python", "python.exe");
const motor = path.join(app, "runtime", "suwayomi");

function newProfile(name) {
  fs.mkdirSync(scratch, { recursive: true });
  const folder = fs.mkdtempSync(path.join(scratch, name + "-"));
  fs.writeFileSync(path.join(folder, "server.conf"), "server.kcefEnabled = false\n");
  return folder;
}

function bridge(profile, { bundle = motor, offline = false } = {}) {
  const env = { ...process.env };
  if (offline) {
    env.JAVA_TOOL_OPTIONS = "-Dhttp.proxyHost=127.0.0.1 -Dhttp.proxyPort=1 -Dhttps.proxyHost=127.0.0.1 -Dhttps.proxyPort=1";
  }
  const child = spawn(python, ["-X", "utf8", "-B", "-m", "desktop.server", "--bundle",
    bundle, "--data", profile], { cwd:app, env, windowsHide:true });
  let errors = "";
  child.stderr.on("data", (chunk) => { errors = (errors + chunk).slice(-4000); });
  const exited = once(child, "close");
  const console = createInterface({ input:child.stdout });
  return {
    child,
    exited,
    ready: Promise.race([once(console, "line"), exited.then(() => [])]).then(([endpoint]) => endpoint),
    errors: () => errors,
    async stop() {
      if (!child.stdin.destroyed) child.stdin.end();
      return (await exited)[0];
    },
  };
}

async function request(base, route, params = {}, options = {}) {
  const url = new URL("client/" + route, base);
  url.search = new URLSearchParams(params);
  const { method = "GET", json } = options;
  let { body } = options;
  const headers = method === "POST" ? { Origin:url.origin } : {};
  if (json !== undefined) {
    body = JSON.stringify(json);
    headers["Content-Type"] = "application/json";
  } else if (body) headers["Content-Type"] = "application/octet-stream";
  const reply = await fetch(url, { method, headers, body, signal:AbortSignal.timeout(90000) });
  return { status:reply.status, data:await reply.json() };
}

module.exports = { app, python, motor, newProfile, request, bridge };
