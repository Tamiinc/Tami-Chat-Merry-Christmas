import fs from 'fs';
import path from 'path';
import {
  DEFAULT_MAINTENANCE_CONFIG,
  MAINTENANCE_END_ISO,
  MAINTENANCE_END_MS,
  MAINTENANCE_IMAGE_URL,
  MAINTENANCE_START_ISO,
  MAINTENANCE_START_MS,
  MAINTENANCE_TIMEZONE,
  type MaintenanceConfigRecord,
  computeRemainingTransitionMs,
  getMaintenanceSnapshot,
  isMaintenanceWindowActive,
} from '../lib/shared/maintenanceSchedule.js';
import {
  createMaintenanceHandlers,
  handleMaintenanceRequest,
} from '../lib/server/maintenanceHandler.js';
import { TokenAuthError, type VerifiedFirebaseUser } from '../lib/server/firebaseServer.js';

function assert(condition: boolean, label: string, detail: string) {
  if (!condition) {
    console.error(`✗ FAIL [${label}]: ${detail}`);
    process.exit(1);
  }
  console.log(`✓ PASS [${label}]: ${detail}`);
}

async function main() {
  console.log('=================================================================');
  console.log('TAMI CHAT 27: FULLSCREEN MAINTENANCE GATE & ADMIN RBAC SUITE');
  console.log('=================================================================');

  // 1. Exact schedule boundaries in Asia/Ho_Chi_Minh (UTC+7)
  const beforeStart = Date.parse('2026-12-15T20:29:59.999+07:00');
  const exactStart = Date.parse('2026-12-15T20:30:00.000+07:00');
  const midWindow = Date.parse('2026-12-16T10:15:00.000+07:00');
  const beforeEnd = Date.parse('2026-12-16T20:29:59.999+07:00');
  const exactEnd = Date.parse('2026-12-16T20:30:00.000+07:00');

  assert(
    MAINTENANCE_TIMEZONE === 'Asia/Ho_Chi_Minh' &&
      MAINTENANCE_START_ISO === '2026-12-15T20:30:00+07:00' &&
      MAINTENANCE_END_ISO === '2026-12-16T20:30:00+07:00' &&
      MAINTENANCE_END_MS - MAINTENANCE_START_MS === 24 * 60 * 60 * 1000,
    'Schedule Constants',
    'Maintenance window spans exactly 24 hours from 20:30 15/12/2026 to 20:30 16/12/2026 UTC+7.'
  );

  assert(
    !isMaintenanceWindowActive(beforeStart) &&
      isMaintenanceWindowActive(exactStart) &&
      isMaintenanceWindowActive(midWindow) &&
      isMaintenanceWindowActive(beforeEnd) &&
      !isMaintenanceWindowActive(exactEnd),
    'Boundary Transitions & Auto-End',
    'Activates precisely at 20:30:00 15/12/2026 and auto-opens at 20:30:00 16/12/2026 UTC+7.'
  );

  assert(
    computeRemainingTransitionMs(exactStart - 5000) === 5000 &&
      computeRemainingTransitionMs(exactEnd - 2500) === 2500 &&
      computeRemainingTransitionMs(exactEnd) === null,
    'Transition Countdown',
    'Computes exact remaining ms to start/end transitions for timer scheduling.'
  );

  // 2. Public GET contract & required backend fields
  const getRes = await handleMaintenanceRequest({ httpMethod: 'GET' });
  const parsed = JSON.parse(getRes.body);
  assert(
    getRes.statusCode === 200 &&
      getRes.headers['Cache-Control']?.includes('no-store') &&
      parsed.ok === true &&
      parsed.maintenance_enabled === true &&
      parsed.maintenance_start_at === MAINTENANCE_START_ISO &&
      parsed.maintenance_end_at === MAINTENANCE_END_ISO &&
      parsed.maintenance_timezone === 'Asia/Ho_Chi_Minh' &&
      parsed.maintenance_image === MAINTENANCE_IMAGE_URL &&
      typeof parsed.maintenance_message === 'string' &&
      typeof parsed.serverTimeMs === 'number' &&
      typeof parsed.isMaintenanceActive === 'boolean',
    'Server Maintenance GET Contract',
    'Returns all 6 maintenance_* backend config fields, serverTimeMs, and no-store cache headers.'
  );

  const deleteRes = await handleMaintenanceRequest({ httpMethod: 'DELETE' });
  assert(deleteRes.statusCode === 405, 'Method Enforcement', 'Rejects unsupported DELETE method with 405.');

  // 3. Admin RBAC, Manual Lock Override, Extension, Disable & Auto-End
  let storedConfig: MaintenanceConfigRecord = { ...DEFAULT_MAINTENANCE_CONFIG };
  let clockMs = midWindow;

  const { handleMaintenanceRequest: mockAdminHandler } = createMaintenanceHandlers({
    store: {
      async readConfig() {
        return storedConfig;
      },
      async writeConfig(next) {
        storedConfig = { ...next };
      },
    },
    verifyCaller: async (headers): Promise<{ user: VerifiedFirebaseUser; idToken: string }> => {
      const auth = String(headers.authorization || '');
      if (auth === 'Bearer admin_token') {
        return {
          user: { uid: 'admin-1', email: 'quochiep756@gmail.com', emailVerified: true },
          idToken: 'admin_token',
        };
      }
      if (auth === 'Bearer user_token') {
        return {
          user: { uid: 'user-2', email: 'regular@example.com', emailVerified: true },
          idToken: 'user_token',
        };
      }
      throw new TokenAuthError('UNAUTHORIZED', 401);
    },
    now: () => clockMs,
  });

  const unauthPost = await mockAdminHandler({
    httpMethod: 'POST',
    headers: {},
    body: JSON.stringify({ action: 'disable' }),
  });
  assert(unauthPost.statusCode === 401, 'Unauthenticated Mutation Blocked', 'Blocks unauthenticated POST with 401.');

  const regularPost = await mockAdminHandler({
    httpMethod: 'POST',
    headers: { authorization: 'Bearer user_token' },
    body: JSON.stringify({ action: 'disable' }),
  });
  assert(regularPost.statusCode === 403, 'Non-Admin Mutation Blocked', 'Blocks non-admin POST with 403 FORBIDDEN_ADMIN_ONLY.');

  // Admin enables manual lock -> stays locked even past maintenance_end_at!
  const enableManualRes = await mockAdminHandler({
    httpMethod: 'POST',
    headers: { authorization: 'Bearer admin_token' },
    body: JSON.stringify({ action: 'enable' }),
  });
  assert(enableManualRes.statusCode === 200, 'Admin Enable Manual Lock', 'Admin sets maintenance_mode=manual_on.');
  clockMs = exactEnd + 60_000;
  const afterEndManual = JSON.parse((await mockAdminHandler({ httpMethod: 'GET' })).body);
  assert(
    afterEndManual.isMaintenanceActive === true && afterEndManual.maintenance_mode === 'manual_on',
    'No Auto-Open While Admin Lock Enabled',
    'Site stays locked after 20:30 16/12/2026 when Admin keeps manual maintenance active.'
  );

  // Admin extends end time & switches to scheduled -> active until extended end, then auto-opens!
  clockMs = exactEnd - 60_000;
  const extendRes = await mockAdminHandler({
    httpMethod: 'POST',
    headers: { authorization: 'Bearer admin_token' },
    body: JSON.stringify({ action: 'extend', extendMinutes: 120 }),
  });
  assert(extendRes.statusCode === 200, 'Admin Extend End Time', 'Admin extends maintenance_end_at by +120 minutes.');

  await mockAdminHandler({
    httpMethod: 'POST',
    headers: { authorization: 'Bearer admin_token' },
    body: JSON.stringify({ action: 'enable_scheduled' }),
  });
  clockMs = exactEnd + 30 * 60_000;
  const duringExtended = JSON.parse((await mockAdminHandler({ httpMethod: 'GET' })).body);
  assert(
    duringExtended.isMaintenanceActive === true,
    'Extended Window Enforced',
    'Site remains in maintenance 30 minutes past original end time after +120m extension.'
  );

  clockMs = exactEnd + 121 * 60_000;
  const afterExtendedEnd = JSON.parse((await mockAdminHandler({ httpMethod: 'GET' })).body);
  assert(
    afterExtendedEnd.isMaintenanceActive === false,
    'Auto-End After Extended Deadline',
    'Site automatically unlocks once extended deadline passes.'
  );

  // Admin manual disable unlocks immediately inside maintenance window
  clockMs = midWindow;
  const disableRes = await mockAdminHandler({
    httpMethod: 'POST',
    headers: { authorization: 'Bearer admin_token' },
    body: JSON.stringify({ action: 'disable' }),
  });
  const disabledBody = JSON.parse(disableRes.body);
  assert(
    disableRes.statusCode === 200 && disabledBody.isMaintenanceActive === false,
    'Admin Disable Maintenance',
    'Admin disable immediately opens website during maintenance window.'
  );

  // 4. Original PNG asset verification on disk
  const assetDiskPath = path.resolve(process.cwd(), 'public', MAINTENANCE_IMAGE_URL.replace(/^\/+/, ''));
  const exists = fs.existsSync(assetDiskPath);
  const bytes = exists ? fs.readFileSync(assetDiskPath) : Buffer.alloc(0);
  const isPng =
    bytes.length > 1000 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47;
  const width = bytes.length >= 24 ? bytes.readUInt32BE(16) : 0;
  const height = bytes.length >= 24 ? bytes.readUInt32BE(20) : 0;
  assert(
    isPng && width === 1346 && height === 758,
    'Original Poster Asset Integrity',
    `Verified unmodified PNG (${width}x${height}) at ${assetDiskPath}.`
  );

  // 5. Structural, fullscreen, anti-bypass & rules verification
  const gateSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/maintenance/MaintenanceSystemGate.tsx'),
    'utf8'
  );
  const adminSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/maintenance/MaintenanceAdminPanel.tsx'),
    'utf8'
  );
  const appSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/App.tsx'), 'utf8');
  const indexHtml = fs.readFileSync(path.resolve(process.cwd(), 'index.html'), 'utf8');
  const rulesSrc = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');

  assert(
    !gateSrc.includes('localStorage') &&
      !gateSrc.includes('sessionStorage') &&
      !gateSrc.includes('document.cookie') &&
      !adminSrc.includes('localStorage') &&
      !adminSrc.includes('sessionStorage'),
    'Zero Client Bypass Storage',
    'Maintenance gate and admin panel rely strictly on server-verified auth and in-memory state.'
  );

  assert(
    appSrc.includes('<MaintenanceSystemGate>') &&
      appSrc.indexOf('<MaintenanceSystemGate>') < appSrc.indexOf('<AppStateProvider>') &&
      gateSrc.includes('w-[100vw]') &&
      gateSrc.includes('h-[100dvh]') &&
      gateSrc.includes('object-contain') &&
      gateSrc.includes('#041A47') &&
      gateSrc.includes('data-maintenance-mode="fullscreen"') &&
      gateSrc.includes('performance.now()') &&
      indexHtml.includes(MAINTENANCE_IMAGE_URL),
    'Fullscreen Root Mounting & Image Preservation',
    'Mounted above AppStateProvider with 100vw x 100dvh, object-contain, matching deep blue fill, preload, and monotonic server clock.'
  );

  assert(
    /match \/system_config\/maintenance[\s\S]*allow get:\s*if true;[\s\S]*allow create, update:\s*if isAdmin\(\)/.test(
      rulesSrc
    ),
    'Firestore Maintenance Rules',
    'system_config/maintenance allows public read and strictly restricts writes to verified Admin.'
  );

  const snapDuring = getMaintenanceSnapshot(midWindow);
  const snapBefore = getMaintenanceSnapshot(beforeStart);
  assert(
    snapDuring.isMaintenanceActive === true && snapBefore.isMaintenanceActive === false,
    'Snapshot Evaluation',
    'Pure snapshot switches accurately based on authoritative timestamp.'
  );

  console.log('=================================================================');
  console.log('MAINTENANCE SYSTEM VERIFICATION COMPLETE: ALL PASSED');
  console.log('=================================================================');
}

main().catch((err) => {
  console.error('Maintenance verification failed:', err);
  process.exit(1);
});
