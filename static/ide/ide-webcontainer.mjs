/* Dev Workspace — StackBlitz WebContainers.
 *
 * WebContainers need SharedArrayBuffer, which needs the page to be
 * cross-origin isolated:
 *   Cross-Origin-Opener-Policy: same-origin
 *   Cross-Origin-Embedder-Policy: require-corp
 * server.mjs sends those for /ide.html, and _headers does the same on static
 * hosts. On a host that cannot set headers the page explains the fix instead
 * of booting a broken container.
 *
 * Optional commercial API key: put it in the meta tag
 * `<meta name="webcontainer-api-key" content="...">` (or set
 * window.WEBCONTAINER_API_KEY before this module loads).
 */
import { WebContainer } from "/ide/vendor/webcontainer-api/index.js";

const $ = (id) => document.getElementById(id);
const terminal = $("terminal");
const editor = $("editor");
const preview = $("preview");
const status = $("head-status");
const runStatus = $("run-status");

let container = null;
let serverUrl = "";

const INDEX_HTML = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>WebContainer app</title>
  <style>
    body { margin:0; min-height:100dvh; display:grid; place-items:center; background:#0b0f17; color:#eef1fa; font:16px system-ui; }
    h1 { margin:0 0 8px; }
    button { padding:10px 18px; border:0; border-radius:10px; background:#8b7cff; color:#fff; font:inherit; cursor:pointer; }
  </style>
</head>
<body>
  <main>
    <h1>Hello from WebContainers</h1>
    <p>Edit <code>index.html</code>, press Save, then Run again.</p>
    <button id="go">Count: <b id="n">0</b></button>
  </main>
  <script>
    let n = 0;
    go.addEventListener("click", () => { n += 1; document.getElementById("n").textContent = n; });
  </script>
</body>
</html>`;

const SERVER_JS = `import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname } from "node:path";

const types = { ".html": "text/html", ".css": "text/css", ".js": "text/javascript", ".json": "application/json", ".svg": "image/svg+xml" };

createServer(async (req, res) => {
  try {
    const url = new URL(req.url, "http://localhost");
    const file = url.pathname === "/" ? "index.html" : url.pathname.slice(1);
    const data = await readFile(file);
    res.writeHead(200, { "content-type": types[extname(file)] || "application/octet-stream" });
    res.end(data);
  } catch {
    res.writeHead(404).end("not found");
  }
}).listen(3000, () => console.log("listening on 3000"));
`;

const PACKAGE_JSON = JSON.stringify({ name: "abyss-workspace", private: true, type: "module", scripts: { start: "node server.js" } }, null, 2);

function write(line) {
  // npm and node colour their output; the terminal here is plain text.
  terminal.textContent += line.replace(/\u001b\[[0-9;?]*[A-Za-z]/g, "").replace(/\u001b\][^\u0007]*\u0007/g, "") + "\n";
  terminal.scrollTop = terminal.scrollHeight;
}

function setStatus(text) {
  status.textContent = text;
}

function explain(message) {
  const notice = document.createElement("div");
  notice.className = "notice";
  notice.innerHTML =
    "<h1>Dev Workspace needs two response headers</h1>" +
    "<p>" + message + "</p>" +
    "<ul>" +
    "<li><code>Cross-Origin-Opener-Policy: same-origin</code></li>" +
    "<li><code>Cross-Origin-Embedder-Policy: require-corp</code></li>" +
    "</ul>" +
    "<p>The Node server already sends them for <code>/ide.html</code>. On static hosts they are configured in <code>_headers</code>; Surge/Cloudflare/Render support that file. Then reload this page.</p>" +
    "<p>Cross-origin isolation blocks third-party embeds, so this page is kept separate from the main site.</p>";
  document.querySelector("main").replaceWith(notice);
  setStatus("headers required");
}

async function boot() {
  if (!window.crossOriginIsolated || typeof SharedArrayBuffer === "undefined") {
    explain("This page is not cross-origin isolated right now.");
    return null;
  }
  const key = (document.querySelector('meta[name="webcontainer-api-key"]')?.content || window.WEBCONTAINER_API_KEY || "").trim();
  if (key) {
    try {
      WebContainer.configureAPIKey(key);
      write("API key configured.");
    } catch (error) {
      write("API key rejected: " + error.message);
    }
  }
  setStatus("booting…");
  const instance = await WebContainer.boot({ coep: "require-corp" });
  instance.on("server-ready", (port, url) => {
    serverUrl = url;
    preview.src = url;
    runStatus.textContent = "listening on " + port;
    setStatus("running");
    write("Server ready at " + url);
  });
  instance.on("error", (error) => write("error: " + (error.message || error)));
  return instance;
}

async function mountProject(instance, html) {
  await instance.mount({
    "package.json": { file: { contents: PACKAGE_JSON } },
    "server.js": { file: { contents: SERVER_JS } },
    "index.html": { file: { contents: html } },
  });
}

async function start() {
  terminal.textContent = "";
  runStatus.textContent = "";
  try {
    container ||= await boot();
    if (!container) return;
    setStatus("mounting project…");
    await mountProject(container, editor.value || INDEX_HTML);
    const install = await container.spawn("npm", ["install"]);
    install.output.pipeTo(new WritableStream({ write: (data) => write(data.trimEnd()) }));
    const code = await install.exit;
    if (code !== 0) {
      write("npm install exited with code " + code);
      return;
    }
    setStatus("starting server…");
    const server = await container.spawn("npm", ["start"]);
    server.output.pipeTo(new WritableStream({ write: (data) => write(data.trimEnd()) }));
    server.exit.then((statusCode) => write("server exited: " + statusCode));
  } catch (error) {
    write("start failed: " + (error && error.message ? error.message : error));
    setStatus("failed");
  }
}

editor.value = INDEX_HTML;
$("save").addEventListener("click", async () => {
  if (!container) return write("Container not ready yet.");
  await container.fs.writeFile("index.html", editor.value);
  write("Saved index.html");
  if (serverUrl) preview.src = serverUrl + "?t=" + Date.now();
});
$("restart").addEventListener("click", () => location.reload());

start();
