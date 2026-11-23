const MUSIC_STORAGE_KEY = "tardigrade-music-queue";
const YOUTUBE_HOSTS = new Set([
  "youtu.be",
  "www.youtube.com",
  "youtube.com",
  "m.youtube.com",
  "music.youtube.com",
]);
const VIDEO_ID_PATTERN = /^[A-Za-z0-9_-]{11}$/;

export function normalizeAudioUrl(value) {
  try {
    const url = new URL(String(value || "").trim());
    if (url.protocol !== "https:" || url.username || url.password) return null;
    return url.href;
  } catch {
    return null;
  }
}

export function youtubeVideoId(value) {
  const input = String(value || "").trim();
  if (VIDEO_ID_PATTERN.test(input)) return input;
  try {
    const url = new URL(input);
    if (url.protocol !== "https:" || !YOUTUBE_HOSTS.has(url.hostname.toLowerCase())) return null;
    const path = url.pathname.split("/").filter(Boolean);
    let id = "";
    if (url.hostname.toLowerCase() === "youtu.be") id = path[0] || "";
    else if (path[0] === "watch") id = url.searchParams.get("v") || "";
    else if (["embed", "shorts", "live"].includes(path[0])) id = path[1] || "";
    return VIDEO_ID_PATTERN.test(id) ? id : null;
  } catch {
    return null;
  }
}

function initMusic() {
  const form = document.getElementById("music-add-form");
  const nameInput = document.getElementById("music-track-name");
  const urlInput = document.getElementById("music-track-url");
  const status = document.getElementById("music-status");
  const player = document.getElementById("music-player");
  const nowPlaying = document.getElementById("music-now-playing");
  const queueElement = document.getElementById("music-queue");
  const empty = document.getElementById("music-empty");
  if (!form || !player || !queueElement) return;

  let queue = [];
  let activeIndex = -1;

  function setStatus(message) {
    status.textContent = message;
  }

  function saveQueue() {
    try {
      localStorage.setItem(MUSIC_STORAGE_KEY, JSON.stringify(queue));
      return true;
    } catch (error) {
      console.error("Could not save the music queue:", error);
      setStatus("The playlist could not be saved in this browser.");
      return false;
    }
  }

  function renderQueue() {
    queueElement.replaceChildren();
    empty.hidden = queue.length > 0;
    queue.forEach(function (track, index) {
      const item = document.createElement("li");
      item.className = "media-queue-item";
      const play = document.createElement("button");
      play.type = "button";
      play.className = "media-queue-play";
      play.textContent = track.name;
      play.setAttribute("aria-label", "Play " + track.name);
      play.addEventListener("click", function () { playTrack(index); });
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "media-queue-remove";
      remove.textContent = "Remove";
      remove.setAttribute("aria-label", "Remove " + track.name);
      remove.addEventListener("click", function () {
        if (index === activeIndex) {
          player.pause();
          player.removeAttribute("src");
          player.load();
          nowPlaying.textContent = "Choose a track";
          activeIndex = -1;
        } else if (index < activeIndex) {
          activeIndex--;
        }
        queue.splice(index, 1);
        saveQueue();
        renderQueue();
      });
      item.append(play, remove);
      queueElement.append(item);
    });
  }

  function playTrack(index) {
    const track = queue[index];
    if (!track) return;
    activeIndex = index;
    player.src = track.url;
    nowPlaying.textContent = track.name;
    renderQueue();
    player.play().catch(function (error) {
      console.warn("Audio playback did not start:", error);
      setStatus("Press play on the audio controls to start this track.");
    });
  }

  try {
    const saved = JSON.parse(localStorage.getItem(MUSIC_STORAGE_KEY) || "[]");
    if (!Array.isArray(saved)) throw new TypeError("Saved playlist must be a list");
    queue = saved.filter(function (track) {
      return track && typeof track.name === "string" && normalizeAudioUrl(track.url);
    }).map(function (track) {
      return { name: track.name.slice(0, 120), url: normalizeAudioUrl(track.url) };
    });
  } catch (error) {
    console.error("Could not read the saved music queue:", error);
    setStatus("The saved playlist could not be read; add tracks to create a new queue.");
  }
  renderQueue();

  form.addEventListener("submit", function (event) {
    event.preventDefault();
    const url = normalizeAudioUrl(urlInput.value);
    if (!url) {
      setStatus("Enter a valid HTTPS audio URL.");
      urlInput.focus();
      return;
    }
    const parsedUrl = new URL(url);
    queue.push({
      name: nameInput.value.trim().slice(0, 120) || parsedUrl.hostname,
      url: url,
    });
    const saved = saveQueue();
    renderQueue();
    form.reset();
    if (saved) setStatus("Track added to your queue.");
  });

  player.addEventListener("error", function () {
    if (player.currentSrc) setStatus("This audio link could not be played. Check the URL or try another file.");
  });
  player.addEventListener("playing", function () { setStatus(""); });
}

function initYoutube() {
  const form = document.getElementById("youtube-form");
  const input = document.getElementById("youtube-url");
  const status = document.getElementById("youtube-status");
  const player = document.getElementById("youtube-player");
  const searchButton = document.getElementById("youtube-search-button");
  if (!form || !input || !player) return;

  form.addEventListener("submit", function (event) {
    event.preventDefault();
    const id = youtubeVideoId(input.value);
    if (!id) {
      status.textContent = "Enter a valid YouTube video URL or 11-character video ID.";
      input.focus();
      return;
    }
    const frame = document.createElement("iframe");
    frame.title = "YouTube video player";
    frame.src = "https://www.youtube-nocookie.com/embed/" + encodeURIComponent(id);
    frame.allow = "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share";
    frame.allowFullscreen = true;
    frame.referrerPolicy = "strict-origin-when-cross-origin";
    frame.sandbox = "allow-scripts allow-same-origin allow-presentation";
    frame.loading = "lazy";
    player.replaceChildren(frame);
    status.textContent = "";
  });

  searchButton.addEventListener("click", function () {
    const query = input.value.trim();
    if (!query) {
      status.textContent = "Enter a title to search YouTube.";
      input.focus();
      return;
    }
    window.open("https://www.youtube.com/results?search_query=" + encodeURIComponent(query), "_blank", "noopener,noreferrer");
  });
}

if (typeof document !== "undefined") {
  document.addEventListener("DOMContentLoaded", function () {
    initMusic();
    initYoutube();
  });
  window.addEventListener("slipstreamnavigate", function (event) {
    if (event.detail && event.detail.view !== "v-youtube") {
      const frame = document.querySelector("#youtube-player iframe");
      if (frame) frame.removeAttribute("src");
    }
  });
}
