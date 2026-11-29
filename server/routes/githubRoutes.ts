import crypto from 'node:crypto';
import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { optionalAuth, requireAuth, type AuthRequest } from '../auth.ts';
import type { GitHubRepoItem, GitHubUserSummary } from '../../src/shared/types.ts';

export const githubApiRoutes = Router();
export const githubAuthCallbackRoutes = Router();

interface OAuthStateEntry {
  uid: string;
  createdAt: number;
}

interface GitHubSessionEntry {
  accessToken: string;
  firebaseUid: string;
  user: GitHubUserSummary;
  createdAt: number;
}

const STATE_TTL_MS = 10 * 60 * 1000;
const SESSION_TTL_MS = 24 * 60 * 60 * 1000;

const pendingStates = new Map<string, OAuthStateEntry>();
const githubSessions = new Map<string, GitHubSessionEntry>();

function pruneStores() {
  const now = Date.now();
  for (const [k, v] of pendingStates.entries()) {
    if (now - v.createdAt > STATE_TTL_MS) pendingStates.delete(k);
  }
  for (const [k, v] of githubSessions.entries()) {
    if (now - v.createdAt > SESSION_TTL_MS) githubSessions.delete(k);
  }
}

function getAppBaseUrl(): string {
  const configured = (process.env.APP_URL || '').trim().replace(/\/+$/, '');
  if (configured && configured !== 'MY_APP_URL') {
    return configured;
  }
  const port = Number(process.env.PORT || 3000);
  return `http://localhost:${port}`;
}

function getCallbackUrl(): string {
  return `${getAppBaseUrl()}/auth/github/callback`;
}

function getGitHubCredentials(): { clientId: string; clientSecret: string } | null {
  const clientId = (process.env.GITHUB_CLIENT_ID || '').trim();
  const clientSecret = (process.env.GITHUB_CLIENT_SECRET || '').trim();
  if (!clientId || !clientSecret) return null;
  return { clientId, clientSecret };
}

function getSessionFromHeader(req: AuthRequest): GitHubSessionEntry | null {
  pruneStores();
  const token = String(req.headers['x-github-session'] || '').trim();
  if (!token || !/^[a-f0-9]{64}$/.test(token)) return null;
  const session = githubSessions.get(token);
  if (!session) return null;
  if (req.currentUser && session.firebaseUid !== req.currentUser.uid) {
    return null;
  }
  return session;
}

