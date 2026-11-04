import { MAX_TYPED_CHARACTERS, textCharacters } from "./typing-policy.mjs";

const documentName = document.getElementById("document-name");
const loadButton = document.getElementById("load-draft");
const draft = document.getElementById("draft");
const characterCount = document.getElementById("character-count");
const startButton = document.getElementById("start");
const stopButton = document.getElementById("stop");
const status = document.getElementById("status");

function send(message) {
  return chrome.runtime.sendMessage(message);
}

function updateDraft() {
  const count = textCharacters(draft.value).length;
  characterCount.textContent = count + " / " + MAX_TYPED_CHARACTERS;
  startButton.disabled = count === 0 || count > MAX_TYPED_CHARACTERS;
}

draft.addEventListener("input", updateDraft);

send({ type: "GET_ACTIVE_DOC" }).then((result) => {
  if (!result?.ok) {
    documentName.textContent = "No active Google Docs document";
    status.textContent = result?.error || "Open a Google Docs document first.";
    startButton.disabled = true;
    return;
  }
  documentName.textContent = "Typing into: " + result.title;
});

loadButton.addEventListener("click", async () => {
  loadButton.disabled = true;
  status.textContent = "Reading clipboard…";
  try {
    draft.value = await navigator.clipboard.readText();
    updateDraft();
    status.textContent = draft.value
      ? "Review and edit the draft before typing."
      : "Clipboard is empty. Prepare a draft in Tardigrade AI first.";
  } catch (error) {
    status.textContent = "Could not read the clipboard. Allow clipboard access and try again.";
    console.error("Could not load Google Docs draft", error);
  } finally {
    loadButton.disabled = false;
  }
});

startButton.addEventListener("click", async () => {
  if (!draft.value || textCharacters(draft.value).length > MAX_TYPED_CHARACTERS)
    return;
  startButton.disabled = true;
  loadButton.disabled = true;
  stopButton.hidden = false;
  status.textContent = "Typing at a steady pace. Keep this document open.";
  try {
    const result = await send({ type: "TYPE_DRAFT", text: draft.value });
    if (!result?.ok) throw new Error(result?.error || "Could not type into Google Docs.");
    status.textContent = result.cancelled
      ? "Typing stopped. Check the document for the text already inserted."
      : "Finished typing. Review the document before sharing it.";
  } catch (error) {
    status.textContent = error.message + " Check the document for any text already inserted.";
  } finally {
    stopButton.hidden = true;
    loadButton.disabled = false;
    updateDraft();
  }
});

stopButton.addEventListener("click", async () => {
  stopButton.disabled = true;
  status.textContent = "Stopping…";
  try {
    await send({ type: "STOP_TYPING" });
  } catch (error) {
    status.textContent = error.message || "Could not stop typing.";
  }
});

updateDraft();
