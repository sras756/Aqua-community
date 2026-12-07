import 'dotenv/config';
import path from 'node:path';
import {
  createApiKey,
  getApiKeyOverviewStats,
  listApiAuditLogs,
  listApiKeys,
  purgeInactiveApiKeys,
  recordApiAuditLog,
  resolveAuthorAccount,
  revokeApiKey,
  rotateApiKey,
  updateApiKey,
  type ApiKeyScope,
} from '../services/apiKeyService.ts';

function parseFlags(args: string[]): { positional: string[]; flags: Record<string, string> } {
  const positional: string[] = [];
  const flags: Record<string, string> = {};

  for (let i = 0; i < args.length; i += 1) {
    const token = args[i];
    if (token.startsWith('--')) {
      const eqIdx = token.indexOf('=');
      if (eqIdx !== -1) {
        flags[token.slice(2, eqIdx)] = token.slice(eqIdx + 1);
      } else {
        const key = token.slice(2);
        const next = args[i + 1];
        if (next && !next.startsWith('--')) {
          flags[key] = next;
          i += 1;
        } else {
          flags[key] = 'true';
        }
      }
    } else {
      positional.push(token);
    }
  }
  return { positional, flags };
}

function parseExpiresInDays(raw?: string): string | null | undefined {
  if (raw === undefined) return undefined;
  const cleaned = raw.trim().toLowerCase();
  if (cleaned === 'never' || cleaned === 'none' || cleaned === '0' || cleaned === 'null') {
    return null;
  }
  const days = Number.parseInt(cleaned, 10);
  if (!Number.isFinite(days) || days < 1 || days > 3650) {
    console.error('Error: --expires-in must be a positive number of days (1-3650) or "never".');
    process.exit(1);
  }
  return new Date(Date.now() + days * 86_400_000).toISOString();
}

function printHelp() {
  console.log(`
Aqua Community API Key CLI

Usage:
  npm run api-keys -- create --name "Claude Assistant" --scope read-write [--desc "Notes"] [--rate-limit 120] [--expires-in 90] [--ips 1.2.3.4] [--author <uid>]
  npm run api-keys -- list
  npm run api-keys -- update <keyId> [--name "..."] [--desc "..."] [--scope read-only|read-write] [--rate-limit 240] [--expires-in 30|never] [--ips ""]
  npm run api-keys -- rotate <keyId>
  npm run api-keys -- revoke <keyId>
  npm run api-keys -- prune
  npm run api-keys -- logs [--limit 25] [--q search]
  npm run api-keys -- claude-config [--url http://localhost:3000] [--key aq_live_...]
`);
}

