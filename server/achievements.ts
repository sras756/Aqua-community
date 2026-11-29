import { safeJsonParse, sqlite } from './db.ts';
import type { AchievementBadge } from '../src/shared/types.ts';

export function evaluateAchievements(uid: string): AchievementBadge[] {
  const user = sqlite
    .prepare('SELECT reputation, achievements_json FROM users WHERE uid = ?')
    .get(uid) as { reputation: number; achievements_json: string } | undefined;
  if (!user) return [];

  const current = safeJsonParse<AchievementBadge[]>(user.achievements_json, []);
  const have = new Set(current.map((a) => a.id));
  const now = new Date().toISOString();

  const postCount = (
    sqlite.prepare('SELECT COUNT(*) as c FROM posts WHERE author_uid = ? AND is_deleted = 0').get(uid) as {
      c: number;
    }
  ).c;
  const communityCount = (
    sqlite.prepare('SELECT COUNT(*) as c FROM communities WHERE owner_uid = ?').get(uid) as {
      c: number;
    }
  ).c;
  const projectCount = (
    sqlite.prepare('SELECT COUNT(*) as c FROM projects WHERE owner_uid = ?').get(uid) as { c: number }
  ).c;
  const watchlistCount = (
    sqlite.prepare('SELECT COUNT(*) as c FROM watchlists WHERE user_uid = ?').get(uid) as {
      c: number;
    }
  ).c;

  const candidates: Array<{ condition: boolean; badge: AchievementBadge }> = [
    {
      condition: postCount >= 1,
      badge: {
        id: 'first_post',
        label: 'First Signal',
        description: 'Published your first community post.',
        earnedAt: now,
      },
    },
    {
      condition: communityCount >= 1,
      badge: {
        id: 'founder',
        label: 'Community Founder',
        description: 'Created a community on Aqua Community.',
        earnedAt: now,
      },
    },
    {
      condition: projectCount >= 1,
      badge: {
        id: 'builder',
        label: 'Showcase Builder',
        description: 'Published a project to the Developer Showcase.',
        earnedAt: now,
      },
    },
    {
      condition: watchlistCount >= 5,
      badge: {
        id: 'curator',
        label: 'Series Curator',
        description: 'Tracked 5 or more titles in your Entertainment Watchlist.',
        earnedAt: now,
      },
    },
    {
      condition: user.reputation >= 25,
      badge: {
        id: 'trusted_voice',
        label: 'Trusted Voice',
        description: 'Reached 25+ community reputation from peer upvotes.',
        earnedAt: now,
      },
    },
  ];

  let changed = false;
  for (const item of candidates) {
    if (item.condition && !have.has(item.badge.id)) {
      current.push(item.badge);
      have.add(item.badge.id);
      changed = true;
    }
  }

  if (changed) {
    sqlite
      .prepare('UPDATE users SET achievements_json = ?, updated_at = ? WHERE uid = ?')
      .run(JSON.stringify(current), now, uid);
  }

  return current;
}
