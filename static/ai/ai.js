import { executeTerminalTools } from "./ai-terminal-ui.mjs";
import { interrupt as interruptTerminal } from "./ai-terminal.mjs";
import { readAIResponse } from "./ai-response.mjs";
import { renderMarkdown } from "./ai-markdown.mjs";
import { mountChatScroll } from "./ai-scroll.mjs";
import { createAttachmentQueue, messagePayload } from "./ai-attachments.mjs";
import { aiPolicy } from "./ai-policy.mjs";
import { AI_DAILY_PROMPT_LIMIT, createAIUsage } from "./ai-usage.mjs";
import { createScreenFrame, parseScreenGuidance } from "./ai-screen-guide.mjs";
import { AI_EFFORT_LEVELS, assignEffortModels } from "./ai-effort.mjs";
import { getAIAPIURL } from "./ai-api-config.mjs";
(function () {
  "use strict";

  var history = [];
  var busy = false;
  var generation = 0;
  var request;
  var modelsAvailable = false;
  var effortModels = [];
  var selectedEffort = 1;

  function bootAI() {
    var form = document.getElementById("ai-form");
    var input = document.getElementById("ai-input");
    var log = document.getElementById("ai-messages");
    var currentChatTitle = document.getElementById("ai-current-chat-title");
    var send = document.getElementById("ai-send");
    var modelSelect = document.getElementById("ai-model");
    var modelStatus = document.getElementById("ai-model-status");
    var signInAction = document.getElementById("ai-signin-action");
    var effortButton = document.getElementById("ai-effort-button");
    var effortRange = document.getElementById("ai-effort-range");
    var effortPopover = document.getElementById("ai-effort-popover");
    var effortLabel = document.getElementById("ai-effort-label");
    var effortDescription = document.getElementById("ai-effort-description");
    var effortModelNote = document.getElementById("ai-effort-model-note");
    var usagePanel = document.querySelector(".ai-usage-panel");
    var usageProgress = document.getElementById("ai-usage-progress");
    var usagePercent = document.getElementById("ai-usage-percent");
    var usageCount = document.getElementById("ai-usage-count");
    var usageStatus = document.getElementById("ai-usage-status");
    var screenStart = document.getElementById("ai-screen-start");
    var screenStop = document.getElementById("ai-screen-stop");
    var voiceInput = document.getElementById("ai-voice-input");
    var voiceOutput = document.getElementById("ai-voice-output");
    var voiceStatus = document.getElementById("ai-voice-status");
    var screenStatus = document.getElementById("ai-screen-status");
    var screenPreview = document.getElementById("ai-screen-preview");
    var screenPreviewImage = document.getElementById("ai-screen-preview-image");
    var screenMarkers = document.getElementById("ai-screen-markers");
    var usage;
    var usageAvailable = false;
    var aiUnlimited = false;
    var aiPlan = "free";
    var aiDailyLimit = AI_DAILY_PROMPT_LIMIT;
    var aiSignedIn = false;
    var aiAccessToken = null;
    var accessCheck = 0;
    var screenStream = null;
    var screenVideo = null;
    var screenTimer = null;
    var pendingScreenFrame = null;
    var lastScreenHistoryEntry = null;
    var hasQueuedAttachments = false;
    var voiceRecognition = null;
    var voiceOutputEnabled = false;
    var selectedModel = null;
    var welcome = log.innerHTML;
    var scrollFollower = mountChatScroll(log, function () {
      return history.length > 0;
    });

    function refreshUsage() {
      try {
        var snapshot = usage.snapshot();
        usageAvailable = true;
        usageProgress.max = aiUnlimited ? 1 : snapshot.limit;
        usageProgress.value = aiUnlimited ? 1 : snapshot.used;
        usageProgress.setAttribute("aria-valuenow", String(usageProgress.value));
        usageProgress.setAttribute("aria-valuemax", String(usageProgress.max));
        usagePercent.textContent = aiUnlimited ? "∞" : snapshot.percent + "%";
        usageCount.textContent = aiUnlimited
          ? "Unlimited prompts"
          : snapshot.used + " / " + snapshot.limit + " prompts";
        usagePanel.classList.toggle("is-unlimited", aiUnlimited);
        usagePanel.classList.toggle("is-pro", !aiUnlimited && aiPlan === "pro");
        usagePanel.dataset.plan = aiPlan;
        usagePanel.classList.toggle(
          "is-limit-reached",
          !aiUnlimited && snapshot.remaining === 0,
        );
        screenStart.disabled = !aiUnlimited && !snapshot.remaining;
        screenStart.title = !aiUnlimited && !snapshot.remaining
          ? "Daily AI limit reached."
          : selectedModel?.supportsVision
            ? "Share a screen for visual AI guidance."
            : "Starts screen sharing with a vision-capable model.";
        usageStatus.textContent = aiUnlimited
          ? "Unlimited daily AI prompts for this account."
          : snapshot.remaining === 0
          ? "Daily limit reached. Your allowance resets tomorrow."
          : aiPlan === "pro"
          ? "Pro allowance: " + snapshot.remaining + (snapshot.remaining === 1 ? " prompt" : " prompts") + " left today."
          : snapshot.remaining + (snapshot.remaining === 1 ? " prompt" : " prompts") + " left today.";
        return snapshot;
      } catch (error) {
        if (aiUnlimited) {
          usageAvailable = true;
          usageProgress.max = 1;
          usageProgress.value = 1;
          usageProgress.setAttribute("aria-valuenow", "1");
          usageProgress.setAttribute("aria-valuemax", "1");
          usagePercent.textContent = "∞";
          usageCount.textContent = "Unlimited prompts";
          usagePanel.classList.add("is-unlimited");
          usagePanel.classList.remove("is-limit-reached");
          usagePanel.dataset.plan = "unlimited";
          usageStatus.textContent = "Unlimited daily AI prompts for this account.";
          screenStart.disabled = false;
          return {
            used: 0,
            limit: Infinity,
            remaining: Infinity,
            percent: 0,
          };
        }
        usageAvailable = false;
        usageStatus.textContent = "Usage limit unavailable. AI sending is paused.";
        screenStart.disabled = true;
        console.error("Could not read the AI usage limit:", error);
        return null;
      }
    }
    function updateSendAvailability(snapshot) {
      send.disabled =
        busy ||
        !modelsAvailable ||
        !aiSignedIn ||
        !usageAvailable ||
        (!aiUnlimited && !snapshot?.remaining);
    }

    async function updateAIAccountAccess(session) {
      var currentCheck = ++accessCheck;
      aiUnlimited = false;
      aiPlan = "free";
      aiDailyLimit = AI_DAILY_PROMPT_LIMIT;
      if (usage) usage.setLimit(aiDailyLimit);
      aiSignedIn = Boolean(session?.access_token);
      aiAccessToken = aiSignedIn ? session.access_token : null;
      if (!aiSignedIn) {
        if (signInAction) signInAction.hidden = false;
        var signedOutSnapshot = refreshUsage();
        usageStatus.textContent = "Sign in to a Abyss account to use AI.";
        screenStart.disabled = true;
        updateSendAvailability(signedOutSnapshot);
        return;
      }
      if (signInAction) signInAction.hidden = true;
      try {
        var response = await fetch(getAIAPIURL("/api/ai/access"), {
          cache: "no-store",
          headers: { Authorization: "Bearer " + session.access_token },
        });
        var data = await response.json();
        if (!response.ok)
          throw new Error(data.error || "Could not verify account access.");
        if (currentCheck !== accessCheck) return;
        aiUnlimited = data.unlimitedUsage === true;
        aiPlan = aiUnlimited
          ? "unlimited"
          : data.plan === "pro"
            ? "pro"
            : "free";
        var reportedLimit = Number(data.dailyLimit);
        aiDailyLimit = aiUnlimited
          ? Infinity
          : Number.isFinite(reportedLimit) && reportedLimit > 0
            ? Math.floor(reportedLimit)
            : AI_DAILY_PROMPT_LIMIT;
        if (!aiUnlimited && usage) usage.setLimit(aiDailyLimit);
        var snapshot = refreshUsage();
        updateSendAvailability(snapshot);
      } catch (error) {
        if (currentCheck !== accessCheck) return;
        aiUnlimited = false;
        aiPlan = "free";
        aiDailyLimit = AI_DAILY_PROMPT_LIMIT;
        if (usage) usage.setLimit(aiDailyLimit);
        var snapshot = refreshUsage();
        usageStatus.textContent =
          "Could not verify account access. The standard daily allowance remains in effect.";
        updateSendAvailability(snapshot);
        console.error("Could not verify the AI account allowance:", error);
      }
    }

    usage = createAIUsage({
      getItem: function (key) { var E = window.AbyssEnv; return E ? E.storage.getItem(key) : window.localStorage.getItem(key); },
      setItem: function (key, value) { var E = window.AbyssEnv; if (E) return E.storage.setItem(key, value); return window.localStorage.setItem(key, value); },
    }, undefined, aiDailyLimit);
    refreshUsage();
    setInterval(function () {
      if (!busy) {
        var snapshot = refreshUsage();
        updateSendAvailability(snapshot);
      }
    }, 60000);
    var accountClient = window.UBG_SUPABASE;
    if (accountClient?.auth) {
      accountClient.auth.onAuthStateChange(function (_event, session) {
        void updateAIAccountAccess(session);
      });
      accountClient.auth.getSession().then(function (result) {
        if (result.error) throw result.error;
        return updateAIAccountAccess(result.data.session);
      }).catch(function (error) {
        console.error("Could not read the signed-in AI account:", error);
      });
    }

    var SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      voiceInput.disabled = true;
      voiceInput.title = "Voice dictation is not supported by this browser.";
      voiceStatus.textContent = "Voice dictation is not supported by this browser. You can still enable spoken AI replies.";
    }
    if (!window.speechSynthesis ||
        typeof window.SpeechSynthesisUtterance !== "function") {
      voiceOutput.disabled = true;
      voiceOutput.title = "Spoken AI replies are not supported by this browser.";
      voiceStatus.textContent = SpeechRecognition
        ? "Spoken AI replies are not supported by this browser. Dictation remains available."
        : "Voice features are not supported by this browser.";
    }

    function stopVoiceInput() {
      var recognition = voiceRecognition;
      voiceRecognition = null;
      voiceInput.setAttribute("aria-pressed", "false");
      voiceInput.classList.remove("is-active");
      voiceInput.querySelector("span:last-child").textContent = "Speak";
      if (recognition) {
        recognition.onend = null;
        try {
          recognition.stop();
        } catch (error) {
          console.warn("Could not stop browser speech recognition:", error);
        }
      }
    }

    voiceInput.onclick = function () {
      if (!SpeechRecognition) return;
      if (voiceRecognition) {
        stopVoiceInput();
        voiceStatus.textContent = "Dictation stopped. Review your draft before sending.";
        return;
      }
      var recognition = new SpeechRecognition();
      recognition.continuous = false;
      recognition.interimResults = false;
      recognition.lang = navigator.language || "en-US";
      voiceRecognition = recognition;
      voiceInput.setAttribute("aria-pressed", "true");
      voiceInput.classList.add("is-active");
      voiceInput.querySelector("span:last-child").textContent = "Listening…";
      voiceStatus.textContent = "Listening. Your browser may ask for microphone permission.";
      recognition.onresult = function (event) {
        var transcript = Array.from(event.results)
          .filter(function (result) { return result.isFinal; })
          .map(function (result) { return result[0].transcript.trim(); })
          .filter(Boolean)
          .join(" ");
        if (!transcript) return;
        input.value = input.value.trim()
          ? input.value.trimEnd() + " " + transcript
          : transcript;
        resize();
        input.focus();
        voiceStatus.textContent = "Dictation added to your draft. Review it before sending.";
      };
      recognition.onerror = function (event) {
        if (voiceRecognition !== recognition) return;
        voiceStatus.textContent = event.error === "not-allowed" || event.error === "service-not-allowed"
          ? "Microphone permission was denied. Allow it in your browser settings to dictate."
          : "Voice dictation failed (" + event.error + "). You can type your message instead.";
      };
      recognition.onend = function () {
        if (voiceRecognition !== recognition) return;
        voiceRecognition = null;
        voiceInput.setAttribute("aria-pressed", "false");
        voiceInput.classList.remove("is-active");
        voiceInput.querySelector("span:last-child").textContent = "Speak";
        if (!voiceStatus.textContent.startsWith("Dictation added") &&
            !voiceStatus.textContent.startsWith("Voice dictation failed") &&
            !voiceStatus.textContent.startsWith("Microphone permission"))
          voiceStatus.textContent = "Dictation ended. Review your draft before sending.";
      };
      try {
        recognition.start();
      } catch (error) {
        stopVoiceInput();
        voiceStatus.textContent = "Could not start voice dictation. Check your browser microphone settings.";
        console.error("Could not start browser speech recognition:", error);
      }
    };

    voiceOutput.onclick = function () {
      voiceOutputEnabled = !voiceOutputEnabled;
      voiceOutput.setAttribute("aria-pressed", String(voiceOutputEnabled));
      voiceOutput.classList.toggle("is-active", voiceOutputEnabled);
      voiceOutput.querySelector("span:last-child").textContent =
        voiceOutputEnabled ? "Voice replies on" : "Voice replies off";
      voiceStatus.textContent = voiceOutputEnabled
        ? "Spoken AI replies enabled. Turn this off any time to stop speech."
        : "Spoken AI replies disabled.";
      if (!voiceOutputEnabled && window.speechSynthesis)
        window.speechSynthesis.cancel();
    };

    function speakReply(text) {
      if (!voiceOutputEnabled || !window.speechSynthesis ||
          typeof window.SpeechSynthesisUtterance !== "function" || !text)
        return;
      window.speechSynthesis.cancel();
      var utterance = new window.SpeechSynthesisUtterance(text);
      utterance.lang = navigator.language || "en-US";
      window.speechSynthesis.speak(utterance);
    }

    function setScreenStatus(text, isError) {
      screenStatus.textContent = text;
      if (isError) screenStatus.dataset.state = "error";
      else delete screenStatus.dataset.state;
    }

    function renderScreenTargets(targets) {
      screenMarkers.replaceChildren();
      targets.forEach(function (target) {
        var marker = document.createElement("div");
        marker.className = "ai-screen-marker";
        marker.style.left = target.x + "%";
        marker.style.top = target.y + "%";
        var number = document.createElement("b");
        number.textContent = String(target.number);
        var label = document.createElement("span");
        label.textContent = target.label;
        marker.append(number, label);
        screenMarkers.appendChild(marker);
      });
    }

    function stopScreenGuide(statusText) {
      if (screenTimer) clearInterval(screenTimer);
      screenTimer = null;
      var stream = screenStream;
      screenStream = null;
      screenVideo = null;
      if (lastScreenHistoryEntry && Array.isArray(lastScreenHistoryEntry.content)) {
        lastScreenHistoryEntry.content = lastScreenHistoryEntry.content.filter(function (part) {
          return part.type !== "image_url";
        });
        lastScreenHistoryEntry = null;
      }
      if (stream) stream.getTracks().forEach(function (track) { track.stop(); });
      screenStart.hidden = false;
      screenStop.hidden = true;
      refreshUsage();
      if (statusText) setScreenStatus(statusText);
      else setScreenStatus("Screen sharing stopped.");
    }

    function requestScreenGuide() {
      if (!screenStream || busy) return;
      if (!selectedModel?.supportsVision) {
        stopScreenGuide("Choose a vision-capable model to continue.");
        return;
      }
      if (hasQueuedAttachments) {
        setScreenStatus("Send or remove your queued attachments to resume screen checks.");
        return;
      }
      if (input.value.trim()) {
        setScreenStatus("Screen check paused while you are typing. Clear or send your draft to resume.");
        return;
      }
      var quota;
      if (!aiUnlimited) {
        try {
          quota = usage.snapshot();
        } catch (error) {
          console.error("Could not check the AI usage limit:", error);
          stopScreenGuide("Usage limit is unavailable. Screen sharing stopped.");
          return;
        }
      }
      if (!aiUnlimited && !quota.remaining) {
        stopScreenGuide("Daily AI limit reached. Screen sharing stopped.");
        refreshUsage();
        return;
      }
      try {
        var frame = createScreenFrame(screenVideo);
        screenPreviewImage.src = frame;
        screenPreview.hidden = false;
        renderScreenTargets([]);
        pendingScreenFrame = frame;
        input.value = "Review this screen and proactively give me one useful next step.";
        form.requestSubmit();
        setScreenStatus("Checking a still frame with AI…");
      } catch (error) {
        pendingScreenFrame = null;
        setScreenStatus(error.message || "Could not capture the shared screen.", true);
      }
    }

    screenStart.onclick = async function () {
      if (!selectedModel?.supportsVision) {
        var visionEffort = effortModels.findIndex(function (choice) {
          return choice.model?.supportsVision === true;
        });
        if (visionEffort < 0) {
          setScreenStatus("No vision-capable model is available. Configure one on the server, then reload.", true);
          return;
        }
        setEffort(visionEffort, true);
        setScreenStatus("Switched to a response style that can view your screen.");
      }
      if (!navigator.mediaDevices?.getDisplayMedia) {
        setScreenStatus("Screen sharing is not available in this browser or page context.", true);
        return;
      }
      screenStart.disabled = true;
      setScreenStatus("Choose a screen or window in the browser prompt.");
      try {
        screenStream = await navigator.mediaDevices.getDisplayMedia({
          video: { frameRate: 1 },
          audio: false,
        });
        screenVideo = document.createElement("video");
        screenVideo.muted = true;
        screenVideo.playsInline = true;
        screenVideo.srcObject = screenStream;
        await screenVideo.play();
        var track = screenStream.getVideoTracks()[0];
        var activeStream = screenStream;
        track.addEventListener("ended", function () {
          if (screenStream === activeStream)
            stopScreenGuide("Screen sharing ended.");
        }, { once: true });
        screenStart.hidden = true;
        screenStop.hidden = false;
        screenPreview.hidden = false;
        setScreenStatus("Sharing silently. AI checks a still frame every 30 seconds; each check uses one daily prompt.");
        requestScreenGuide();
        screenTimer = setInterval(requestScreenGuide, 30000);
      } catch (error) {
        stopScreenGuide(
          error.name === "NotAllowedError"
            ? "Screen sharing was cancelled or permission was denied."
            : error.message || "Could not start screen sharing.",
        );
        screenStatus.dataset.state = "error";
      }
    };
    screenStop.onclick = function () {
      stopScreenGuide("Screen sharing stopped.");
    };
    window.addEventListener("slipstreamnavigate", function (event) {
      if (event.detail?.view !== "v-ai") {
        if (screenStream)
          stopScreenGuide("Screen sharing stopped because you left the AI page.");
        stopVoiceInput();
        if (window.speechSynthesis) window.speechSynthesis.cancel();
      }
    });
    function setSelectedModel() {
      var option = modelSelect.selectedOptions[0];
      selectedModel = option
        ? {
            provider: option.dataset.provider,
            model: option.dataset.model,
            supportsTools: option.dataset.supportsTools === "true",
            supportsVision: option.dataset.supportsVision === "true",
          }
        : null;
      modelStatus.textContent = selectedModel
        ? ""
        : "That response style isn't available right now. Please try another.";
      var snapshot = refreshUsage();
      updateSendAvailability(snapshot);
      if (screenStream && !selectedModel?.supportsVision)
        stopScreenGuide("Screen sharing stopped because the selected response style cannot view images.");
      else if (selectedModel?.supportsVision && !screenStream)
        setScreenStatus("");
      else if (selectedModel && !selectedModel.supportsVision)
        setScreenStatus("");
    }
    modelSelect.onchange = setSelectedModel;

    function setEffort(index, persist) {
      selectedEffort = Math.max(0, Math.min(AI_EFFORT_LEVELS.length - 1, Number(index) || 0));
      var level = AI_EFFORT_LEVELS[selectedEffort];
      var choice = effortModels[selectedEffort];
      effortRange.value = String(selectedEffort);
      effortRange.setAttribute("aria-valuetext", level.label);
      effortLabel.textContent = level.label;
      effortDescription.textContent = level.description;
      effortButton.setAttribute("aria-label", "Response style: " + level.label);
      effortModelNote.textContent = !choice?.model
        ? "AI choices are unavailable right now. Please try again later."
        : new Set(effortModels.map(function (item) {
            return item.model && item.model.provider + ":" + item.model.id;
          }).filter(Boolean)).size < AI_EFFORT_LEVELS.length
          ? "Some response styles may use the same available AI."
          : "";
      if (choice?.model) {
        modelSelect.value = choice.model.provider + ":" + choice.model.id;
        setSelectedModel();
      } else {
        selectedModel = null;
        updateSendAvailability(refreshUsage());
      }
      if (persist) {
        try {
          window.localStorage.setItem("abyss-ai-effort", level.id);
        } catch (error) {
          console.warn("Could not save the response style:", error);
        }
      }
    }

    function closeEffortPicker() {
      effortPopover.hidden = true;
      effortButton.setAttribute("aria-expanded", "false");
    }

    effortButton.addEventListener("click", function () {
      effortPopover.hidden = !effortPopover.hidden;
      effortButton.setAttribute("aria-expanded", String(!effortPopover.hidden));
      if (!effortPopover.hidden) effortRange.focus();
    });
    document.getElementById("ai-effort-close").addEventListener("click", closeEffortPicker);
    effortRange.addEventListener("input", function () {
      setEffort(effortRange.value, true);
    });
    document.addEventListener("pointerdown", function (event) {
      if (!event.target.closest(".ai-effort-control")) closeEffortPicker();
    });
    effortPopover.addEventListener("keydown", function (event) {
      if (event.key === "Escape") {
        closeEffortPicker();
        effortButton.focus();
      }
    });

    async function loadModels() {
      try {
        var response = await fetch(getAIAPIURL("/api/ai/models"), {
          cache: "no-store",
          signal: AbortSignal.timeout(8000),
        });
        var data = await response.json();
        if (!response.ok) throw new Error(data.error || "Could not load AI choices.");
        if (!Array.isArray(data.models))
          throw new Error("AI choices are unavailable right now.");

        effortModels = assignEffortModels(data.models);
        var available = new Map();
        effortModels.forEach(function (choice) {
          if (choice.model)
            available.set(choice.model.provider + ":" + choice.model.id, choice.model);
        });
        if (!available.size)
          throw new Error("No ready-to-use AI choices are available right now.");

        modelSelect.replaceChildren();
        available.forEach(function (item, value) {
          var option = document.createElement("option");
          option.value = value;
          option.textContent = item.name;
          option.dataset.provider = item.provider;
          option.dataset.model = item.id;
          option.dataset.supportsTools = String(item.supportsTools === true);
          option.dataset.supportsVision = String(item.supportsVision === true);
          modelSelect.appendChild(option);
        });

        modelSelect.disabled = false;
        modelsAvailable = true;
        effortButton.disabled = false;
        effortRange.disabled = false;
        var savedEffort = "";
        try {
          savedEffort = window.localStorage.getItem("abyss-ai-effort") || "";
        } catch (error) {
          console.warn("Could not read the saved response style:", error);
        }
        var savedIndex = AI_EFFORT_LEVELS.findIndex(function (level) {
          return level.id === savedEffort;
        });
        setEffort(savedIndex < 0 ? 1 : savedIndex, false);
      } catch (error) {
        modelSelect.replaceChildren();
        modelSelect.disabled = true;
        effortButton.disabled = true;
        effortRange.disabled = true;
        modelsAvailable = false;
        selectedModel = null;
        send.disabled = true;
        var offlineEdition = false;
        try {
          offlineEdition =
            location.protocol === "file:" || window.origin === "null";
        } catch (originError) {}
        modelStatus.textContent = offlineEdition
          ? "This edition has no AI backend: the hosted API rejects local files. Use the live site (tardigrade-fr.pages.dev) or npm run dev for chat."
          : error && error.name === "TimeoutError"
            ? "The AI service did not respond. Check your connection and reload."
            : error.message || "AI choices are unavailable right now.";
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
    document.getElementById("ai-sidebar-toggle").addEventListener("click", function (event) {
      var expanded = event.currentTarget.getAttribute("aria-expanded") === "true";
      document.getElementById("v-ai").classList.toggle("ai-sidebar-collapsed", expanded);
      event.currentTarget.setAttribute("aria-expanded", String(!expanded));
      event.currentTarget.setAttribute(
        "aria-label",
        expanded ? "Expand AI sidebar" : "Collapse AI sidebar",
      );
      event.currentTarget.title = expanded ? "Expand sidebar" : "Collapse sidebar";
      event.currentTarget.textContent = expanded ? "›" : "‹";
    });
    document.getElementById("ai-current-chat").addEventListener("click", function () {
      input.focus();
    });
    document.querySelectorAll("[data-ai-prompt]").forEach(function (button) {
      button.addEventListener("click", function () {
        input.value = button.dataset.aiPrompt;
        resize();
        input.focus();
        input.setSelectionRange(input.value.length, input.value.length);
      });
    });
    function showFiles(attachments) {
      hasQueuedAttachments = attachments.length > 0;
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
      if (!value) persistChat();
      var snapshot = refreshUsage();
      updateSendAvailability(snapshot);
      attachButton.disabled = value;
      modelSelect.disabled = value || !modelsAvailable;
      effortButton.disabled = value || !modelsAvailable;
      effortRange.disabled = value || !modelsAvailable;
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
      label.textContent = role === "user" ? "You" : "Abyss AI";
      if (role === "assistant") {
        var avatar = document.createElement("img");
        avatar.src = "img/logo.png";
        avatar.alt = "";
        avatar.width = 24;
        avatar.height = 24;
        avatar.className = "ai-message-avatar";
        label.prepend(avatar);
      }
      var body = document.createElement("div");
      body.className = "ai-message-body";
      if (role === "assistant") renderMarkdown(document, body, String(text || "").trim());
      else body.textContent = String(text || "").trim();
      element.append(label, body);
      log.appendChild(element);
      return element;
    }

    /* ---------- saved conversations ---------- */
    var CHAT_STORE_KEY = "stash_ai_chats";
    var MAX_CHATS = 20;
    var chatList = document.getElementById("ai-sidebar-chats");
    var activeChatId = null;

    function readChats() {
      try {
        var parsed = JSON.parse(window.localStorage.getItem(CHAT_STORE_KEY) || "[]");
        return Array.isArray(parsed)
          ? parsed.filter(function (chat) { return chat && chat.id && Array.isArray(chat.messages); })
          : [];
      } catch (error) {
        return [];
      }
    }

    function writeChats(chats) {
      try {
        window.localStorage.setItem(CHAT_STORE_KEY, JSON.stringify(chats.slice(0, MAX_CHATS)));
      } catch (error) {
        console.warn("Could not save AI conversations:", error);
      }
    }

    // Message content can be a plain string or an array of parts (attachments,
    // screen frames). Saving or titling an array with String() produced
    // "[object Object]", so pull out the readable text instead.
    function contentToText(content) {
      if (typeof content === "string") return content;
      if (Array.isArray(content))
        return content
          .filter(function (part) { return part && part.type === "text" && typeof part.text === "string"; })
          .map(function (part) { return part.text; })
          .join("\n");
      return "";
    }

    function chatTitle(messages) {
      for (var i = 0; i < messages.length; i++) {
        if (messages[i] && messages[i].role === "user") {
          var text = contentToText(messages[i].content).replace(/\s+/g, " ").trim();
          if (text) return text.length > 58 ? text.slice(0, 57) + "…" : text;
        }
      }
      return "New conversation";
    }

    function persistChat() {
      if (!history.length) return;
      if (!activeChatId) {
        activeChatId = "chat-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
      }
      var messages = history.slice(-40).map(function (item) {
        return { role: item.role, content: contentToText(item.content).slice(0, 6000) };
      });
      var chats = readChats();
      var entry = { id: activeChatId, title: chatTitle(messages), updated: Date.now(), messages: messages };
      var index = -1;
      for (var i = 0; i < chats.length; i++) {
        if (chats[i].id === activeChatId) { index = i; break; }
      }
      if (index >= 0) chats[index] = entry;
      else chats.unshift(entry);
      writeChats(chats);
      renderChats();
    }

    function renderChats() {
      if (!chatList) return;
      var chats = readChats();
      chatList.replaceChildren();
      if (!chats.length) {
        var empty = document.createElement("p");
        empty.className = "ai-sidebar-empty";
        empty.textContent = "Your saved conversations will appear here.";
        chatList.appendChild(empty);
        return;
      }
      chats.forEach(function (chat) {
        var row = document.createElement("div");
        row.className = "ai-sidebar-chat" + (chat.id === activeChatId ? " is-current" : "");
        row.setAttribute("role", "listitem");

        var open = document.createElement("button");
        open.type = "button";
        open.className = "ai-sidebar-chat-open";
        open.title = chat.title;
        var icon = document.createElement("span");
        icon.className = "ai-sidebar-chat-icon";
        icon.setAttribute("aria-hidden", "true");
        icon.textContent = "◌";
        var label = document.createElement("span");
        label.className = "ai-sidebar-chat-label";
        label.textContent = chat.title;
        open.append(icon, label);
        open.onclick = function () { openChat(chat.id); };

        var remove = document.createElement("button");
        remove.type = "button";
        remove.className = "ai-sidebar-chat-delete";
        remove.setAttribute("aria-label", "Delete conversation: " + chat.title);
        remove.title = "Delete conversation";
        remove.textContent = "×";
        remove.onclick = function (event) {
          event.stopPropagation();
          var remaining = readChats().filter(function (item) { return item.id !== chat.id; });
          writeChats(remaining);
          if (chat.id === activeChatId) startNewChat();
          else renderChats();
        };

        row.append(open, remove);
        chatList.appendChild(row);
      });
    }

    function openChat(id) {
      var chat = null;
      readChats().forEach(function (item) { if (item.id === id) chat = item; });
      if (!chat) return;
      generation++;
      if (request) request.abort();
      interruptTerminal();
      stopVoiceInput();
      activeChatId = chat.id;
      history = chat.messages.map(function (item) {
        return { role: item.role, content: item.content };
      });
      log.replaceChildren();
      history.forEach(function (item) { message(item.role, item.content); });
      currentChatTitle.textContent = chat.title;
      currentChatTitle.title = chat.title;
      scrollFollower.reset();
      renderChats();
      input.focus();
    }

    function startNewChat() {
      scrollFollower.reset();
      generation++;
      if (request) request.abort();
      interruptTerminal();
      stopVoiceInput();
      if (window.speechSynthesis) window.speechSynthesis.cancel();
      activeChatId = null;
      history = [];
      currentChatTitle.textContent = "New conversation";
      currentChatTitle.removeAttribute("title");
      lastScreenHistoryEntry = null;
      setBusy(false);
      log.innerHTML = welcome;
      input.value = "";
      attachmentQueue.reset();
      resize();
      renderChats();
      input.focus();
    }

    renderChats();

    form.onsubmit = async function (event) {
      event.preventDefault();
      var text = input.value.trim();
      if (!text || busy) return;
      try {
        var authResult = window.UBG_SUPABASE && await window.UBG_SUPABASE.auth.getSession();
        if (authResult?.error) throw authResult.error;
        if (!authResult?.data?.session?.access_token) {
          modelStatus.textContent = "Sign in to a Abyss account to unlock AI.";
          if (signInAction) signInAction.hidden = false;
          return;
        }
        aiSignedIn = true;
        aiAccessToken = authResult.data.session.access_token;
        if (signInAction) signInAction.hidden = true;
      } catch (error) {
        modelStatus.textContent = "Could not verify your account. Please sign in again.";
        console.error("AI account check failed:", error);
        return;
      }
      stopVoiceInput();
      if (!selectedModel) {
        modelStatus.textContent = "No AI model is available. Configure a provider on the server and reload.";
        return;
      }
      var screenFrame = pendingScreenFrame;
      pendingScreenFrame = null;
      if (screenFrame && !selectedModel.supportsVision) {
        setScreenStatus("The selected model cannot analyze screen images.", true);
        setBusy(false);
        return;
      }
      var activeModel = { provider: selectedModel.provider, model: selectedModel.model };
      var current = generation;
      setBusy(true);
      var sentFiles = await attachmentQueue.ready();
      if (current !== generation) return;
      var payload;
      try {
        if (screenFrame && (
          sentFiles.length >= aiPolicy.maxFiles ||
          sentFiles.filter(function (file) { return Boolean(file.image); }).length >= aiPolicy.maxImages
        ))
          throw new Error("Remove some attachments before continuing live screen guidance.");
        var prompt = screenFrame
          ? text +
            "\n\nYou are guiding the user from a live screen snapshot. Give concise, safe, numbered steps to help with their stated goal. If a visible control is a confident next action, add a separate exact marker line in this format: [[TARGET:1:Short control name:42:58]]. Coordinates are percentages from 0 to 100 across this screenshot. Use up to three numbered markers, only for visible controls you are confident about; omit markers if unsure. These markers appear on the screenshot preview only. Do not claim to control the shared screen."
          : text;
        payload = messagePayload(prompt, sentFiles);
        if (screenFrame) {
          if (!Array.isArray(payload)) payload = [{ type: "text", text: payload }];
          payload.push({ type: "image_url", image_url: { url: screenFrame } });
          history.forEach(function (entry) {
            if (entry.role === "user" && Array.isArray(entry.content))
              entry.content = entry.content.filter(function (part) { return part.type !== "image_url"; });
          });
        }
      } catch (error) {
        if (screenFrame) setScreenStatus(error.message, true);
        window.alert(error.message);
        setBusy(false);
        return;
      }
      if (!aiUnlimited) {
        try {
          var consumed = usage.consume();
          if (!consumed.allowed) {
            refreshUsage();
            modelStatus.textContent = "Your daily AI prompt limit has been reached. It resets tomorrow.";
            setBusy(false);
            return;
          }
          refreshUsage();
          if (!consumed.remaining && screenStream)
            stopScreenGuide("Daily AI limit reached. Screen sharing stopped.");
        } catch (error) {
          usageAvailable = false;
          usageStatus.textContent = "Usage limit could not be saved. AI sending is paused.";
          console.error("Could not update the AI usage limit:", error);
          setBusy(false);
          return;
        }
      }
      attachmentQueue.reset();
      log.querySelector(".ai-welcome")?.remove();
      input.value = "";
      resize();
      message(
        "user",
        text +
          (screenFrame ? "\n\nLive screen check" : "") +
          (sentFiles.length
            ? "\n\n" +
              sentFiles
                .map(function (f) {
                  return f.name;
                })
                .join(", ")
            : ""),
      );
      currentChatTitle.textContent = text.replace(/\s+/g, " ").trim().slice(0, 36) || "New conversation";
      currentChatTitle.title = text;
      var userEntry = { role: "user", content: payload };
      history.push(userEntry);
      if (screenFrame) lastScreenHistoryEntry = userEntry;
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
      var activeRequest = request;
      var requestTimeout = window.setTimeout(function () {
        activeRequest.abort(new DOMException("The AI request timed out.", "TimeoutError"));
      }, 125000);
      var screenProgressTimer = screenFrame
        ? window.setTimeout(function () {
          if (current === generation && busy)
            setScreenStatus("The screen check is taking longer than usual. Waiting for the AI response…");
        }, 20000)
        : null;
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
          var response = await fetch(getAIAPIURL("/api/ai"), {
            method: "POST",
            signal: request.signal,
            headers: { "Content-Type": "application/json", Authorization: "Bearer " + aiAccessToken },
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
        var guidance = screenFrame
          ? parseScreenGuidance(data.content)
          : { text: data.content, targets: [] };
        if (screenFrame) {
          renderScreenTargets(guidance.targets);
          if (!screenStream && usageStatus.textContent.startsWith("Daily limit reached"))
            setScreenStatus("Daily AI limit reached. Screen sharing stopped.");
          else
            setScreenStatus(
              "Screen checked. " +
                (guidance.targets.length
                  ? guidance.targets.length + " suggested marker" + (guidance.targets.length === 1 ? "" : "s") + " on the preview."
                  : "See the latest guidance in chat."),
            );
        }
        var answerText = guidance.text ||
          (screenFrame ? "I marked suggested targets on the screen preview." : data.content);
        var answer = message(
          "assistant",
          answerText,
        );
        speakReply(answerText);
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
        var userError = activeRequest.signal.aborted
          ? activeRequest.signal.reason?.name === "TimeoutError"
            ? "The AI request timed out. Please retry or choose another model."
            : "The AI request was cancelled."
          : error.message;
        var errorMessage = message("assistant", userError);
        if (screenFrame) setScreenStatus(userError, true);
        appendSharedFiles(errorMessage);
        history.pop();
        if (!screenFrame) input.value = text;
        attachmentQueue.reset(sentFiles);
        resize();
      } finally {
        window.clearTimeout(requestTimeout);
        if (screenProgressTimer) window.clearTimeout(screenProgressTimer);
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
      startNewChat();
    };
  }
  // A downloaded edition imports this module after the document has already
  // finished parsing, so DOMContentLoaded would never reach the listener.
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", bootAI);
  } else {
    bootAI();
  }
})();