function safeInlineJson(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

function renderPopupResultHtml(payload: Record<string, unknown>, message: string): string {
  const safeJson = safeInlineJson(payload);
  const safeText = message
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>GitHub Authorization — Aqua Community</title>
    <style>
      body { font-family: system-ui, sans-serif; background: #0f172a; color: #f8fafc; display: flex; align-items: center; justify-content: center; min-height: 100vh; margin: 0; padding: 24px; text-align: center; }
      .card { max-width: 420px; background: #1e293b; border: 1px solid #334155; border-radius: 12px; padding: 24px; }
      p { color: #cbd5e1; font-size: 14px; line-height: 1.5; }
    </style>
  </head>
  <body>
    <div class="card">
      <h2>Aqua Community</h2>
      <p>${safeText}</p>
    </div>
    <script>
      (function () {
        var payload = ${safeJson};
        if (window.opener) {
          window.opener.postMessage(payload, '*');
          window.close();
        } else {
          setTimeout(function () { window.location.href = '/showcase'; }, 1200);
        }
      })();
    </script>
  </body>
</html>`;
}

function inferPagesUrl(owner: string, repo: string): string {
  const lowerOwner = owner.toLowerCase();
  const lowerRepo = repo.toLowerCase();
  if (lowerRepo === `${lowerOwner}.github.io`) {
    return `https://${lowerOwner}.github.io/`;
  }
  return `https://${lowerOwner}.github.io/${repo}/`;
}

const VALID_GITHUB_SEGMENT = /^[a-zA-Z0-9._-]+$/;

githubApiRoutes.get('/github/status', optionalAuth, (req: AuthRequest, res) => {
  const creds = getGitHubCredentials();
  const session = req.currentUser ? getSessionFromHeader(req) : null;
  res.json({
    configured: Boolean(creds),
    connected: Boolean(session),
    user: session?.user || null,
    callbackUrl: getCallbackUrl(),
  });
});

githubApiRoutes.get('/github/auth-url', requireAuth, (req: AuthRequest, res) => {
  pruneStores();
  const creds = getGitHubCredentials();
  const callbackUrl = getCallbackUrl();

  if (!creds) {
    return res.status(503).json({
      error:
        'GitHub OAuth credentials are not configured. Set GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET in Settings > Secrets.',
      configured: false,
      callbackUrl,
    });
  }

  const state = crypto.randomBytes(24).toString('hex');
  pendingStates.set(state, {
    uid: req.currentUser!.uid,
    createdAt: Date.now(),
  });

  const params = new URLSearchParams({
    client_id: creds.clientId,
    redirect_uri: callbackUrl,
    scope: 'public_repo read:user',
    state,
  });

  res.json({
    url: `https://github.com/login/oauth/authorize?${params.toString()}`,
    callbackUrl,
  });
});

githubApiRoutes.post('/github/disconnect', requireAuth, (req: AuthRequest, res) => {
  const token = String(req.headers['x-github-session'] || '').trim();
  const existing = githubSessions.get(token);
  if (existing && existing.firebaseUid === req.currentUser!.uid) {
    githubSessions.delete(token);
  }
  res.json({ disconnected: true });
});

githubApiRoutes.get('/github/repos', requireAuth, async (req: AuthRequest, res) => {
  const session = getSessionFromHeader(req);
  if (!session) {
    return res.status(401).json({ error: 'GitHub account is not connected. Connect GitHub first.' });
  }

  try {
    const ghRes = await fetch(
      'https://api.github.com/user/repos?sort=updated&per_page=50&affiliation=owner',
      {
        headers: {
          Authorization: `Bearer ${session.accessToken}`,
          Accept: 'application/vnd.github+json',
          'User-Agent': 'Aqua-Community-App',
        },
      },
    );

    const payload = await ghRes.json();
    if (!ghRes.ok) {
      if (ghRes.status === 401) {
        const token = String(req.headers['x-github-session'] || '').trim();
        githubSessions.delete(token);
      }
      return res.status(ghRes.status).json({
        error: payload?.message || 'Unable to load GitHub repositories.',
      });
    }

    const repos: GitHubRepoItem[] = (Array.isArray(payload) ? payload : []).map((r: any) => {
      const owner = String(r?.owner?.login || session.user.login);
      const name = String(r?.name || '');
      const hasPages = Boolean(r?.has_pages);
      return {
        id: Number(r?.id || 0),
        name,
        fullName: String(r?.full_name || `${owner}/${name}`),
        owner,
        description: String(r?.description || ''),
        htmlUrl: String(r?.html_url || ''),
        homepage: String(r?.homepage || ''),
        hasPages,
        pagesUrl: hasPages ? inferPagesUrl(owner, name) : '',
        defaultBranch: String(r?.default_branch || 'main'),
        language: String(r?.language || ''),
        topics: Array.isArray(r?.topics) ? r.topics.slice(0, 8).map(String) : [],
        stars: Number(r?.stargazers_count || 0),
        updatedAt: String(r?.updated_at || ''),
        isPrivate: Boolean(r?.private),
      };
    });

    return res.json({ repos, user: session.user });
  } catch (err: any) {
    return res.status(502).json({ error: err?.message || 'GitHub API request failed.' });
  }
});

const publishSiteSchema = z.object({
  owner: z.string().trim().min(1).max(100).regex(VALID_GITHUB_SEGMENT, 'Invalid GitHub owner'),
  repo: z.string().trim().min(1).max(100).regex(VALID_GITHUB_SEGMENT, 'Invalid GitHub repository'),
  branch: z.string().trim().min(1).max(100).optional(),
  path: z.enum(['/', '/docs']).optional().default('/'),
  enablePages: z.boolean().optional().default(true),
});

githubApiRoutes.post('/github/publish-site', requireAuth, async (req: AuthRequest, res) => {
  const session = getSessionFromHeader(req);
  if (!session) {
    return res.status(401).json({ error: 'GitHub account is not connected. Connect GitHub first.' });
  }

  const parsed = publishSiteSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid repository selection' });
  }

  const { owner, repo, path: pagesPath, enablePages } = parsed.data;
  const ghHeaders = {
    Authorization: `Bearer ${session.accessToken}`,
    Accept: 'application/vnd.github+json',
    'User-Agent': 'Aqua-Community-App',
    'Content-Type': 'application/json',
  };

  try {
    const repoRes = await fetch(`https://api.github.com/repos/${owner}/${repo}`, {
      headers: ghHeaders,
    });
    const repoData = await repoRes.json();
    if (!repoRes.ok) {
      return res.status(repoRes.status).json({
        error: repoData?.message || 'Could not inspect GitHub repository.',
      });
    }

    const langRes = await fetch(`https://api.github.com/repos/${owner}/${repo}/languages`, {
      headers: ghHeaders,
    });
    const langData = langRes.ok ? ((await langRes.json()) as Record<string, number>) : {};
    const languages = Object.keys(langData).slice(0, 6);

    const targetBranch = parsed.data.branch || String(repoData.default_branch || 'main');
    let publishedSiteUrl = '';

    // Check existing GitHub Pages configuration
    const pagesCheckRes = await fetch(`https://api.github.com/repos/${owner}/${repo}/pages`, {
      headers: ghHeaders,
    });

    if (pagesCheckRes.ok) {
      const pagesInfo = await pagesCheckRes.json();
      publishedSiteUrl = String(pagesInfo?.html_url || inferPagesUrl(owner, repo));
    } else if (enablePages) {
      if (repoData.private) {
        return res.status(400).json({
          error:
            'GitHub Pages requires a public repository on standard GitHub accounts. Make the repository public or provide an external live URL.',
        });
      }

      const createPagesRes = await fetch(`https://api.github.com/repos/${owner}/${repo}/pages`, {
        method: 'POST',
        headers: ghHeaders,
        body: JSON.stringify({
          source: {
            branch: targetBranch,
            path: pagesPath,
          },
        }),
      });
      const createPagesData = await createPagesRes.json().catch(() => ({}));
      if (!createPagesRes.ok) {
        return res.status(createPagesRes.status).json({
          error:
            createPagesData?.message ||
            'Unable to enable GitHub Pages on this repository. Ensure the selected branch exists.',
        });
      }
      publishedSiteUrl = String(createPagesData?.html_url || inferPagesUrl(owner, repo));
    }

    const fallbackLiveUrl = String(repoData.homepage || '').trim();
    const finalLiveUrl = publishedSiteUrl || fallbackLiveUrl;

    const techStack = Array.from(
      new Set([
        ...languages,
        ...(Array.isArray(repoData.topics) ? repoData.topics.slice(0, 4).map(String) : []),
      ]),
    ).slice(0, 8);

    return res.json({
      draft: {
        title: String(repoData.name || repo).slice(0, 80),
        tagline: String(repoData.description || `Published from GitHub (${owner}/${repo})`).slice(0, 140),
        description: [
          repoData.description || `Live website published from ${repoData.full_name}.`,
          finalLiveUrl ? `Live Site: ${finalLiveUrl}` : '',
          `Default branch: ${targetBranch} · Stars: ${Number(repoData.stargazers_count || 0)}`,
        ]
          .filter(Boolean)
          .join('\n\n'),
        techStack: techStack.length > 0 ? techStack : [String(repoData.language || 'Web')],
        category: 'Web development',
        status: finalLiveUrl ? 'Released' : 'Open Source',
        githubUrl: String(repoData.html_url || ''),
        demoUrl: finalLiveUrl,
        publishedSiteUrl: finalLiveUrl,
        githubRepoFullName: String(repoData.full_name || `${owner}/${repo}`),
        sourceType: 'github' as const,
      },
      pagesEnabled: Boolean(publishedSiteUrl),
    });
  } catch (err: any) {
    return res.status(502).json({ error: err?.message || 'Failed to publish site from GitHub.' });
  }
});

async function handleGitHubCallback(req: Request, res: Response) {
  pruneStores();
  const oauthError = typeof req.query.error === 'string' ? req.query.error : '';
  const oauthErrorDesc =
    typeof req.query.error_description === 'string' ? req.query.error_description : '';
  const code = typeof req.query.code === 'string' ? req.query.code : '';
  const state = typeof req.query.state === 'string' ? req.query.state : '';

  if (oauthError) {
    return res
      .status(400)
      .send(
        renderPopupResultHtml(
          { type: 'GITHUB_OAUTH_ERROR', error: oauthErrorDesc || oauthError },
          `GitHub authorization cancelled: ${oauthErrorDesc || oauthError}`,
        ),
      );
  }

  if (!code || !state) {
    return res
      .status(400)
      .send(
        renderPopupResultHtml(
          { type: 'GITHUB_OAUTH_ERROR', error: 'Missing authorization code or state.' },
          'Missing GitHub authorization parameters.',
        ),
      );
  }

  const stateRecord = pendingStates.get(state);
  pendingStates.delete(state);
  if (!stateRecord || Date.now() - stateRecord.createdAt > STATE_TTL_MS) {
    return res
      .status(400)
      .send(
        renderPopupResultHtml(
          { type: 'GITHUB_OAUTH_ERROR', error: 'Expired or invalid OAuth state. Please try again.' },
          'Authorization state expired. Please close this window and retry.',
        ),
      );
  }

  const creds = getGitHubCredentials();
  if (!creds) {
    return res
      .status(503)
      .send(
        renderPopupResultHtml(
          { type: 'GITHUB_OAUTH_ERROR', error: 'GitHub OAuth credentials missing on server.' },
          'Server OAuth configuration missing.',
        ),
      );
  }

  try {
    const tokenRes = await fetch('https://github.com/login/oauth/access_token', {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        client_id: creds.clientId,
        client_secret: creds.clientSecret,
        code,
        redirect_uri: getCallbackUrl(),
      }),
    });

    const tokenData = (await tokenRes.json()) as {
      access_token?: string;
      error?: string;
      error_description?: string;
    };

    if (!tokenRes.ok || !tokenData.access_token) {
      const msg = tokenData.error_description || tokenData.error || 'Token exchange failed';
      return res
        .status(400)
        .send(renderPopupResultHtml({ type: 'GITHUB_OAUTH_ERROR', error: msg }, msg));
    }

    const userRes = await fetch('https://api.github.com/user', {
      headers: {
        Authorization: `Bearer ${tokenData.access_token}`,
        Accept: 'application/vnd.github+json',
        'User-Agent': 'Aqua-Community-App',
      },
    });
    const ghUser = await userRes.json();
    if (!userRes.ok || !ghUser?.login) {
      return res
        .status(400)
        .send(
          renderPopupResultHtml(
            { type: 'GITHUB_OAUTH_ERROR', error: 'Unable to fetch GitHub profile.' },
            'Unable to fetch GitHub profile.',
          ),
        );
    }

    const user: GitHubUserSummary = {
      login: String(ghUser.login),
      name: String(ghUser.name || ghUser.login),
      avatarUrl: String(ghUser.avatar_url || ''),
      htmlUrl: String(ghUser.html_url || `https://github.com/${ghUser.login}`),
    };

    const sessionToken = crypto.randomBytes(32).toString('hex');
    githubSessions.set(sessionToken, {
      accessToken: tokenData.access_token,
      firebaseUid: stateRecord.uid,
      user,
      createdAt: Date.now(),
    });

    return res.send(
      renderPopupResultHtml(
        {
          type: 'GITHUB_OAUTH_SUCCESS',
          sessionToken,
          user,
        },
        `Connected as @${user.login}. You can close this window.`,
      ),
    );
  } catch (err: any) {
    const msg = err?.message || 'GitHub OAuth failed';
    return res
      .status(500)
      .send(renderPopupResultHtml({ type: 'GITHUB_OAUTH_ERROR', error: msg }, msg));
  }
}

githubAuthCallbackRoutes.get(['/github/callback', '/github/callback/'], handleGitHubCallback);