function main() {
  const [, , command = 'help', ...rest] = process.argv;
  const { positional, flags } = parseFlags(rest);

  if (command === 'help' || command === '--help' || command === '-h') {
    printHelp();
    return;
  }

  if (command === 'create') {
    const name = (flags.name || positional[0] || '').trim();
    if (!name || name.length < 2) {
      console.error('Error: --name is required (at least 2 characters).');
      process.exit(1);
    }
    const rawScope = (flags.scope || 'read-only').trim();
    if (rawScope !== 'read-only' && rawScope !== 'read-write') {
      console.error('Error: --scope must be "read-only" or "read-write".');
      process.exit(1);
    }
    const scope: ApiKeyScope = rawScope;
    const rawLimit = flags['rate-limit'] || flags.limit;
    const rateLimit = rawLimit ? Number.parseInt(rawLimit, 10) : undefined;
    const expiresAt = parseExpiresInDays(flags['expires-in']);
    const actorUid = resolveAuthorAccount(flags.author);

    const created = createApiKey({
      name,
      description: flags.desc || flags.description || '',
      scope,
      createdByUid: actorUid,
      authorUid: actorUid,
      rateLimitPerMinute: rateLimit,
      allowedIps: flags.ips,
      expiresAt: expiresAt ?? null,
    });

    recordApiAuditLog({
      apiKeyId: created.apiKey.id,
      apiKeyName: created.apiKey.name,
      actorUid,
      method: 'CLI',
      path: 'cli:create',
      action: 'api_key.create',
      targetType: 'api_key',
      targetId: created.apiKey.id,
      changes: {
        scope,
        authorUid: actorUid,
        rateLimitPerMinute: created.apiKey.rateLimitPerMinute,
        expiresAt: created.apiKey.expiresAt,
        allowedIps: created.apiKey.allowedIps,
      },
      ipAddress: 'cli',
    });

    console.log('\nAPI key created. Copy the raw key now — it will NOT be shown again:\n');
    console.log(`  ID:         ${created.apiKey.id}`);
    console.log(`  Name:       ${created.apiKey.name}`);
    console.log(`  Scope:      ${created.apiKey.scope}`);
    console.log(`  Author UID: ${created.apiKey.authorUid}`);
    console.log(`  Rate Limit: ${created.apiKey.rateLimitPerMinute}/min`);
    console.log(`  Expires At: ${created.apiKey.expiresAt || 'never'}`);
    console.log(
      `  IP Filter:  ${created.apiKey.allowedIps.length > 0 ? created.apiKey.allowedIps.join(', ') : 'any IP'}`,
    );
    console.log(`  Raw Key:    ${created.rawKey}\n`);
    return;
  }

  if (command === 'list') {
    const keys = listApiKeys();
    const stats = getApiKeyOverviewStats();
    console.log(
      `\nKeys: ${stats.totalKeys} total (${stats.activeKeys} active, ${stats.expiredKeys} expired, ${stats.revokedKeys} revoked) · Total API Requests: ${stats.totalRequests}\n`,
    );
    if (keys.length === 0) {
      console.log('No API keys found.');
      return;
    }
    console.table(
      keys.map((k) => ({
        id: k.id,
        name: k.name,
        prefix: `${k.keyPrefix}...`,
        scope: k.scope,
        requests: k.requestCount,
        rateLimit: `${k.rateLimitPerMinute}/min`,
        ips: k.allowedIps.length ? k.allowedIps.join(',') : 'any',
        expiresAt: k.expiresAt ? k.expiresAt.slice(0, 10) : 'never',
        status: k.revokedAt
          ? 'revoked'
          : k.expiresAt && Date.parse(k.expiresAt) <= Date.now()
            ? 'expired'
            : 'active',
        lastUsedAt: k.lastUsedAt || 'never',
      })),
    );
    return;
  }

  if (command === 'update') {
    const keyId = (positional[0] || flags.id || '').trim();
    if (!keyId) {
      console.error('Error: provide the key ID to update.');
      process.exit(1);
    }
    let scope: ApiKeyScope | undefined;
    if (flags.scope !== undefined) {
      if (flags.scope !== 'read-only' && flags.scope !== 'read-write') {
        console.error('Error: --scope must be "read-only" or "read-write".');
        process.exit(1);
      }
      scope = flags.scope;
    }
    const rawLimit = flags['rate-limit'] || flags.limit;
    const rateLimitPerMinute = rawLimit ? Number.parseInt(rawLimit, 10) : undefined;
    const expiresAt = parseExpiresInDays(flags['expires-in']);
    const actorUid = resolveAuthorAccount();

    const updated = updateApiKey(
      keyId,
      {
        name: flags.name,
        description: flags.desc ?? flags.description,
        scope,
        rateLimitPerMinute,
        allowedIps: flags.ips,
        expiresAt,
      },
      actorUid,
      'cli',
    );
    if (!updated) {
      console.error(`Error: API key "${keyId}" not found.`);
      process.exit(1);
    }
    console.log(`Updated API key "${updated.id}" (${updated.name}):`);
    console.log(`  Scope: ${updated.scope} · Limit: ${updated.rateLimitPerMinute}/min · Expires: ${updated.expiresAt || 'never'}`);
    return;
  }

  if (command === 'rotate') {
    const keyId = (positional[0] || flags.id || '').trim();
    if (!keyId) {
      console.error('Error: provide the key ID to rotate.');
      process.exit(1);
    }
    const actorUid = resolveAuthorAccount();
    const rotated = rotateApiKey(keyId, actorUid, 'cli');
    if (!rotated) {
      console.error(`Error: API key "${keyId}" not found.`);
      process.exit(1);
    }
    console.log('\nAPI key rotated. Copy the new raw key now — it will NOT be shown again:\n');
    console.log(`  New ID:     ${rotated.apiKey.id}`);
    console.log(`  Old ID:     ${rotated.apiKey.rotatedFromId}`);
    console.log(`  Scope:      ${rotated.apiKey.scope}`);
    console.log(`  Raw Key:    ${rotated.rawKey}\n`);
    return;
  }

  if (command === 'revoke') {
    const keyId = (positional[0] || flags.id || '').trim();
    if (!keyId) {
      console.error('Error: provide the key ID to revoke.');
      process.exit(1);
    }
    const actorUid = resolveAuthorAccount();
    const revoked = revokeApiKey(keyId, actorUid, 'cli');
    if (!revoked) {
      console.error(`Error: API key "${keyId}" not found.`);
      process.exit(1);
    }
    console.log(`API key "${revoked.id}" (${revoked.name}) revoked at ${revoked.revokedAt}.`);
    return;
  }

  if (command === 'prune') {
    const actorUid = resolveAuthorAccount();
    const { deletedCount } = purgeInactiveApiKeys(actorUid, 'cli');
    console.log(`Removed ${deletedCount} revoked/expired API key(s).`);
    return;
  }

  if (command === 'logs') {
    const limit = flags.limit ? Number.parseInt(flags.limit, 10) : 25;
    const logs = listApiAuditLogs(limit, flags.q || '');
    if (logs.length === 0) {
      console.log('No API audit logs recorded yet.');
      return;
    }
    console.table(
      logs.map((l) => ({
        time: l.createdAt,
        key: l.apiKeyName,
        action: l.action,
        target: `${l.targetType}:${l.targetId}`,
        method: l.method,
        path: l.path,
      })),
    );
    return;
  }

  if (command === 'claude-config') {
    const pluginScript = path.resolve(process.cwd(), 'plugins/claude-aqua-mcp/index.mjs');
    const url = (flags.url || process.env.APP_URL || 'http://localhost:3000').replace(/\/+$/, '');
    const key = flags.key || 'aq_live_replace_with_your_api_key';
    console.log(
      JSON.stringify(
        {
          mcpServers: {
            'aqua-community': {
              command: 'node',
              args: [pluginScript],
              env: {
                AQUA_BASE_URL: url === 'MY_APP_URL' ? 'http://localhost:3000' : url,
                AQUA_API_KEY: key,
              },
            },
          },
        },
        null,
        2,
      ),
    );
    return;
  }

  console.error(`Unknown command: ${command}`);
  printHelp();
  process.exit(1);
}

main();
