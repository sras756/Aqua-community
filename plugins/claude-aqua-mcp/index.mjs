#!/usr/bin/env node
/**
 * Aqua Community Claude MCP Plugin (Zero-dependency Node.js stdio server)
 *
 * Works directly with Claude Desktop (claude_desktop_config.json) and Claude Code (.mcp.json).
 * Requires Node.js 18+ and an Aqua Community REST API key (aq_live_...).
 *
 * Environment variables:
 *   AQUA_BASE_URL   Base URL of your Aqua Community server (default: http://localhost:3000)
 *   AQUA_API_KEY    Bearer API key created in Aqua Settings or via `npm run api-keys`
 */

import readline from 'node:readline';

const PROTOCOL_VERSION = '2024-11-05';
const BASE_URL = (process.env.AQUA_BASE_URL || 'http://localhost:3000').trim().replace(/\/+$/, '');
const API_KEY = (process.env.AQUA_API_KEY || '').trim();

const TOOLS = [
  {
    name: 'aqua_whoami',
    description:
      'Inspect the active Aqua Community API key metadata (scope, rate limit, request count, expiry) and linked author profile.',
    inputSchema: {
      type: 'object',
      properties: {},
    },
  },
  {
    name: 'aqua_list_articles',
    description:
      'List Aqua Community articles with optional pagination, full-text search, and filters by author, tag, status, or date range.',
    inputSchema: {
      type: 'object',
      properties: {
        page: { type: 'integer', minimum: 1, description: 'Page number (default 1)' },
        limit: { type: 'integer', minimum: 1, maximum: 100, description: 'Items per page (default 20)' },
        q: { type: 'string', description: 'Search query across title, body, slug, and tags' },
        author: { type: 'string', description: 'Filter by author UID or username' },
        tag: { type: 'string', description: 'Filter by tag or flair' },
        status: {
          type: 'string',
          enum: ['published', 'draft', 'deleted'],
          description: 'Filter by status (defaults to published)',
        },
        dateFrom: { type: 'string', description: 'ISO 8601 start date filter' },
        dateTo: { type: 'string', description: 'ISO 8601 end date filter' },
      },
    },
  },
  {
    name: 'aqua_get_article',
    description:
      'Fetch a single Aqua Community article by ID or slug, including full body, author details, tags, and approved comments.',
    inputSchema: {
      type: 'object',
      required: ['idOrSlug'],
      properties: {
        idOrSlug: { type: 'string', description: 'Article ID or URL slug' },
      },
    },
  },
  {
    name: 'aqua_create_article',
    description:
      'Publish a new article or draft on Aqua Community (requires a read-write API key).',
    inputSchema: {
      type: 'object',
      required: ['title', 'body'],
      properties: {
        title: { type: 'string', minLength: 3, maxLength: 200 },
        body: { type: 'string', minLength: 1, maxLength: 50000, description: 'Markdown/plain article content' },
        slug: { type: 'string', description: 'Optional custom URL slug (letters, numbers, hyphens)' },
        tags: { type: 'array', items: { type: 'string' }, description: 'Up to 12 tags' },
        flair: { type: 'string', description: 'Optional short flair label' },
        communitySlug: { type: 'string', description: 'Target community slug (optional)' },
        status: { type: 'string', enum: ['published', 'draft'], default: 'published' },
      },
    },
  },
  {
    name: 'aqua_update_article',
    description: 'Update an existing article by ID (requires a read-write API key).',
    inputSchema: {
      type: 'object',
      required: ['id'],
      properties: {
        id: { type: 'string', description: 'Article ID' },
        title: { type: 'string' },
        body: { type: 'string' },
        slug: { type: 'string' },
        tags: { type: 'array', items: { type: 'string' } },
        flair: { type: 'string' },
        status: { type: 'string', enum: ['published', 'draft'] },
      },
    },
  },
  {
    name: 'aqua_delete_article',
    description:
      'Unpublish (move to draft) or soft-delete an article so no content is lost permanently (requires a read-write API key).',
    inputSchema: {
      type: 'object',
      required: ['id'],
      properties: {
        id: { type: 'string', description: 'Article ID' },
        mode: {
          type: 'string',
          enum: ['soft_delete', 'unpublish'],
          default: 'soft_delete',
          description: 'Use "unpublish" to revert to draft or "soft_delete" to hide from feeds',
        },
      },
    },
  },
  {
    name: 'aqua_list_comments',
    description: 'List Aqua Community comments with optional article, author, status, and search filters.',
    inputSchema: {
      type: 'object',
      properties: {
        articleId: { type: 'string', description: 'Filter comments by article ID' },
        author: { type: 'string', description: 'Filter by author UID or username' },
        status: { type: 'string', enum: ['approved', 'hidden', 'deleted'] },
        q: { type: 'string', description: 'Text search within comment bodies' },
        page: { type: 'integer', minimum: 1 },
        limit: { type: 'integer', minimum: 1, maximum: 100 },
      },
    },
  },
  {
    name: 'aqua_create_comment',
    description: 'Create a comment or reply on an Aqua Community article (requires a read-write API key).',
    inputSchema: {
      type: 'object',
      required: ['articleId', 'body'],
      properties: {
        articleId: { type: 'string', description: 'Target article ID or slug' },
        body: { type: 'string', minLength: 1, maxLength: 10000 },
        parentId: { type: 'string', description: 'Optional parent comment ID for threaded replies' },
        status: { type: 'string', enum: ['approved', 'hidden'], default: 'approved' },
      },
    },
  },
  {
    name: 'aqua_moderate_comment',
    description:
      'Approve, hide, soft-delete, or edit a comment (requires a read-write API key).',
    inputSchema: {
      type: 'object',
      required: ['id'],
      properties: {
        id: { type: 'string', description: 'Comment ID' },
        action: { type: 'string', enum: ['approve', 'hide', 'soft_delete'] },
        body: { type: 'string', description: 'Optional edited comment text' },
        reason: { type: 'string', description: 'Optional moderation note stored in the audit log' },
      },
    },
  },
  {
    name: 'aqua_list_users',
    description: 'List public Aqua Community user profiles (never exposes emails or private fields).',
    inputSchema: {
      type: 'object',
      properties: {
        q: { type: 'string', description: 'Search username, displayName, or bio' },
        role: { type: 'string', enum: ['user', 'admin'] },
        page: { type: 'integer', minimum: 1 },
        limit: { type: 'integer', minimum: 1, maximum: 100 },
      },
    },
  },
  {
    name: 'aqua_get_user',
    description: 'Fetch a single public Aqua Community user profile by UID or username.',
    inputSchema: {
      type: 'object',
      required: ['uidOrUsername'],
      properties: {
        uidOrUsername: { type: 'string' },
      },
    },
  },
  {
    name: 'aqua_list_communities',
    description: 'List public Aqua Community hubs with optional search, division, and category filters.',
    inputSchema: {
      type: 'object',
      properties: {
        q: { type: 'string' },
        division: { type: 'string', enum: ['entertainment', 'technology'] },
        category: { type: 'string' },
        page: { type: 'integer', minimum: 1 },
        limit: { type: 'integer', minimum: 1, maximum: 100 },
      },
    },
  },
  {
    name: 'aqua_create_community',
    description: 'Create a new public community hub (requires a read-write API key).',
    inputSchema: {
      type: 'object',
      required: ['name', 'description'],
      properties: {
        name: { type: 'string', minLength: 3, maxLength: 60 },
        slug: { type: 'string' },
        division: { type: 'string', enum: ['entertainment', 'technology'], default: 'technology' },
        category: { type: 'string' },
        description: { type: 'string', minLength: 5, maxLength: 500 },
        rules: { type: 'array', items: { type: 'string' } },
        joinPolicy: { type: 'string', enum: ['open', 'approval'], default: 'open' },
      },
    },
  },
  {
    name: 'aqua_list_announcements',
    description: 'List site-wide Aqua Community announcements.',
    inputSchema: {
      type: 'object',
      properties: {
        includeInactive: { type: 'boolean', default: false },
        limit: { type: 'integer', minimum: 1, maximum: 50 },
      },
    },
  },
  {
    name: 'aqua_create_announcement',
    description: 'Publish a new site-wide announcement (requires a read-write API key).',
    inputSchema: {
      type: 'object',
      required: ['title', 'body'],
      properties: {
        title: { type: 'string', minLength: 3, maxLength: 140 },
        body: { type: 'string', minLength: 3, maxLength: 4000 },
        isActive: { type: 'boolean', default: true },
      },
    },
  },
  {
    name: 'aqua_list_projects',
    description: 'List developer/creator showcase projects.',
    inputSchema: {
      type: 'object',
      properties: {
        q: { type: 'string' },
        category: { type: 'string' },
        status: { type: 'string' },
        page: { type: 'integer', minimum: 1 },
        limit: { type: 'integer', minimum: 1, maximum: 100 },
      },
    },
  },
  {
    name: 'aqua_create_project',
    description: 'Publish a new showcase project (requires a read-write API key).',
    inputSchema: {
      type: 'object',
      required: ['title', 'tagline', 'description'],
      properties: {
        title: { type: 'string', minLength: 2, maxLength: 100 },
        tagline: { type: 'string', minLength: 4, maxLength: 180 },
        description: { type: 'string', minLength: 10, maxLength: 10000 },
        techStack: { type: 'array', items: { type: 'string' } },
        category: { type: 'string' },
        status: { type: 'string', enum: ['Concept', 'In Progress', 'Released', 'Open Source'] },
        githubUrl: { type: 'string' },
        demoUrl: { type: 'string' },
      },
    },
  },
];

