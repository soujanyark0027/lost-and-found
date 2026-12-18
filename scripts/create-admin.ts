import readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import bcrypt from 'bcryptjs';
import { env } from '../server/config/env.ts';
import { getStore, initializeDataStore } from '../server/db/index.ts';

async function main() {
  const store = await initializeDataStore();
  console.log(`[FINDIT] Provisioning administrator using ${store.mode} database...`);

  let email = env.adminBootstrapEmail;
  let password = env.adminBootstrapPassword;
  let name = 'Campus Administrator';

  if (!email || !password) {
    const rl = readline.createInterface({ input, output });
    try {
      name = (await rl.question('Administrator Full Name [Campus Administrator]: ')).trim() || name;
      email = (await rl.question('Administrator Email: ')).trim().toLowerCase();
      password = (await rl.question('Administrator Password (min 10 chars): ')).trim();
    } finally {
      rl.close();
    }
  }

  if (!email || !password || password.length < 10) {
    console.error('Error: Valid email and password (at least 10 characters) are required.');
    process.exit(1);
  }

  const existing = await store.findUserByEmail(email, true);
  const passwordHash = await bcrypt.hash(password, 12);

  if (existing) {
    await store.updateUserById(existing.id, {
      name,
      passwordHash,
      role: 'ADMIN',
      emailVerified: true,
      accountStatus: 'ACTIVE',
      tokenVersion: existing.tokenVersion + 1,
    });
    await store.createAuditLog({
      actorUserId: existing.id,
      actorRole: 'ADMIN',
      action: 'ADMIN_SCRIPT_UPDATED',
      targetType: 'USER',
      targetId: existing.id,
      metadata: { method: 'cli_setup_script' },
    });
    console.log(`Updated administrator account for ${email}.`);
  } else {
    const admin = await store.createUser({
      name,
      email,
      passwordHash,
      role: 'ADMIN',
      emailVerified: true,
      accountStatus: 'ACTIVE',
      tokenVersion: 1,
    });
    await store.createAuditLog({
      actorUserId: admin.id,
      actorRole: 'ADMIN',
      action: 'ADMIN_SCRIPT_CREATED',
      targetType: 'USER',
      targetId: admin.id,
      metadata: { method: 'cli_setup_script' },
    });
    console.log(`Created administrator account for ${email}.`);
  }

  process.exit(0);
}

main().catch((err) => {
  console.error('Admin setup failed:', err instanceof Error ? err.message : 'Unknown error');
  process.exit(1);
});
