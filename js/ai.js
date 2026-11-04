import { executeTerminalTools, toggleTerminal } from "./ai-terminal-ui.mjs";
import { interrupt as interruptTerminal } from "./ai-terminal.mjs";
import { readAIResponse } from "./ai-response.mjs";
import { mountChatScroll } from "./ai-scroll.mjs";
import { createAttachmentQueue, messagePayload } from "./ai-attachments.mjs";
import { aiPolicy } from "./ai-policy.mjs";
(function () {
  "use strict";

  var history = [];
  var busy = false;
  var generation = 0;
  var request;
  var modelsAvailable = false;

  document.addEventListener("DOMContentLoaded", function () {
    var form = document.getElementById("ai-form");
    var input = document.getElementById("ai-input");
    var log = document.getElementById("ai-messages");
    var send = document.getElementById("ai-send");
    var modelSelect = document.getElementById("ai-model");
    var modelStatus = document.getElementById("ai-model-status");
    var selectedModel = null;
    var welcome = log.innerHTML;
    var scrollFollower = mountChatScroll(log, function () {
      return history.length > 0;
    });

    document.getElementById("ai-terminal-toggle").onclick = toggleTerminal;
    async function loadModels() {
      try {
        var response = await fetch("/api/ai/models", { cache: "no-store" });
        var data = await response.json();
        if (!response.ok) throw new Error(data.error || "Could not load AI models.");
        if (!Array.isArray(data.models) || !data.models.length)
          throw new Error("No AI models are configured on this server.");
        var catalogWarning = Array.isArray(data.warnings)
          ? data.warnings.filter(Boolean).join(" ")
          : "";

        var savedSelection = "";
        try {
          savedSelection = window.localStorage.getItem("tardigrade-ai-model") || "";
        } catch (_) {}
        modelSelect.replaceChildren();
        var groups = new Map();
        data.models.forEach(function (item) {
          var groupName = {
            workers: "Cloudflare Workers AI",
            groq: "Groq",
            vercel: "Vercel AI Gateway",
          }[item.provider] || "AI Provider";
          var group = groups.get(groupName);
          if (!group) {
            group = document.createElement("optgroup");
            group.label = groupName;
            groups.set(groupName, group);
            modelSelect.appendChild(group);
          }
          var option = document.createElement("option");
          option.value = item.provider + ":" + item.id;
          option.textContent = item.name;
          option.dataset.provider = item.provider;
          option.dataset.model = item.id;
          group.appendChild(option);
        });
        var defaultValue = data.defaultModel
          ? data.defaultModel.provider + ":" + data.defaultModel.id
          : modelSelect.options[0].value;
        modelSelect.value = Array.from(modelSelect.options).some(function (option) {
          return option.value === savedSelection;
        }) ? savedSelection : defaultValue;
        modelSelect.disabled = false;
        modelsAvailable = true;
        function setSelectedModel() {
          var option = modelSelect.selectedOptions[0];
          selectedModel = option
            ? { provider: option.dataset.provider, model: option.dataset.model }
            : null;
          modelStatus.textContent = option
            ? "Using " +
              option.textContent +
              "." +
              (catalogWarning ? " " + catalogWarning : "")
            : "Select an available model." +
              (catalogWarning ? " " + catalogWarning : "");
          if (selectedModel) {
            try {
              window.localStorage.setItem("tardigrade-ai-model", modelSelect.value);
            } catch (_) {}
          }
        }
        modelSelect.onchange = setSelectedModel;
        setSelectedModel();
      } catch (error) {
        modelSelect.replaceChildren();
        var unavailable = document.createElement("option");
        unavailable.textContent = "No models available";
        modelSelect.appendChild(unavailable);
        modelSelect.disabled = true;
        modelsAvailable = false;
        modelStatus.textContent = error.message || "Could not load AI models.";
      }
    }
    void loadModels();
    var picker = document.getElementById("ai-file-input");
    var files = document.getElementById("ai-files");
    function resize() {
      input.style.height = "auto";
      input.style.height = Math.min(input.scrollHeight, 180) + "px";
    }
    input.addEventListener("input", resize);
    function showFiles(attachments) {
      files.replaceChildren();
      attachments.forEach(function (file, index) {
        var button = document.createElement("button");
        button.type = "button";
        button.className = "ai-file";
        if (file.image) {
          var thumbnail = document.createElement("img");
          thumbnail.src = file.image;
          thumbnail.alt = "";
          button.appendChild(thumbnail);
        }
        button.appendChild(document.createTextNode(file.name + " ×"));
        button.setAttribute("aria-label", "Remove " + file.name);
        button.onclick = function () {
          attachmentQueue.remove(index);
        };
        files.appendChild(button);
      });
    }
    var attachButton = document.getElementById("ai-attach");
    attachButton.onclick = function () {
      if (!busy) picker.click();
    };
    function setBusy(value) {
      busy = value;
      send.disabled = value;
      attachButton.disabled = value;
      modelSelect.disabled = value || !modelsAvailable;
    }
    var attachmentQueue = createAttachmentQueue({
      onChange: showFiles,
      onError: function (message) {
        window.alert(message);
      },
    });
    function queueAttachments(selected) {
      if (!busy) attachmentQueue.enqueue(selected);
    }
    picker.onchange = function () {
      queueAttachments(Array.from(picker.files));
      picker.value = "";
    };
    input.addEventListener("paste", function (event) {
      var images = Array.from(event.clipboardData?.items || [])
        .filter(function (item) {
          return item.kind === "file" && /^image\//i.test(item.type);
        })
        .map(function (item) {
          return item.getAsFile();
        })
        .filter(Boolean);
      if (!images.length) return;
      event.preventDefault();
      queueAttachments(
        images.map(function (file, index) {
          var extension = {
            "image/png": "png",
            "image/jpeg": "jpg",
            "image/webp": "webp",
          }[file.type];
          return extension
            ? new File(
                [file],
                "Pasted image " + (index + 1) + "." + extension,
                { type: file.type },
              )
            : file;
        }),
      );
      var text = event.clipboardData.getData("text/plain");
      if (text) {
        input.setRangeText(
          text,
          input.selectionStart,
          input.selectionEnd,
          "end",
        );
        resize();
      }
    });

    function message(role, text) {
      var element = document.createElement("div");
      element.className = "ai-message " + role;
      var label = document.createElement("small");
      label.textContent = role === "user" ? "YOU" : "TARDIGRADE AI";
      var body = document.createElement("div");
      body.className = "ai-message-body";
      body.textContent = String(text || "").trim();
      element.append(label, body);
      log.appendChild(element);
      return element;
    }

    form.onsubmit = async function (event) {
      event.preventDefault();
      var text = input.value.trim();
      if (!text || busy) return;
      if (!selectedModel) {
        modelStatus.textContent = "No AI model is available. Configure a provider on the server and reload.";
        return;
      }
      var activeModel = { provider: selectedModel.provider, model: selectedModel.model };
      var current = generation;
      setBusy(true);
      var sentFiles = await attachmentQueue.ready();
      if (current !== generation) return;
      var payload;
      try {
        payload = messagePayload(text, sentFiles);
      } catch (error) {
        window.alert(error.message);
        setBusy(false);
        return;
      }
      attachmentQueue.reset();
      log.querySelector(".ai-welcome")?.remove();
      input.value = "";
      resize();
      message(
        "user",
        text +
          (sentFiles.length
            ? "\n\n" +
              sentFiles
                .map(function (f) {
                  return f.name;
                })
                .join(", ")
            : ""),
      );
      history.push({ role: "user", content: payload });
      var pending = message("assistant", "");
      var thinking = document.createElement("span");
      thinking.className = "ai-thinking";
      thinking.setAttribute("role", "status");
      thinking.setAttribute("aria-label", "Thinking");
      Array.from("Thinking…").forEach(function (letter, index) {
        var character = document.createElement("span");
        character.textContent = letter;
        character.setAttribute("aria-hidden", "true");
        character.style.setProperty("--letter-delay", index * 85 + "ms");
        thinking.appendChild(character);
      });
      pending.appendChild(thinking);
      request = new AbortController();
      var sharedFiles = [];
      function appendSharedFiles(target) {
        sharedFiles.forEach(function (shared) {
          var row = document.createElement("div");
          row.className = "ai-terminal-file";
          var label = document.createElement("span");
          label.textContent = shared.file.name + " · " + shared.file.size + " bytes";
          var save = document.createElement("button");
          save.type = "button";
          save.textContent = "Save";
          save.onclick = shared.download;
          row.append(label, save);
          if (shared.file.view) {
            var view = document.createElement("button");
            view.type = "button";
            view.textContent = "View";
            var preview;
            var previewURL;
            view.onclick = async function () {
              if (preview) {
                preview.remove(); preview = null;
                if (previewURL) URL.revokeObjectURL(previewURL);
                previewURL = null; view.textContent = "View";
                return;
              }
              preview = document.createElement(shared.file.view === "image" ? "img" : "pre");
              preview.className = "ai-terminal-preview";
              if (shared.file.view === "image") {
                previewURL = URL.createObjectURL(shared.blob());
                preview.src = previewURL;
                preview.alt = shared.file.name;
              } else preview.textContent = await shared.blob().text();
              row.after(preview); view.textContent = "Close";
            };
            row.append(view);
          }
          target.appendChild(row);
        });
      }
      try {
        var data;
        var body = {
          messages: history.slice(-aiPolicy.maxMessages),
          provider: activeModel.provider,
          model: activeModel.model,
        };
        for (var round = 0; round < 8; round++) {
          var response = await fetch("/api/ai", {
            method: "POST",
            signal: request.signal,
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
          });
          data = await readAIResponse(response);
          if (current !== generation) return;
          if (!data.pending?.length) break;
          var results = await executeTerminalTools(data.pending, request.signal, function (file, download, blob) {
            sharedFiles.push({ file: file, download: download, blob: blob });
          });
          body = {
            continuation: data.continuation,
            results: results,
            provider: activeModel.provider,
            model: activeModel.model,
          };
        }
        if (typeof data?.content !== "string") throw new Error("Terminal tool limit reached. Please try again.");
        if (current !== generation) return;
        pending.remove();
        var answer = message("assistant", data.content);
        history.push({ role: "assistant", content: data.content });
        appendSharedFiles(answer);
        if (data.sources?.length) {
          var sources = document.createElement("div");
          sources.className = "ai-sources";
          data.sources.forEach(function (source) {
            if (!/^https?:\/\//i.test(source.url)) return;
            var link = document.createElement("a");
            link.textContent = source.title;
            link.href = source.url;
            link.target = "_blank";
            link.rel = "noopener noreferrer";
            sources.appendChild(link);
          });
          answer.appendChild(sources);
        }
      } catch (error) {
        if (current !== generation) return;
        pending.remove();
        var errorMessage = message("assistant", error.message);
        appendSharedFiles(errorMessage);
        history.pop();
        input.value = text;
        attachmentQueue.reset(sentFiles);
        resize();
      } finally {
        if (current === generation) {
          setBusy(false);
        }
      }
    };

    input.onkeydown = function (event) {
      if (event.key === "Enter" && !event.shiftKey) {
        event.preventDefault();
        form.requestSubmit();
      }
    };

    document.getElementById("ai-clear").onclick = function () {
      scrollFollower.reset();
      generation++;
      request?.abort();
      interruptTerminal();
      history = [];
      setBusy(false);
      log.innerHTML = welcome;
      input.value = "";
      attachmentQueue.reset();
      resize();
      input.focus();
    };
  });
})();
