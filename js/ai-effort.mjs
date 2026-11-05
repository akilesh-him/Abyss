export const AI_EFFORT_LEVELS = Object.freeze([
  Object.freeze({
    id: "instant",
    label: "Instant",
    description: "Quick replies for simple questions and everyday tasks.",
    preferred: Object.freeze([
      "groq:openai/gpt-oss-20b",
      "vercel:google/gemini-3.8-flash",
    ]),
  }),
  Object.freeze({
    id: "medium",
    label: "Medium",
    description: "A balanced choice for most conversations.",
    preferred: Object.freeze([
      "workers:@cf/google/gemma-4-26b-a4b-it",
      "vercel:openai/gpt-6-astra",
    ]),
  }),
  Object.freeze({
    id: "high",
    label: "High",
    description: "More careful help for involved questions and projects.",
    preferred: Object.freeze([
      "workers:@cf/meta/llama-3.3-70b-instruct-fp8-fast",
      "groq:openai/gpt-oss-120b",
    ]),
  }),
  Object.freeze({
    id: "ultrathink",
    label: "Ultrathink",
    description: "Takes more time for challenging, multi-step problems.",
    preferred: Object.freeze([
      "groq:openai/gpt-oss-120b",
      "vercel:openai/gpt-6.1-sol",
    ]),
  }),
]);

export function assignEffortModels(models) {
  const capable = models.filter(
    (model) =>
      model &&
      model.supportsTools === true &&
      typeof model.provider === "string" &&
      typeof model.id === "string",
  );
  const used = new Set();
  const selected = AI_EFFORT_LEVELS.map((level) => {
    const model = level.preferred
      .map((key) => capable.find((item) => `${item.provider}:${item.id}` === key))
      .find((item) => item && !used.has(`${item.provider}:${item.id}`));
    if (model) used.add(`${model.provider}:${model.id}`);
    return model || null;
  });
  const remaining = capable.filter(
    (model) => !used.has(`${model.provider}:${model.id}`),
  );
  const missing = selected.flatMap((model, index) => model ? [] : [index]);

  missing.forEach((levelIndex, missingIndex) => {
    if (!remaining.length) return;
    const target = missing.length <= 1
      ? Math.floor((remaining.length - 1) / 2)
      : Math.round(missingIndex * (remaining.length - 1) / (missing.length - 1));
    selected[levelIndex] = remaining.splice(target, 1)[0];
  });

  const fallback = capable[0] || null;
  return AI_EFFORT_LEVELS.map((level, index) => ({
    ...level,
    model: selected[index] || fallback,
  }));
}
