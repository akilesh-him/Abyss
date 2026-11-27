# Abyss Local AI Chat

A self-contained static chat that runs `@mlc-ai/web-llm` entirely in the
visitor's browser. There is no build step, API key, login, or backend.

## Run locally

Serve this directory over HTTP (ES modules and WebGPU need a real origin;
`file://` is not enough):

```bash
cd local-ai-chat
python -m http.server 8080
# open http://localhost:8080
```

The first click on **Download & start** downloads the selected model through the
public MLC CDN and lets the browser cache it. Inference then runs on WebGPU.
The page shows a clear notice if `navigator.gpu` or a GPU adapter is unavailable.

Models:

- Qwen2.5-3B-Instruct-q4f16_1-MLC (default)
- Llama-3.2-3B-Instruct-q4f16_1-MLC
- SmolLM2-1.7B-Instruct-q4f16_1-MLC (smaller/faster)

## Deploy to Wasmer Edge

The app root contains `index.html`, `style.css`, `app.js` and `app.yaml`.
`wasmer.toml` mounts the `public/` directory (a mirror of those files) as
Static Web Server's `/public` volume, and `settings/config.toml` configures the
server. After editing a root file, refresh the packaged mirror:

```bash
cp index.html style.css app.js public/
```

Then deploy:

```bash
cd local-ai-chat
wasmer login
wasmer deploy
```

If Wasmer asks for a different namespace, update the package name in
`wasmer.toml` and the app name/owner in `app.yaml` to match the account running
the deploy.

## Notes

- Model downloads are large (roughly 1–3 GB depending on the model) and are
  cached by the browser; subsequent visits load from cache.
- The model CDN and WebGPU are required. No conversation data is uploaded by
  this app.
- The chat keeps conversation history in memory only. **Clear chat** resets it.
