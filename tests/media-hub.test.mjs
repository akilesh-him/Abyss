import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { normalizeAudioUrl, youtubeVideoId } from "../js/media-hub.mjs";

test("music tracks accept HTTPS URLs and reject unsafe or malformed URLs", () => {
  assert.equal(normalizeAudioUrl("https://cdn.example.com/song.mp3"), "https://cdn.example.com/song.mp3");
  assert.equal(normalizeAudioUrl("http://cdn.example.com/song.mp3"), null);
  assert.equal(normalizeAudioUrl("javascript:alert(1)"), null);
  assert.equal(normalizeAudioUrl("https://user:pass@example.com/song.mp3"), null);
  assert.equal(normalizeAudioUrl("not a URL"), null);
});

test("YouTube player accepts supported URLs and video IDs only", () => {
  const id = "dQw4w9WgXcQ";
  assert.equal(youtubeVideoId(id), id);
  assert.equal(youtubeVideoId(`https://youtu.be/${id}`), id);
  assert.equal(youtubeVideoId(`https://www.youtube.com/watch?v=${id}`), id);
  assert.equal(youtubeVideoId(`https://m.youtube.com/shorts/${id}`), id);
  assert.equal(youtubeVideoId(`https://youtube.com/embed/${id}`), id);
  assert.equal(youtubeVideoId(`https://youtube.com.evil.example/watch?v=${id}`), null);
  assert.equal(youtubeVideoId(`http://youtube.com/watch?v=${id}`), null);
  assert.equal(youtubeVideoId("not-a-video-id"), null);
});

test("media pages and windowed workspace are wired into the main app", async () => {
  const [html, app, core, windows] = await Promise.all([
    readFile(new URL("../index.html", import.meta.url), "utf8"),
    readFile(new URL("../js/app.js", import.meta.url), "utf8"),
    readFile(new URL("../js/core.js", import.meta.url), "utf8"),
    readFile(new URL("../js/windowed-desktop.js", import.meta.url), "utf8"),
  ]);
  assert.match(html, /id="v-music"/);
  assert.match(html, /id="v-youtube"/);
  assert.match(html, /js\/media-hub\.mjs/);
  assert.match(app, /a === 'music'.*v-music/);
  assert.match(app, /a === 'youtube'.*v-youtube/);
  assert.match(core, /windowed: \{ name: 'Windowed workspace' \}/);
  assert.match(windows, /data-window-action/);
  assert.match(windows, /windowed-maximized/);
  assert.match(windows, /windowed-restore/);
});