function buildQuery(params) {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params || {})) {
    if (v !== undefined && v !== null && v !== '') {
      qs.set(k, String(v));
    }
  }
  const encoded = qs.toString();
  return encoded ? `?${encoded}` : '';
}

async function callAquaApi(path, options = {}) {
  if (!API_KEY) {
    throw new Error('AQUA_API_KEY environment variable is not set.');
  }

  const headers = {
    Authorization: `Bearer ${API_KEY}`,
    Accept: 'application/json',
  };
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  const response = await fetch(`${BASE_URL}${path}`, {
    method: options.method || 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  const text = await response.text();
  let parsed = text;
  try {
    parsed = JSON.parse(text);
  } catch {
    // preserve text response
  }

  if (!response.ok) {
    const errMsg =
      typeof parsed === 'object' && parsed && parsed.error
        ? parsed.error
        : `HTTP ${response.status}: ${text}`;
    throw new Error(errMsg);
  }

  return parsed;
}

async function executeTool(name, args = {}) {
  switch (name) {
    case 'aqua_whoami':
      return callAquaApi('/api/v1/whoami');

    case 'aqua_list_articles':
      return callAquaApi(`/api/v1/articles${buildQuery(args)}`);

    case 'aqua_get_article':
      return callAquaApi(`/api/v1/articles/${encodeURIComponent(String(args.idOrSlug || ''))}`);

    case 'aqua_create_article':
      return callAquaApi('/api/v1/articles', { method: 'POST', body: args });

    case 'aqua_update_article': {
      const { id, ...patch } = args;
      return callAquaApi(`/api/v1/articles/${encodeURIComponent(String(id || ''))}`, {
        method: 'PATCH',
        body: patch,
      });
    }

    case 'aqua_delete_article': {
      const mode = args.mode === 'unpublish' ? '?mode=unpublish' : '';
      return callAquaApi(`/api/v1/articles/${encodeURIComponent(String(args.id || ''))}${mode}`, {
        method: 'DELETE',
      });
    }

    case 'aqua_list_comments':
      return callAquaApi(`/api/v1/comments${buildQuery(args)}`);

    case 'aqua_create_comment':
      return callAquaApi('/api/v1/comments', { method: 'POST', body: args });

    case 'aqua_moderate_comment': {
      const { id, ...body } = args;
      return callAquaApi(`/api/v1/comments/${encodeURIComponent(String(id || ''))}`, {
        method: 'PATCH',
        body,
      });
    }

    case 'aqua_list_users':
      return callAquaApi(`/api/v1/users${buildQuery(args)}`);

    case 'aqua_get_user':
      return callAquaApi(`/api/v1/users/${encodeURIComponent(String(args.uidOrUsername || ''))}`);

    case 'aqua_list_communities':
      return callAquaApi(`/api/v1/communities${buildQuery(args)}`);

    case 'aqua_create_community':
      return callAquaApi('/api/v1/communities', { method: 'POST', body: args });

    case 'aqua_list_announcements':
      return callAquaApi(`/api/v1/announcements${buildQuery(args)}`);

    case 'aqua_create_announcement':
      return callAquaApi('/api/v1/announcements', { method: 'POST', body: args });

    case 'aqua_list_projects':
      return callAquaApi(`/api/v1/projects${buildQuery(args)}`);

    case 'aqua_create_project':
      return callAquaApi('/api/v1/projects', { method: 'POST', body: args });

    default:
      throw new Error(`Unknown tool: ${name}`);
  }
}

function sendJsonRpc(payload) {
  process.stdout.write(`${JSON.stringify(payload)}\n`);
}

async function handleRequest(msg) {
  const { id, method, params } = msg;

  // Notifications have no id
  if (id === undefined || id === null) {
    return;
  }

  try {
    if (method === 'initialize') {
      sendJsonRpc({
        jsonrpc: '2.0',
        id,
        result: {
          protocolVersion: PROTOCOL_VERSION,
          capabilities: { tools: {} },
          serverInfo: {
            name: 'aqua-community-mcp',
            version: '1.0.0',
          },
        },
      });
      return;
    }

    if (method === 'ping') {
      sendJsonRpc({ jsonrpc: '2.0', id, result: {} });
      return;
    }

    if (method === 'tools/list') {
      sendJsonRpc({
        jsonrpc: '2.0',
        id,
        result: { tools: TOOLS },
      });
      return;
    }

    if (method === 'tools/call') {
      const toolName = params?.name;
      const toolArgs = params?.arguments || {};
      try {
        const result = await executeTool(toolName, toolArgs);
        sendJsonRpc({
          jsonrpc: '2.0',
          id,
          result: {
            content: [{ type: 'text', text: JSON.stringify(result, null, 2) }],
          },
        });
      } catch (toolErr) {
        sendJsonRpc({
          jsonrpc: '2.0',
          id,
          result: {
            isError: true,
            content: [{ type: 'text', text: String(toolErr?.message || toolErr) }],
          },
        });
      }
      return;
    }

    sendJsonRpc({
      jsonrpc: '2.0',
      id,
      error: { code: -32601, message: `Method not found: ${method}` },
    });
  } catch (err) {
    sendJsonRpc({
      jsonrpc: '2.0',
      id,
      error: { code: -32603, message: String(err?.message || err) },
    });
  }
}

const rl = readline.createInterface({
  input: process.stdin,
  crlfDelay: Infinity,
});

rl.on('line', (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;
  try {
    const msg = JSON.parse(trimmed);
    void handleRequest(msg);
  } catch (err) {
    sendJsonRpc({
      jsonrpc: '2.0',
      id: null,
      error: { code: -32700, message: `Parse error: ${String(err?.message || err)}` },
    });
  }
});
