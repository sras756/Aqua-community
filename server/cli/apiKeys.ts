import 'dotenv/config';
import {
  createApiKey,
  listApiAuditLogs,
  listApiKeys,
  recordApiAuditLog,
  resolveAuthorAccount,
  revokeApiKey,
  rotateApiKey,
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

function printHelp() {
  console.log(`
Aqua Community API Key CLI

Usage:
  npm run api-keys -- create --name "AI Assistant" --scope read-write [--author <uid>] [--rate-limit 120]
  npm run api-keys -- list
  npm run api-keys -- rotate <keyId>
  npm run api-keys -- revoke <keyId>
  npm run api-keys -- logs [--limit 25]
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
    const actorUid = resolveAuthorAccount(flags.author);

    const created = createApiKey({
      name,
      scope,
      createdByUid: actorUid,
      authorUid: actorUid,
      rateLimitPerMinute: rateLimit,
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
      changes: { scope, authorUid: actorUid },
      ipAddress: 'cli',
    });

    console.log('\nAPI key created. Copy the raw key now — it will NOT be shown again:\n');
    console.log(`  ID:         ${created.apiKey.id}`);
    console.log(`  Name:       ${created.apiKey.name}`);
    console.log(`  Scope:      ${created.apiKey.scope}`);
    console.log(`  Author UID: ${created.apiKey.authorUid}`);
    console.log(`  Raw Key:    ${created.rawKey}\n`);
    return;
  }

  if (command === 'list') {
    const keys = listApiKeys();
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
        authorUid: k.authorUid,
        rateLimit: `${k.rateLimitPerMinute}/min`,
        status: k.revokedAt ? `revoked (${k.revokedAt})` : 'active',
        lastUsedAt: k.lastUsedAt || 'never',
      })),
    );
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

  if (command === 'logs') {
    const limit = flags.limit ? Number.parseInt(flags.limit, 10) : 25;
    const logs = listApiAuditLogs(limit);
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

  console.error(`Unknown command: ${command}`);
  printHelp();
  process.exit(1);
}

main();
