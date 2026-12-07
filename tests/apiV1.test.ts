import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import http from 'node:http';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';

// Force an isolated in-memory SQLite database before loading any server modules.
process.env.AQUA_DB_PATH = ':memory:';
process.env.API_V1_CORS_ORIGINS = 'https://assistant.example.com';

import express from 'express';

const { sqlite } = await import('../server/db.ts');
const { apiV1Routes } = await import('../server/routes/apiV1Routes.ts');
const { docsRoutes } = await import('../server/routes/docsRoutes.ts');
const { clearApiV1RateLimits } = await import('../server/middleware/apiV1Security.ts');
const {
  createApiKey,
  getApiKeyById,
  getApiKeyOverviewStats,
  listApiAuditLogs,
  listApiKeys,
  purgeInactiveApiKeys,
  revokeApiKey,
  rotateApiKey,
  updateApiKey,
} = await import('../server/services/apiKeyService.ts');

let server: http.Server;
let baseUrl = '';
let readOnlyKey = '';
let readOnlyKeyId = '';
let readWriteKey = '';
let readWriteKeyId = '';
let createdArticleId = '';
let createdArticleSlug = '';
let approvedCommentId = '';
let hiddenCommentId = '';

async function apiReq(
  path: string,
  options: {
    method?: string;
    token?: string;
    body?: unknown;
    headers?: Record<string, string>;
  } = {},
) {
  const headers: Record<string, string> = {
    ...(options.headers || {}),
  };
  if (options.token) {
    headers.Authorization = `Bearer ${options.token}`;
  }
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  const res = await fetch(`${baseUrl}${path}`, {
    method: options.method || 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  const contentType = res.headers.get('content-type') || '';
  const data = contentType.includes('application/json') ? await res.json() : await res.text();
  return { status: res.status, headers: res.headers, data };
}

before(async () => {
  const now = new Date().toISOString();

  // Seed sample users including private fields that must never be leaked on /api/v1/users.
  sqlite
    .prepare(
      `INSERT INTO users (
        uid, email, email_verified, username, username_lower, display_name, bio, role, reputation,
        privacy_json, notification_prefs_json, social_links_json, created_at, updated_at
      ) VALUES (?, ?, 1, ?, ?, ?, ?, 'admin', 250, '{}', '{}', '{}', ?, ?)`,
    )
    .run('u_admin', 'owner-secret@example.com', 'aqua_owner', 'aqua_owner', 'Aqua Owner', 'Site maintainer', now, now);

  sqlite
    .prepare(
      `INSERT INTO users (
        uid, email, email_verified, username, username_lower, display_name, bio, role, reputation,
        privacy_json, notification_prefs_json, social_links_json, created_at, updated_at
      ) VALUES (?, ?, 1, ?, ?, ?, ?, 'user', 42, '{}', '{}', '{}', ?, ?)`,
    )
    .run('u_member', 'member-private@example.com', 'coral_dev', 'coral_dev', 'Coral Dev', 'Builder', now, now);

  const ro = createApiKey({
    name: 'Test Read-Only Key',
    scope: 'read-only',
    createdByUid: 'u_admin',
    authorUid: 'u_admin',
    rateLimitPerMinute: 120,
  });
  readOnlyKey = ro.rawKey;
  readOnlyKeyId = ro.apiKey.id;

  const rw = createApiKey({
    name: 'Test Read-Write Key',
    scope: 'read-write',
    createdByUid: 'u_admin',
    authorUid: 'u_admin',
    rateLimitPerMinute: 120,
  });
  readWriteKey = rw.rawKey;
  readWriteKeyId = rw.apiKey.id;

  const app = express();
  app.use(express.json({ limit: '1mb' }));
  app.use('/api', docsRoutes);
  app.use('/api', apiV1Routes);

  await new Promise<void>((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      if (addr && typeof addr === 'object') {
        baseUrl = `http://127.0.0.1:${addr.port}`;
      }
      resolve();
    });
  });
});

