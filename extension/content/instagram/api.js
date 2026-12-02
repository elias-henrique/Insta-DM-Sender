/**
 * Read-only calls to the endpoints instagram.com itself uses to show the
 * "followers" and "following" lists of the logged-in account.
 *
 * Requests run inside the Instagram tab, with the user's own session, one page at a time.
 */

/** Public id of the Instagram web app, sent by instagram.com in the same header. */
const WEB_APP_ID = "936619743392459";
const PAGE_SIZE = 50;
/** Page size of the web app itself, used if the larger page is refused. */
const FALLBACK_PAGE_SIZE = 12;

let pageSize = PAGE_SIZE;

export const FriendshipKind = Object.freeze({ FOLLOWERS: "followers", FOLLOWING: "following" });

export class InstagramApiError extends Error {
  /** @param {string} message @param {{ status?: number, rateLimited?: boolean, loginRequired?: boolean }} details */
  constructor(message, { status = 0, rateLimited = false, loginRequired = false } = {}) {
    super(message);
    this.status = status;
    this.rateLimited = rateLimited;
    this.loginRequired = loginRequired;
  }
}

function readCookie(name) {
  const entry = document.cookie.split("; ").find((part) => part.startsWith(`${name}=`));
  return entry ? decodeURIComponent(entry.slice(name.length + 1)) : null;
}

/** Numeric id of the logged-in account, or null when logged out. */
export const getViewerId = () => readCookie("ds_user_id");

function headers() {
  let claim = "0";
  try {
    claim = sessionStorage.getItem("www-claim-v2") ?? "0";
  } catch {
    // storage blocked: "0" is accepted
  }
  return {
    "X-IG-App-ID": WEB_APP_ID,
    "X-Requested-With": "XMLHttpRequest",
    "X-CSRFToken": readCookie("csrftoken") ?? "",
    "X-IG-WWW-Claim": claim,
  };
}

async function getJson(path) {
  let response;
  try {
    response = await fetch(path, { credentials: "include", headers: headers() });
  } catch {
    throw new InstagramApiError("sem conexão com o Instagram");
  }
  const body = await response.json().catch(() => null);
  const message = String(body?.message ?? "");

  if (response.status === 429 || body?.spam || /wait a few minutes|tente novamente|try again/i.test(message)) {
    throw new InstagramApiError("o Instagram pediu para esperar", { status: response.status, rateLimited: true });
  }
  if (response.status === 401 || body?.require_login || /login_required/i.test(message)) {
    throw new InstagramApiError("sessão expirada", { status: response.status, loginRequired: true });
  }
  if (!response.ok || !body || body.status === "fail") {
    throw new InstagramApiError(message || `HTTP ${response.status}`, { status: response.status });
  }
  return body;
}

/**
 * One page of the followers or following list.
 * @param {"followers"|"following"} kind
 * @param {string} userId
 * @param {string|null} maxId cursor returned by the previous page
 * @returns {Promise<{ users: { username: string, fullName: string }[], nextMaxId: string|null }>}
 */
export async function fetchFriendshipPage(kind, userId, maxId = null) {
  const request = (count) => {
    const params = new URLSearchParams({ count: String(count) });
    if (maxId) params.set("max_id", maxId);
    if (kind === FriendshipKind.FOLLOWERS) params.set("search_surface", "follow_list_page");
    return getJson(`/api/v1/friendships/${encodeURIComponent(userId)}/${kind}/?${params}`);
  };

  let data;
  try {
    data = await request(pageSize);
  } catch (error) {
    if (error.status !== 400 || pageSize === FALLBACK_PAGE_SIZE) throw error;
    pageSize = FALLBACK_PAGE_SIZE;
    data = await request(pageSize);
  }

  return {
    users: (data.users ?? [])
      .filter((user) => user?.username)
      .map((user) => ({ username: String(user.username).toLowerCase(), fullName: String(user.full_name ?? "").trim() })),
    nextMaxId: data.next_max_id ? String(data.next_max_id) : null,
  };
}
