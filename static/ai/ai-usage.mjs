const STORAGE_KEY = "abyss-ai-daily-usage";
export const AI_DAILY_PROMPT_LIMIT = 20;
export const AI_PRO_PROMPT_MULTIPLIER = 10;
export const AI_PRO_DAILY_PROMPT_LIMIT =
  AI_DAILY_PROMPT_LIMIT * AI_PRO_PROMPT_MULTIPLIER;

function validLimit(value, fallback = AI_DAILY_PROMPT_LIMIT) {
  const limit = Number(value);
  return Number.isFinite(limit) && limit > 0
    ? Math.floor(limit)
    : fallback;
}

function localDateKey(date) {
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
}

export function createAIUsage(
  storage,
  now = () => new Date(),
  limit = AI_DAILY_PROMPT_LIMIT,
) {
  let dailyLimit = validLimit(limit);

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
      ? { date, used: Math.min(saved.used, dailyLimit) }
      : { date, used: 0 };
  }

  return {
    setLimit(value) {
      dailyLimit = validLimit(value, dailyLimit);
    },
    snapshot() {
      const { date, used } = read();
      return {
        date,
        used,
        limit: dailyLimit,
        remaining: dailyLimit - used,
        percent: Math.round((used / dailyLimit) * 100),
      };
    },
    consume() {
      const current = read();
      if (current.used >= dailyLimit) {
        return {
          ...current,
          limit: dailyLimit,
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
        limit: dailyLimit,
        remaining: dailyLimit - used,
        percent: Math.round((used / dailyLimit) * 100),
        allowed: true,
      };
    },
  };
}
