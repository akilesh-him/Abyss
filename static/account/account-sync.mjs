const TABLE = "slipstream_account_data";
const ARRAY_LIMITS = {
  history: 30,
  activity: 50,
};

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function object(value) {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value
    : {};
}

function mergeUnique(left, right, key) {
  const result = [];
  const seen = new Set();
  for (const item of [...(Array.isArray(left) ? left : []), ...(Array.isArray(right) ? right : [])]) {
    const identity = key(item);
    if (identity === null || seen.has(identity)) continue;
    seen.add(identity);
    result.push(item);
  }
  return result;
}

function mergeRecords(left, right, field, limit) {
  return mergeUnique(left, right, (item) => {
    if (!item || typeof item !== "object" || typeof item[field] !== "string")
      return null;
    return item[field] + "\u0000" + String(Number(item.time) || 0);
  })
    .sort((a, b) => (Number(b.time) || 0) - (Number(a.time) || 0))
    .slice(0, limit);
}

export function mergeAccountData(cloudData, localData) {
  const local = object(localData);
  const cloud = {
    ...clone(local),
    ...clone(object(cloudData)),
  };
  const cloudProfile = object(cloud.profile);
  const localProfile = object(local.profile);
  const cloudSettings = object(cloudProfile.avatarSettings);
  const localSettings = object(localProfile.avatarSettings);
  const xp = Math.max(
    0,
    Math.floor(Number(cloudProfile.xp) || 0),
    Math.floor(Number(localProfile.xp) || 0),
  );
  const coins = Math.max(
    0,
    Math.floor(Number(cloudProfile.coins) || 0),
    Math.floor(Number(localProfile.coins) || 0),
  );

  cloud.profile = {
    ...localProfile,
    ...cloudProfile,
    xp,
    coins,
    level: Math.max(
      1,
      Math.floor(Number(cloudProfile.level) || 1),
      Math.floor(Number(localProfile.level) || 1),
      1 + Math.floor(xp / 250),
    ),
    avatarSettings: {
      ...localSettings,
      ...cloudSettings,
      owned: mergeUnique(
        localSettings.owned,
        cloudSettings.owned,
        (id) => (typeof id === "string" ? id : null),
      ),
    },
  };

  for (const field of ["favorites", "collections", "friends"]) {
    cloud[field] = mergeUnique(local[field], cloud[field], (value) =>
      typeof value === "string" ? value : null,
    );
  }
  cloud.history = mergeRecords(local.history, cloud.history, "name", ARRAY_LIMITS.history);
  cloud.activity = mergeRecords(local.activity, cloud.activity, "text", ARRAY_LIMITS.activity);
  cloud.requests = mergeUnique(
    local.requests,
    cloud.requests,
    (value) => (typeof value === "string" ? value : null),
  );
  cloud.achievements = mergeUnique(
    local.achievements,
    cloud.achievements,
    (value) => (typeof value === "string" ? value : null),
  );
  cloud.settings = { ...object(local.settings), ...object(cloud.settings) };
  cloud.lastVisit = Math.max(
    Number(local.lastVisit) || 0,
    Number(cloud.lastVisit) || 0,
  ) || null;
  return cloud;
}

export function createAccountSync({
  client,
  getData,
  setData,
  onStatus = () => {},
  debounceMs = 700,
}) {
  if (!client?.auth || typeof client.from !== "function")
    throw new Error("Supabase account services are unavailable.");

  let user = null;
  let ready = false;
  let stopped = false;
  let generation = 0;
  let timer = null;
  let inFlight = null;
  let dirty = false;
  let status = "Checking account session…";

  function publish(message, currentUser = user) {
    status = message;
    onStatus({ status, user: currentUser });
  }

  function snapshot() {
    return { status, user };
  }

  async function saveUserData(currentUser) {
    const { error } = await client.from(TABLE).upsert(
      {
        user_id: currentUser.id,
        data: getData(),
        updated_at: new Date().toISOString(),
      },
      { onConflict: "user_id" },
    );
    if (error) throw error;
  }

  async function flush() {
    if (!ready || !user || stopped) return;
    if (inFlight) {
      await inFlight;
      if (dirty) return flush();
      return;
    }
    dirty = false;
    const currentUser = user;
    const currentGeneration = generation;
    inFlight = saveUserData(currentUser);
    try {
      await inFlight;
      if (currentGeneration === generation && user?.id === currentUser.id) {
        publish("Account data saved.");
      }
    } catch (error) {
      if (currentGeneration === generation)
        publish("Could not save account data: " + error.message);
    } finally {
      inFlight = null;
    }
    if (dirty && currentGeneration === generation) return flush();
  }

  function scheduleSave() {
    if (!ready || !user || stopped) return;
    dirty = true;
    clearTimeout(timer);
    timer = setTimeout(() => void flush(), debounceMs);
  }

  async function loadUser(currentUser, currentGeneration) {
    ready = false;
    dirty = false;
    publish("Loading account data…", currentUser);
    try {
      const { data: row, error } = await client
        .from(TABLE)
        .select("data")
        .eq("user_id", currentUser.id)
        .maybeSingle();
      if (error) throw error;
      if (stopped || currentGeneration !== generation) return;

      const localData = getData();
      const accountData = row?.data
        ? mergeAccountData(row.data, localData)
        : localData;
      if (row?.data) setData(accountData);
      if (stopped || currentGeneration !== generation) return;
      await saveUserData(currentUser);
      if (stopped || currentGeneration !== generation) return;
      ready = true;
      publish(
        row?.data
          ? "Account data loaded and synced."
          : "Account created. This device's profile was saved to your account.",
        currentUser,
      );
    } catch (error) {
      if (currentGeneration === generation) {
        ready = false;
        publish("Could not load account data: " + error.message, currentUser);
      }
    }
  }

  function onAuthStateChange(event, session) {
    if (stopped) return;
    const nextUser = session?.user || null;
    if (!nextUser) {
      generation++;
      clearTimeout(timer);
      ready = false;
      user = null;
      dirty = false;
      publish("Not signed in.", null);
      return;
    }
    if (user?.id === nextUser.id && ready) return;
    user = nextUser;
    const currentGeneration = ++generation;
    clearTimeout(timer);
    setTimeout(() => void loadUser(nextUser, currentGeneration), 0);
  }

  const { data } = client.auth.onAuthStateChange(onAuthStateChange);
  const subscription = data?.subscription;
  const stateListener = () => scheduleSave();
  if (typeof window !== "undefined")
    window.addEventListener("ubgstatechange", stateListener);

  return {
    snapshot,
    flush,
    stop() {
      stopped = true;
      generation++;
      clearTimeout(timer);
      subscription?.unsubscribe();
      if (typeof window !== "undefined")
        window.removeEventListener("ubgstatechange", stateListener);
    },
  };
}
