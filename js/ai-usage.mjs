const STORAGE_KEY = "tardigrade-ai-daily-usage";
export const AI_DAILY_PROMPT_LIMIT = 20;

function localDateKey(date) {
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
}

export function createAIUsage(storage, now = () => new Date()) {
  function read() {
    const date = localDateKey(now());
    const raw = storage.getItem(STORAGE_KEY);
    if (!raw) return { date, used: 0 };

    let saved;
    try {
      saved = JSON.parse(raw);
    } catch {
      return { date, used: 0 };
    }
    return saved?.date === date && Number.isInteger(saved.used) && saved.used >= 0
      ? { date, used: Math.min(saved.used, AI_DAILY_PROMPT_LIMIT) }
      : { date, used: 0 };
  }

  return {
    snapshot() {
      const { date, used } = read();
      return {
        date,
        used,
        limit: AI_DAILY_PROMPT_LIMIT,
        remaining: AI_DAILY_PROMPT_LIMIT - used,
        percent: Math.round((used / AI_DAILY_PROMPT_LIMIT) * 100),
      };
    },
    consume() {
      const current = read();
      if (current.used >= AI_DAILY_PROMPT_LIMIT) {
        return {
          ...current,
          limit: AI_DAILY_PROMPT_LIMIT,
          remaining: 0,
          percent: 100,
          allowed: false,
        };
      }

      const used = current.used + 1;
      storage.setItem(STORAGE_KEY, JSON.stringify({ date: current.date, used }));
      return {
        date: current.date,
        used,
        limit: AI_DAILY_PROMPT_LIMIT,
        remaining: AI_DAILY_PROMPT_LIMIT - used,
        percent: Math.round((used / AI_DAILY_PROMPT_LIMIT) * 100),
        allowed: true,
      };
    },
  };
}