after(async () => {
  if (server) {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
  sqlite.close();
});

describe('Aqua Community /api/v1 REST API', () => {
  it('rejects missing or malformed API keys with 401', async () => {
    const missing = await apiReq('/api/v1/articles');
    assert.equal(missing.status, 401);

    const invalid = await apiReq('/api/v1/articles', { token: 'aq_live_invalid_token_value' });
    assert.equal(invalid.status, 401);

    // Ensure raw keys are not stored in plaintext in api_keys table.
    const storedRows = sqlite.prepare('SELECT key_hash, key_prefix FROM api_keys').all() as Array<{
      key_hash: string;
      key_prefix: string;
    }>;
    assert.equal(storedRows.length, 2);
    for (const row of storedRows) {
      assert.notEqual(row.key_hash, readOnlyKey);
      assert.notEqual(row.key_hash, readWriteKey);
      assert.equal(row.key_hash.length, 64);
    }
  });

  it('enforces read-only scope (403 on write operations)', async () => {
    const readOk = await apiReq('/api/v1/articles', { token: readOnlyKey });
    assert.equal(readOk.status, 200);

    const postForbidden = await apiReq('/api/v1/articles', {
      method: 'POST',
      token: readOnlyKey,
      body: { title: 'Should Fail', body: 'Blocked' },
    });
    assert.equal(postForbidden.status, 403);

    const commentForbidden = await apiReq('/api/v1/comments', {
      method: 'POST',
      token: readOnlyKey,
      body: { articleId: 'nonexistent', body: 'Blocked' },
    });
    assert.equal(commentForbidden.status, 403);

    const patchForbidden = await apiReq('/api/v1/articles/nonexistent', {
      method: 'PATCH',
      token: readOnlyKey,
      body: { title: 'Blocked' },
    });
    assert.equal(patchForbidden.status, 403);

    const deleteForbidden = await apiReq('/api/v1/articles/nonexistent', {
      method: 'DELETE',
      token: readOnlyKey,
    });
    assert.equal(deleteForbidden.status, 403);
  });

  it('validates input payloads and sanitizes XSS vectors on article creation', async () => {
    const bad = await apiReq('/api/v1/articles', {
      method: 'POST',
      token: readWriteKey,
      body: { title: 'Hi', body: '' },
    });
    assert.equal(bad.status, 400);

    const created = await apiReq('/api/v1/articles', {
      method: 'POST',
      token: readWriteKey,
      body: {
        title: '<b>Building Aqua Reef APIs</b><script>alert(1)</script>',
        body: 'Safe markdown paragraph.\n<script>fetch("https://evil.test")</script>\n[Bad](javascript:alert(1)) <img src="https://example.com/ok.png" onerror="alert(2)">',
        tags: ['TypeScript', 'aqua-api', '<script>x</script>'],
      },
    });

    assert.equal(created.status, 201);
    const article = (created.data as any).article;
    assert.ok(article.id);
    assert.ok(article.slug);
    assert.equal(article.author.uid, 'u_admin');
    assert.equal(article.title.includes('<script>'), false);
    assert.equal(article.body.includes('<script>'), false);
    assert.equal(article.body.includes('javascript:'), false);
    assert.equal(article.body.includes('onerror='), false);
    assert.deepEqual(article.tags, ['typescript', 'aqua-api', 'x']);

    createdArticleId = article.id;
    createdArticleSlug = article.slug;

    // Audit log recorded
    const logs = listApiAuditLogs(10);
    assert.ok(logs.some((l) => l.action === 'article.create' && l.targetId === createdArticleId));
  });

  it('lists articles with search, author, tag, and date filters', async () => {
    // Create a second article by the same key to test filtering and pagination
    const second = await apiReq('/api/v1/articles', {
      method: 'POST',
      token: readWriteKey,
      body: {
        title: 'Coral Reef Telemetry Notes',
        body: 'Water quality sensors and pH calibration logs.',
        tags: ['telemetry', 'reef'],
      },
    });
    assert.equal(second.status, 201);

    const searchRes = await apiReq('/api/v1/articles?q=Telemetry&tag=reef&author=aqua_owner', {
      token: readOnlyKey,
    });
    assert.equal(searchRes.status, 200);
    const body = searchRes.data as any;
    assert.equal(body.articles.length, 1);
    assert.equal(body.articles[0].title, 'Coral Reef Telemetry Notes');

    const paginated = await apiReq('/api/v1/articles?page=1&limit=1', { token: readOnlyKey });
    assert.equal(paginated.status, 200);
    assert.equal((paginated.data as any).articles.length, 1);
    assert.equal((paginated.data as any).pagination.totalPages, 2);

    const futureDate = new Date(Date.now() + 86_400_000).toISOString();
    const emptyDateRes = await apiReq(
      `/api/v1/articles?dateFrom=${encodeURIComponent(futureDate)}`,
      { token: readOnlyKey },
    );
    assert.equal(emptyDateRes.status, 200);
    assert.equal((emptyDateRes.data as any).articles.length, 0);
  });

  it('updates articles via PATCH and PUT and handles comment lifecycle + moderation', async () => {
    const patched = await apiReq(`/api/v1/articles/${createdArticleId}`, {
      method: 'PATCH',
      token: readWriteKey,
      body: { title: 'Updated Aqua Reef Guide', tags: ['guide', 'aqua-api'] },
    });
    assert.equal(patched.status, 200);
    assert.equal((patched.data as any).article.title, 'Updated Aqua Reef Guide');

    const putRes = await apiReq(`/api/v1/articles/${createdArticleId}`, {
      method: 'PUT',
      token: readWriteKey,
      body: {
        title: 'Replaced Aqua Reef Guide',
        body: 'Full clean replacement body text.',
        tags: ['guide'],
      },
    });
    assert.equal(putRes.status, 200);
    assert.equal((putRes.data as any).article.title, 'Replaced Aqua Reef Guide');

    // Create two comments (one approved, one hidden)
    const c1 = await apiReq('/api/v1/comments', {
      method: 'POST',
      token: readWriteKey,
      body: { articleId: createdArticleId, body: 'Helpful guide!<script>alert(9)</script>' },
    });
    assert.equal(c1.status, 201);
    approvedCommentId = (c1.data as any).comment.id;
    assert.equal((c1.data as any).comment.body.includes('<script>'), false);

    const c2 = await apiReq('/api/v1/comments', {
      method: 'POST',
      token: readWriteKey,
      body: { articleId: createdArticleId, body: 'Pending review comment', status: 'hidden' },
    });
    assert.equal(c2.status, 201);
    hiddenCommentId = (c2.data as any).comment.id;

    // Fetch article by slug: only approved/visible comments appear
    const detailBySlug = await apiReq(`/api/v1/articles/${createdArticleSlug}`, {
      token: readOnlyKey,
    });
    assert.equal(detailBySlug.status, 200);
    assert.equal((detailBySlug.data as any).comments.length, 1);
    assert.equal((detailBySlug.data as any).comments[0].id, approvedCommentId);

    // List comments with status filter
    const hiddenList = await apiReq(`/api/v1/comments?articleId=${createdArticleId}&status=hidden`, {
      token: readOnlyKey,
    });
    assert.equal(hiddenList.status, 200);
    assert.equal((hiddenList.data as any).comments.length, 1);
    assert.equal((hiddenList.data as any).comments[0].id, hiddenCommentId);

    // Moderate hidden comment -> approve, then hide original comment, then soft-delete
    const approveRes = await apiReq(`/api/v1/comments/${hiddenCommentId}`, {
      method: 'PATCH',
      token: readWriteKey,
      body: { action: 'approve', reason: 'Verified constructive feedback' },
    });
    assert.equal(approveRes.status, 200);
    assert.equal((approveRes.data as any).comment.status, 'approved');

    const delCommentRes = await apiReq(`/api/v1/comments/${approvedCommentId}`, {
      method: 'DELETE',
      token: readWriteKey,
    });
    assert.equal(delCommentRes.status, 200);
    assert.equal((delCommentRes.data as any).isDeleted, true);

    const detailAfterMod = await apiReq(`/api/v1/articles/${createdArticleId}`, {
      token: readOnlyKey,
    });
    assert.equal(detailAfterMod.status, 200);
    assert.equal((detailAfterMod.data as any).comments.length, 1);
    assert.equal((detailAfterMod.data as any).comments[0].id, hiddenCommentId);
  });

  it('supports unpublishing and soft-deleting articles without permanent loss', async () => {
    const unpub = await apiReq(`/api/v1/articles/${createdArticleId}?mode=unpublish`, {
      method: 'DELETE',
      token: readWriteKey,
    });
    assert.equal(unpub.status, 200);
    assert.equal((unpub.data as any).status, 'draft');
    assert.equal((unpub.data as any).isDeleted, false);

    // Excluded from default published list, visible with ?status=draft
    const defaultList = await apiReq('/api/v1/articles', { token: readOnlyKey });
    assert.equal((defaultList.data as any).articles.some((a: any) => a.id === createdArticleId), false);

    const draftList = await apiReq('/api/v1/articles?status=draft', { token: readOnlyKey });
    assert.equal((draftList.data as any).articles.some((a: any) => a.id === createdArticleId), true);

    // Soft-delete
    const softDel = await apiReq(`/api/v1/articles/${createdArticleId}`, {
      method: 'DELETE',
      token: readWriteKey,
    });
    assert.equal(softDel.status, 200);
    assert.equal((softDel.data as any).isDeleted, true);

    // Excluded from GET single and default GET list, but still in SQLite
    const singleAfterDel = await apiReq(`/api/v1/articles/${createdArticleId}`, {
      token: readOnlyKey,
    });
    assert.equal(singleAfterDel.status, 404);

    const dbRow = sqlite.prepare('SELECT is_deleted, status FROM posts WHERE id = ?').get(createdArticleId) as {
      is_deleted: number;
      status: string;
    };
    assert.equal(dbRow.is_deleted, 1);
    assert.equal(dbRow.status, 'deleted');
  });

  it('lists users with public profile fields only and never exposes emails/secrets', async () => {
    const usersRes = await apiReq('/api/v1/users', { token: readOnlyKey });
    assert.equal(usersRes.status, 200);
    const payloadStr = JSON.stringify(usersRes.data);
    assert.equal(payloadStr.includes('owner-secret@example.com'), false);
    assert.equal(payloadStr.includes('member-private@example.com'), false);
    assert.equal(payloadStr.includes('email_verified'), false);
    assert.equal(payloadStr.includes('key_hash'), false);

    const users = (usersRes.data as any).users as Array<Record<string, unknown>>;
    assert.ok(users.length >= 2);
    for (const u of users) {
      assert.equal('email' in u, false);
      assert.ok('uid' in u);
      assert.ok('displayName' in u);
    }
  });

  it('enforces explicit CORS rules, OpenAPI spec, rate limits, key rotation, and revocation', async () => {
    // Disallowed Origin preflight -> 403
    const badCors = await apiReq('/api/v1/articles', {
      method: 'OPTIONS',
      headers: { Origin: 'https://malicious.invalid' },
    });
    assert.equal(badCors.status, 403);
    assert.equal(badCors.headers.get('access-control-allow-origin'), null);

    // Allowed Origin preflight -> 204 with exact origin (never *)
    const okCors = await apiReq('/api/v1/articles', {
      method: 'OPTIONS',
      headers: { Origin: 'https://assistant.example.com' },
    });
    assert.equal(okCors.status, 204);
    assert.equal(okCors.headers.get('access-control-allow-origin'), 'https://assistant.example.com');

    // OpenAPI spec
    const specRes = await apiReq('/api/openapi.json');
    assert.equal(specRes.status, 200);
    const spec = specRes.data as any;
    assert.equal(spec.openapi, '3.0.3');
    assert.ok(spec.paths['/api/v1/articles']);
    assert.ok(spec.paths['/api/v1/comments']);
    assert.ok(spec.paths['/api/v1/users']);
    assert.ok(spec.components.securitySchemes.BearerApiKey);

    // Rate limiting check using a dedicated low-limit key
    clearApiV1RateLimits();
    const tight = createApiKey({
      name: 'Tight Limit Key',
      scope: 'read-only',
      createdByUid: 'u_admin',
      authorUid: 'u_admin',
      rateLimitPerMinute: 2,
    });
    const r1 = await apiReq('/api/v1/users', { token: tight.rawKey });
    const r2 = await apiReq('/api/v1/users', { token: tight.rawKey });
    const r3 = await apiReq('/api/v1/users', { token: tight.rawKey });
    assert.equal(r1.status, 200);
    assert.equal(r2.status, 200);
    assert.equal(r3.status, 429);

    // Key rotation revokes old key and activates new key
    const rotated = rotateApiKey(readWriteKeyId, 'u_admin', '127.0.0.1');
    assert.ok(rotated);
    const oldAfterRotate = await apiReq('/api/v1/articles', { token: readWriteKey });
    assert.equal(oldAfterRotate.status, 401);

    const newAfterRotate = await apiReq('/api/v1/articles', { token: rotated.rawKey });
    assert.equal(newAfterRotate.status, 200);

    // Revocation immediately blocks key
    revokeApiKey(readOnlyKeyId, 'u_admin', '127.0.0.1');
    const afterRevoke = await apiReq('/api/v1/articles', { token: readOnlyKey });
    assert.equal(afterRevoke.status, 401);
  });

  it('enforces key expiration, IP allowlists, inline updates, and usage stats', async () => {
    const expired = createApiKey({
      name: 'Expired Key',
      scope: 'read-only',
      createdByUid: 'u_admin',
      authorUid: 'u_admin',
      expiresAt: new Date(Date.now() - 60_000).toISOString(),
    });
    const expiredRes = await apiReq('/api/v1/articles', { token: expired.rawKey });
    assert.equal(expiredRes.status, 401);

    const ipRestricted = createApiKey({
      name: 'IP Restricted Key',
      description: 'Office network only',
      scope: 'read-only',
      createdByUid: 'u_admin',
      authorUid: 'u_admin',
      allowedIps: ['10.99.0.0/24'],
    });
    const deniedIpRes = await apiReq('/api/v1/articles', { token: ipRestricted.rawKey });
    assert.equal(deniedIpRes.status, 403);

    // Inline update adds localhost CIDR and upgrades scope
    const updated = updateApiKey(
      ipRestricted.apiKey.id,
      {
        name: 'Updated Local Key',
        scope: 'read-write',
        rateLimitPerMinute: 250,
        allowedIps: ['127.0.0.1'],
      },
      'u_admin',
      '127.0.0.1',
    );
    assert.ok(updated);
    assert.equal(updated.name, 'Updated Local Key');
    assert.equal(updated.scope, 'read-write');
    assert.equal(updated.rateLimitPerMinute, 250);

    const allowedAfterEdit = await apiReq('/api/v1/users', { token: ipRestricted.rawKey });
    assert.equal(allowedAfterEdit.status, 200);

    const fetched = getApiKeyById(ipRestricted.apiKey.id);
    assert.ok(fetched && fetched.requestCount >= 1);

    const stats = getApiKeyOverviewStats();
    assert.ok(stats.totalKeys >= 4);
    assert.ok(stats.expiredKeys >= 1);
    assert.ok(stats.totalRequests >= 1);
  });

  it('runs the zero-dependency Claude MCP plugin stdio server against /api/v1', async () => {
    const pluginKey = createApiKey({
      name: 'Claude MCP E2E Key',
      scope: 'read-write',
      createdByUid: 'u_admin',
      authorUid: 'u_admin',
    });

    const pluginPath = path.resolve(process.cwd(), 'plugins/claude-aqua-mcp/index.mjs');
    const child = spawn(process.execPath, [pluginPath], {
      env: {
        ...process.env,
        AQUA_BASE_URL: baseUrl,
        AQUA_API_KEY: pluginKey.rawKey,
      },
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    const responses: any[] = [];
    let buffer = '';

    await new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(() => {
        child.kill();
        reject(new Error('Claude MCP plugin timed out'));
      }, 5000);

      child.stdout.on('data', (chunk) => {
        buffer += chunk.toString('utf8');
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';
        for (const line of lines) {
          if (!line.trim()) continue;
          responses.push(JSON.parse(line));
          if (responses.length >= 3) {
            clearTimeout(timeout);
            resolve();
          }
        }
      });

      child.on('error', (err) => {
        clearTimeout(timeout);
        reject(err);
      });

      child.stdin.write(
        `${JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} })}\n`,
      );
      child.stdin.write(
        `${JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} })}\n`,
      );
      child.stdin.write(
        `${JSON.stringify({
          jsonrpc: '2.0',
          id: 3,
          method: 'tools/call',
          params: {
            name: 'aqua_create_article',
            arguments: {
              title: 'Published via Claude MCP Plugin',
              body: 'End-to-end article created by Claude stdio tool call.',
              tags: ['claude', 'mcp'],
            },
          },
        })}\n`,
      );
    });

    child.kill();

    const initMsg = responses.find((r) => r.id === 1);
    const toolsMsg = responses.find((r) => r.id === 2);
    const callMsg = responses.find((r) => r.id === 3);

    assert.equal(initMsg.result.serverInfo.name, 'aqua-community-mcp');
    assert.ok(toolsMsg.result.tools.some((t: any) => t.name === 'aqua_whoami'));
    assert.ok(toolsMsg.result.tools.some((t: any) => t.name === 'aqua_create_article'));
    assert.ok(toolsMsg.result.tools.some((t: any) => t.name === 'aqua_list_users'));
    assert.equal(Boolean(callMsg.result.isError), false);

    const parsedToolPayload = JSON.parse(callMsg.result.content[0].text);
    assert.equal(parsedToolPayload.article.title, 'Published via Claude MCP Plugin');
  });

  it('supports Read/Write API for communities, announcements, projects, and single user profiles', async () => {
    const rwKey = createApiKey({
      name: 'Full Read-Write Key',
      scope: 'read-write',
      createdByUid: 'u_admin',
      authorUid: 'u_admin',
    });
    const roKey = createApiKey({
      name: 'Full Read-Only Key',
      scope: 'read-only',
      createdByUid: 'u_admin',
      authorUid: 'u_admin',
    });

    // Communities: read-only rejects POST with 403; read-write creates & patches
    const comForbidden = await apiReq('/api/v1/communities', {
      method: 'POST',
      token: roKey.rawKey,
      body: { name: 'Blocked Hub', description: 'Should fail on read-only key' },
    });
    assert.equal(comForbidden.status, 403);

    const comCreate = await apiReq('/api/v1/communities', {
      method: 'POST',
      token: rwKey.rawKey,
      body: {
        name: 'Aqua Builders',
        division: 'technology',
        category: 'Open-source projects',
        description: 'Community for Aqua open-source contributors.',
        rules: ['Be respectful'],
      },
    });
    assert.equal(comCreate.status, 201);
    const communitySlug = (comCreate.data as any).community.slug;

    const comGet = await apiReq(`/api/v1/communities/${communitySlug}`, { token: roKey.rawKey });
    assert.equal(comGet.status, 200);
    assert.equal((comGet.data as any).community.name, 'Aqua Builders');

    const comPatch = await apiReq(`/api/v1/communities/${communitySlug}`, {
      method: 'PATCH',
      token: rwKey.rawKey,
      body: { name: 'Aqua Core Builders' },
    });
    assert.equal(comPatch.status, 200);
    assert.equal((comPatch.data as any).community.name, 'Aqua Core Builders');

    // Announcements: create, list, deactivate
    const annCreate = await apiReq('/api/v1/announcements', {
      method: 'POST',
      token: rwKey.rawKey,
      body: { title: 'API v1 Launch', body: 'Read/write endpoints are now live!' },
    });
    assert.equal(annCreate.status, 201);
    const annId = (annCreate.data as any).announcement.id;

    const annDel = await apiReq(`/api/v1/announcements/${annId}`, {
      method: 'DELETE',
      token: rwKey.rawKey,
    });
    assert.equal(annDel.status, 200);
    assert.equal((annDel.data as any).isActive, false);

    // Projects: create & sanitize javascript: URLs
    const prjCreate = await apiReq('/api/v1/projects', {
      method: 'POST',
      token: rwKey.rawKey,
      body: {
        title: 'Aqua Telemetry Agent',
        tagline: 'Live water telemetry dashboard',
        description: 'Open-source telemetry collector and dashboard for Aqua Community.',
        techStack: ['TypeScript', 'SQLite'],
        githubUrl: 'https://github.com/aqua/telemetry',
        demoUrl: 'javascript:alert(1)',
      },
    });
    assert.equal(prjCreate.status, 201);
    const project = (prjCreate.data as any).project;
    assert.equal(project.githubUrl, 'https://github.com/aqua/telemetry');
    assert.equal(project.demoUrl, '');

    const prjPatch = await apiReq(`/api/v1/projects/${project.id}`, {
      method: 'PATCH',
      token: rwKey.rawKey,
      body: { status: 'Open Source' },
    });
    assert.equal(prjPatch.status, 200);
    assert.equal((prjPatch.data as any).project.status, 'Open Source');

    // User lookup & profile PATCH (public fields only; rejects non-admin editing others)
    const userGet = await apiReq('/api/v1/users/coral_dev', { token: roKey.rawKey });
    assert.equal(userGet.status, 200);
    assert.equal('email' in (userGet.data as any).user, false);

    const nonAdminKey = createApiKey({
      name: 'Member Key',
      scope: 'read-write',
      createdByUid: 'u_member',
      authorUid: 'u_member',
    });
    const forbiddenUserPatch = await apiReq('/api/v1/users/aqua_owner', {
      method: 'PATCH',
      token: nonAdminKey.rawKey,
      body: { bio: 'Hijack attempt' },
    });
    assert.equal(forbiddenUserPatch.status, 403);

    const selfUserPatch = await apiReq('/api/v1/users/coral_dev', {
      method: 'PATCH',
      token: nonAdminKey.rawKey,
      body: { bio: 'Updated builder bio', socialLinks: { github: 'https://github.com/coral' } },
    });
    assert.equal(selfUserPatch.status, 200);
    assert.equal((selfUserPatch.data as any).user.bio, 'Updated builder bio');
    assert.equal('email' in (selfUserPatch.data as any).user, false);
  });

  it('supports /api/v1/whoami, malformed key fast-rejection, and purging inactive keys', async () => {
    const activeKey = createApiKey({
      name: 'WhoAmI Inspector Key',
      scope: 'read-write',
      createdByUid: 'u_admin',
      authorUid: 'u_admin',
      rateLimitPerMinute: 90,
    });

    const whoamiRes = await apiReq('/api/v1/whoami', { token: activeKey.rawKey });
    assert.equal(whoamiRes.status, 200);
    const whoami = whoamiRes.data as any;
    assert.equal(whoami.key.name, 'WhoAmI Inspector Key');
    assert.equal(whoami.key.scope, 'read-write');
    assert.equal(whoami.key.rateLimitPerMinute, 90);
    assert.equal(whoami.author.uid, 'u_admin');
    assert.equal(whoami.author.username, 'aqua_owner');
    assert.equal('email' in whoami.author, false);

    // Malformed token fails fast with 401
    const malformed = await apiReq('/api/v1/whoami', { token: 'aq_live_short' });
    assert.equal(malformed.status, 401);

    // Unknown well-formed token hits negative cache cleanly on repeated calls
    const missingToken = 'aq_live_' + 'A'.repeat(40);
    const miss1 = await apiReq('/api/v1/whoami', { token: missingToken });
    const miss2 = await apiReq('/api/v1/whoami', { token: missingToken });
    assert.equal(miss1.status, 401);
    assert.equal(miss2.status, 401);

    // Create a revoked key and verify purgeInactiveApiKeys removes inactive keys while retaining active ones
    const doomed = createApiKey({
      name: 'Temp Revoked Key',
      scope: 'read-only',
      createdByUid: 'u_admin',
      authorUid: 'u_admin',
    });
    revokeApiKey(doomed.apiKey.id, 'u_admin', '127.0.0.1');

    const beforeKeys = listApiKeys();
    assert.ok(beforeKeys.some((k) => k.id === doomed.apiKey.id));

    const purgeRes = purgeInactiveApiKeys('u_admin', '127.0.0.1');
    assert.ok(purgeRes.deletedCount >= 1);

    const afterKeys = listApiKeys();
    assert.equal(afterKeys.some((k) => k.id === doomed.apiKey.id), false);
    assert.ok(afterKeys.some((k) => k.id === activeKey.apiKey.id));
  });
});
