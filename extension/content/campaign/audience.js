/**
 * Who can receive the campaign: the chosen Instagram segment plus imported spreadsheets,
 * minus the blacklist and the people the user unchecked.
 */

export const Segment = Object.freeze({
  /** Follow each other. */
  MUTUAL: "mutual",
  FOLLOWING: "following",
  FOLLOWERS: "followers",
  /** Only imported spreadsheets. */
  NONE: "none",
});

export const Source = Object.freeze({ FOLLOWER: "follower", FOLLOWING: "following", IMPORT: "import" });

/** Instagram lists each segment needs. */
export function listsFor(segment) {
  if (segment === Segment.MUTUAL) return ["followers", "following"];
  if (segment === Segment.FOLLOWING) return ["following"];
  if (segment === Segment.FOLLOWERS) return ["followers"];
  return [];
}

/**
 * @typedef {Object} AudienceEntry
 * @property {string} username
 * @property {string} fullName
 * @property {string[]} sources   Source values
 * @property {boolean} blocked    in the blacklist: never selected
 * @property {boolean} contacted  already messaged by an earlier campaign
 * @property {boolean} checked
 */

/**
 * @param {Object} input
 * @param {string} input.segment
 * @param {{ followers: { users: object[] }|null, following: { users: object[] }|null }} input.lists
 * @param {{ username: string, fullName: string }[]} input.imported
 * @param {Set<string>} input.blacklist
 * @param {Set<string>} input.excluded   unchecked by the user
 * @param {Set<string>} input.contacted
 * @returns {AudienceEntry[]}
 */
export function buildAudience({ segment, lists, imported, blacklist, excluded, contacted }) {
  const entries = new Map();
  const add = (user, source) => {
    const entry = entries.get(user.username);
    if (!entry) {
      entries.set(user.username, { username: user.username, fullName: user.fullName ?? "", sources: [source] });
      return;
    }
    if (!entry.sources.includes(source)) entry.sources.push(source);
    if (!entry.fullName && user.fullName) entry.fullName = user.fullName;
  };

  const followers = lists.followers?.users ?? [];
  const following = lists.following?.users ?? [];
  if (segment === Segment.MUTUAL) {
    const followerNames = new Set(followers.map((user) => user.username));
    for (const user of following) {
      if (!followerNames.has(user.username)) continue;
      add(user, Source.FOLLOWER);
      add(user, Source.FOLLOWING);
    }
  } else if (segment === Segment.FOLLOWING) {
    for (const user of following) add(user, Source.FOLLOWING);
  } else if (segment === Segment.FOLLOWERS) {
    for (const user of followers) add(user, Source.FOLLOWER);
  }
  for (const user of imported) add(user, Source.IMPORT);

  return [...entries.values()].map((entry) => {
    const blocked = blacklist.has(entry.username);
    return {
      ...entry,
      blocked,
      contacted: contacted.has(entry.username),
      checked: !blocked && !excluded.has(entry.username),
    };
  });
}
