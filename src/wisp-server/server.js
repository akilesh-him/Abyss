import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { uvPath } from "@titaniumnetwork-dev/ultraviolet";
import { server as wisp } from "@mercuryworkshop/wisp-js/server";
import { upstreamWispOptions } from "../server/upstream-proxy.mjs";

const wispOptions = upstreamWispOptions(process.env);

const srv = http.createServer((req, res) => {
  // Serve Ultraviolet static files natively
  if (req.url.startsWith("/uv/")) {
    const targetFile = req.url.split("?")[0].slice("/uv/".length);
    const uvRoot = path.resolve(uvPath);
    const filePath = path.resolve(uvRoot, targetFile);
    if (filePath !== uvRoot && !filePath.startsWith(uvRoot + path.sep)) {
      res.writeHead(404, { "Content-Type": "text/plain" });
      res.end("Not Found");
      return;
    }

    fs.readFile(filePath, (err, data) => {
      if (err) {
        res.writeHead(404, { "Content-Type": "text/plain" });
        res.end("Not Found");
        return;
      }
      
      // Basic MIME type checking for UV scripts
      let contentType = "application/javascript";
      if (filePath.endsWith(".json")) contentType = "application/json";
      
      res.writeHead(200, { "Content-Type": contentType });
      res.end(data);
    });
    return;
  }

  // Your default route fallback
  res.writeHead(200, { "Content-Type": "text/plain" });
  res.end("ok");
});

srv.on("upgrade", (req, socket, head) => {
  if (req.url.startsWith("/wisp/")) wisp.routeRequest(req, socket, head, wispOptions);
  else socket.end();
});

srv.listen(process.env.PORT || 8080, () => {
  console.log(`Server listening on port ${process.env.PORT || 8080}`);
});
