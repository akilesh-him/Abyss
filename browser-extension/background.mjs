import {
  isGoogleDocsUrl,
  MAX_TYPED_CHARACTERS,
  textCharacters,
  TYPE_INTERVAL_MS,
} from "./typing-policy.mjs";

export function createDocsTypingController(
  chromeApi,
  { typeIntervalMs = TYPE_INTERVAL_MS } = {},
) {
  let typingState;

  chromeApi.runtime.onInstalled.addListener(() => {
    chromeApi.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });
  });

  chromeApi.debugger.onDetach.addListener((source) => {
    if (typingState?.tabId === source.tabId) typingState.cancelled = true;
  });

  function activeDocsTab() {
    return chromeApi.tabs
      .query({ active: true, currentWindow: true })
      .then((tabs) => {
        const tab = tabs[0];
        if (!tab?.id || !isGoogleDocsUrl(tab.url))
          throw new Error(
            "Open a Google Docs document, then open this panel from that tab.",
          );
        return tab;
      });
  }

  function wait(milliseconds) {
    return new Promise((resolve) => setTimeout(resolve, milliseconds));
  }

  async function typeDraft(text) {
    const characters = textCharacters(text);
    if (!characters.length) throw new Error("Load or enter a draft first.");
    if (characters.length > MAX_TYPED_CHARACTERS)
      throw new Error(
        "Drafts are limited to 1,800 characters. Ask AI to split longer text into sections.",
      );
    if (typingState) throw new Error("Typing is already in progress.");

    const tab = await activeDocsTab();
    const target = { tabId: tab.id };
    const state = { tabId: tab.id, cancelled: false };
    typingState = state;
    let attached = false;
    let inserted = 0;
    try {
      await chromeApi.debugger.attach(target, "1.3");
      attached = true;
      for (const character of characters) {
        if (state.cancelled) break;
        await chromeApi.debugger.sendCommand(target, "Input.insertText", {
          text: character,
        });
        inserted++;
        await wait(typeIntervalMs);
      }
      return {
        inserted,
        cancelled: state.cancelled,
        title: tab.title || "Google Docs",
      };
    } finally {
      if (attached) await chromeApi.debugger.detach(target);
      if (typingState === state) typingState = undefined;
    }
  }

  chromeApi.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message?.type === "GET_ACTIVE_DOC") {
      activeDocsTab()
        .then((tab) =>
          sendResponse({ ok: true, title: tab.title || "Google Docs" }),
        )
        .catch((error) => sendResponse({ ok: false, error: error.message }));
      return true;
    }

    if (message?.type === "TYPE_DRAFT") {
      typeDraft(message.text)
        .then((result) => sendResponse({ ok: true, ...result }))
        .catch((error) => sendResponse({ ok: false, error: error.message }));
      return true;
    }

    if (message?.type === "STOP_TYPING") {
      if (typingState) {
        typingState.cancelled = true;
        sendResponse({ ok: true });
      } else {
        sendResponse({ ok: false, error: "No typing is in progress." });
      }
      return false;
    }

    return false;
  });
}

if (typeof chrome !== "undefined") createDocsTypingController(chrome);
