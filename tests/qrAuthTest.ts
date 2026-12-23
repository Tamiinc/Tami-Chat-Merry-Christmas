import assert from 'node:assert/strict';
import {
  createQrAuthHandlers,
  type QrAuthStore,
  type StoredQrLoginSession,
} from '../lib/server/qrAuthHandler';
import { TokenAuthError, type VerifiedFirebaseUser } from '../lib/server/firebaseServer';
import { extractQrSessionIdFromText } from '../src/lib/auth/qrLoginClient';

let passed = 0;
let failed = 0;

async function runCheck(name: string, fn: () => void | Promise<void>) {
  try {
    await fn();
    passed += 1;
    console.log(`[PASS] ${name}`);
  } catch (err: any) {
    failed += 1;
    console.error(`[FAIL] ${name}: ${err?.message || err}`);
  }
}

class InMemoryQrStore implements QrAuthStore {
  private sessions = new Map<string, StoredQrLoginSession>();

  async getSession(sessionId: string): Promise<StoredQrLoginSession | null> {
    const s = this.sessions.get(sessionId);
    return s ? { ...s } : null;
  }

  async saveSession(session: StoredQrLoginSession): Promise<void> {
    this.sessions.set(session.sessionId, { ...session });
  }
}

function makeAuthHelper(users: Record<string, VerifiedFirebaseUser>) {
  return async (
    headers: Record<string, string | string[] | undefined>
  ): Promise<{ user: VerifiedFirebaseUser; idToken: string }> => {
    const authHeader = typeof headers.authorization === 'string' ? headers.authorization : '';
    const token = authHeader.replace(/^Bearer\s+/i, '').trim();
    if (token && users[token]) {
      return { user: users[token], idToken: token };
    }
    throw new TokenAuthError('UNAUTHORIZED', 401);
  };
}

const TEST_USERS: Record<string, VerifiedFirebaseUser> = {
  tok_user_a: {
    uid: 'uid_user_a',
    email: 'a@tami.chat',
    emailVerified: true,
    authTime: 1_700_000_000,
  },
  tok_user_b: {
    uid: 'uid_user_b',
    email: 'b@tami.chat',
    emailVerified: true,
    authTime: 1_700_000_000,
  },
};

async function main() {
  await runCheck('QR create -> poll secret validation blocks invalid secret with 403', async () => {
    const store = new InMemoryQrStore();
    let nowMs = 1_700_000_000_000;
    const handle = createQrAuthHandlers({
      store,
      now: () => nowMs,
      authenticateCaller: makeAuthHelper(TEST_USERS),
      checkAccountActive: async () => {},
      isKnownDevice: async () => false,
      hasCustomTokenAuthority: () => true,
      mintCustomToken: async (uid) => `custom_tok_${uid}`,
      resolveIpLocation: async () => 'Ho Chi Minh, VN',
    });

    const missingActionRes = await handle({
      httpMethod: 'POST',
      headers: {},
      body: JSON.stringify({
        deviceId: 'dev-unknown-01',
      }),
    });
    assert.equal(missingActionRes.statusCode, 401);

    const unknownAuthedActionRes = await handle({
      httpMethod: 'POST',
      headers: { authorization: 'Bearer tok_user_a' },
      actionHint: 'invalid_action',
      body: JSON.stringify({}),
    });
    assert.equal(unknownAuthedActionRes.statusCode, 400);

    const created = await handle({
      httpMethod: 'POST',
      headers: {},
      actionHint: 'create',
      body: JSON.stringify({
        deviceId: 'dev-unknown-01',
        browser: 'Chrome',
        os: 'Windows',
        deviceName: 'Chrome trên Windows',
      }),
    });
    assert.equal(created.statusCode, 200);
    const createdBody = JSON.parse(created.body);
    assert.equal(createdBody.ok, true);
    assert.match(createdBody.sessionId, /^qr_/);
    assert.ok(createdBody.pollSecret);

    const badPoll = await handle({
      httpMethod: 'POST',
      headers: {},
      actionHint: 'status',
      body: JSON.stringify({
        sessionId: createdBody.sessionId,
        pollSecret: 'wrong_secret_value',
      }),
    });
    assert.equal(badPoll.statusCode, 403);

    const okPoll = await handle({
      httpMethod: 'POST',
      headers: {},
      actionHint: 'status',
      body: JSON.stringify({
        sessionId: createdBody.sessionId,
        pollSecret: createdBody.pollSecret,
      }),
    });
    assert.equal(okPoll.statusCode, 200);
    assert.equal(JSON.parse(okPoll.body).status, 'pending');
  });

  await runCheck('Unauthenticated inspect, approve, and reject are rejected with 401', async () => {
    const store = new InMemoryQrStore();
    const handle = createQrAuthHandlers({
      store,
      now: () => 1_700_000_000_000,
      authenticateCaller: makeAuthHelper(TEST_USERS),
      checkAccountActive: async () => {},
      isKnownDevice: async () => false,
      hasCustomTokenAuthority: () => true,
      mintCustomToken: async (uid) => `custom_tok_${uid}`,
      resolveIpLocation: async () => 'Ha Noi, VN',
    });

    const unauthInspect = await handle({
      httpMethod: 'GET',
      headers: {},
      actionHint: 'inspect',
      query: { sessionId: 'qr_1234567890abcdef' },
    });
    assert.equal(unauthInspect.statusCode, 401);

    const unauthApprove = await handle({
      httpMethod: 'POST',
      headers: {},
      actionHint: 'approve',
      body: JSON.stringify({ sessionId: 'qr_1234567890abcdef' }),
    });
    assert.equal(unauthApprove.statusCode, 401);

    const unauthReject = await handle({
      httpMethod: 'POST',
      headers: {},
      actionHint: 'reject',
      body: JSON.stringify({ sessionId: 'qr_1234567890abcdef' }),
    });
    assert.equal(unauthReject.statusCode, 401);
  });

  await runCheck('Unknown device enforces strict 5s delay on approve and issues single-use token afterward', async () => {
    const store = new InMemoryQrStore();
    let nowMs = 1_700_000_000_000;
    const handle = createQrAuthHandlers({
      store,
      now: () => nowMs,
      authenticateCaller: makeAuthHelper(TEST_USERS),
      checkAccountActive: async () => {},
      isKnownDevice: async () => false,
      hasCustomTokenAuthority: () => true,
      mintCustomToken: async (uid) => `signed_custom_${uid}`,
      resolveIpLocation: async () => 'Da Nang, VN',
    });

    const created = JSON.parse(
      (
        await handle({
          httpMethod: 'POST',
          headers: {},
          actionHint: 'create',
          body: JSON.stringify({ deviceId: 'dev-stranger-99', deviceName: 'Edge trên Windows 11' }),
        })
      ).body
    );

    const inspected = await handle({
      httpMethod: 'GET',
      headers: { authorization: 'Bearer tok_user_a' },
      actionHint: 'inspect',
      query: { sessionId: created.sessionId },
    });
    assert.equal(inspected.statusCode, 200);
    const inspectedBody = JSON.parse(inspected.body);
    assert.equal(inspectedBody.isUnknownDevice, true);
    assert.equal(inspectedBody.waitSeconds, 5);
    assert.equal(inspectedBody.remainingWaitMs, 5000);
    assert.equal(inspectedBody.targetDevice.deviceName, 'Edge trên Windows 11');

    // Attempt approve after 4.5s -> must fail 429 CONFIRM_WAIT_REQUIRED
    nowMs += 4500;
    const earlyApprove = await handle({
      httpMethod: 'POST',
      headers: { authorization: 'Bearer tok_user_a' },
      actionHint: 'approve',
      body: JSON.stringify({ sessionId: created.sessionId }),
    });
    assert.equal(earlyApprove.statusCode, 429);
    const earlyBody = JSON.parse(earlyApprove.body);
    assert.equal(earlyBody.error, 'CONFIRM_WAIT_REQUIRED');
    assert.equal(earlyBody.remainingWaitMs, 500);

    // Advance past 5.0s -> approve succeeds
    nowMs += 600;
    const validApprove = await handle({
      httpMethod: 'POST',
      headers: { authorization: 'Bearer tok_user_a' },
      actionHint: 'approve',
      body: JSON.stringify({ sessionId: created.sessionId }),
    });
    assert.equal(validApprove.statusCode, 200);
    assert.equal(JSON.parse(validApprove.body).status, 'approved');

    // Poll returns customToken ONCE
    const firstPoll = await handle({
      httpMethod: 'POST',
      headers: {},
      actionHint: 'status',
      body: JSON.stringify({
        sessionId: created.sessionId,
        pollSecret: created.pollSecret,
      }),
    });
    assert.equal(firstPoll.statusCode, 200);
    const firstPollBody = JSON.parse(firstPoll.body);
    assert.equal(firstPollBody.status, 'approved');
    assert.equal(firstPollBody.customToken, 'signed_custom_uid_user_a');

    // Replay poll -> token cleared, status is consumed
    const replayPoll = await handle({
      httpMethod: 'POST',
      headers: {},
      actionHint: 'status',
      body: JSON.stringify({
        sessionId: created.sessionId,
        pollSecret: created.pollSecret,
      }),
    });
    assert.equal(replayPoll.statusCode, 200);
    const replayBody = JSON.parse(replayPoll.body);
    assert.equal(replayBody.status, 'consumed');
    assert.equal(replayBody.customToken, undefined);
  });

  await runCheck('Known active device has isUnknownDevice=false and approves immediately without 5s wait', async () => {
    const store = new InMemoryQrStore();
    const nowMs = 1_700_000_000_000;
    const handle = createQrAuthHandlers({
      store,
      now: () => nowMs,
      authenticateCaller: makeAuthHelper(TEST_USERS),
      checkAccountActive: async () => {},
      isKnownDevice: async (uid, deviceId) => uid === 'uid_user_a' && deviceId === 'dev-trusted-01',
      hasCustomTokenAuthority: () => true,
      mintCustomToken: async (uid) => `trusted_tok_${uid}`,
      resolveIpLocation: async () => 'Ho Chi Minh, VN',
    });

    const created = JSON.parse(
      (
        await handle({
          httpMethod: 'POST',
          headers: {},
          actionHint: 'create',
          body: JSON.stringify({ deviceId: 'dev-trusted-01', deviceName: 'MacBook Pro' }),
        })
      ).body
    );

    const inspected = JSON.parse(
      (
        await handle({
          httpMethod: 'GET',
          headers: { authorization: 'Bearer tok_user_a' },
          actionHint: 'inspect',
          query: { sessionId: created.sessionId },
        })
      ).body
    );
    assert.equal(inspected.isUnknownDevice, false);
    assert.equal(inspected.waitSeconds, 0);
    assert.equal(inspected.remainingWaitMs, 0);

    const immediateApprove = await handle({
      httpMethod: 'POST',
      headers: { authorization: 'Bearer tok_user_a' },
      actionHint: 'approve',
      body: JSON.stringify({ sessionId: created.sessionId }),
    });
    assert.equal(immediateApprove.statusCode, 200);
  });

  await runCheck('Cross-user hijack on inspect/approve/reject is blocked', async () => {
    const store = new InMemoryQrStore();
    const nowMs = 1_700_000_000_000;
    const handle = createQrAuthHandlers({
      store,
      now: () => nowMs,
      authenticateCaller: makeAuthHelper(TEST_USERS),
      checkAccountActive: async () => {},
      isKnownDevice: async () => true,
      hasCustomTokenAuthority: () => true,
      mintCustomToken: async (uid) => `tok_${uid}`,
      resolveIpLocation: async () => 'VN',
    });

    const created = JSON.parse(
      (
        await handle({
          httpMethod: 'POST',
          headers: {},
          actionHint: 'create',
          body: JSON.stringify({ deviceId: 'dev-x' }),
        })
      ).body
    );

    await handle({
      httpMethod: 'GET',
      headers: { authorization: 'Bearer tok_user_a' },
      actionHint: 'inspect',
      query: { sessionId: created.sessionId },
    });

    const userBInspect = await handle({
      httpMethod: 'GET',
      headers: { authorization: 'Bearer tok_user_b' },
      actionHint: 'inspect',
      query: { sessionId: created.sessionId },
    });
    assert.equal(userBInspect.statusCode, 409);
    assert.equal(JSON.parse(userBInspect.body).error, 'QR_LOCKED_TO_OTHER_ACCOUNT');

    const userBApprove = await handle({
      httpMethod: 'POST',
      headers: { authorization: 'Bearer tok_user_b' },
      actionHint: 'approve',
      body: JSON.stringify({ sessionId: created.sessionId }),
    });
    assert.equal(userBApprove.statusCode, 409);

    const userBReject = await handle({
      httpMethod: 'POST',
      headers: { authorization: 'Bearer tok_user_b' },
      actionHint: 'reject',
      body: JSON.stringify({ sessionId: created.sessionId }),
    });
    assert.equal(userBReject.statusCode, 403);
  });

  await runCheck('Reject marks session rejected and missing signing authority returns 503', async () => {
    const store = new InMemoryQrStore();
    const nowMs = 1_700_000_000_000;
    const handleNoSigner = createQrAuthHandlers({
      store,
      now: () => nowMs,
      authenticateCaller: makeAuthHelper(TEST_USERS),
      checkAccountActive: async () => {},
      isKnownDevice: async () => true,
      hasCustomTokenAuthority: () => false,
      resolveIpLocation: async () => 'VN',
    });

    const s1 = JSON.parse(
      (
        await handleNoSigner({
          httpMethod: 'POST',
          headers: {},
          actionHint: 'create',
          body: JSON.stringify({ deviceId: 'dev-1' }),
        })
      ).body
    );

    await handleNoSigner({
      httpMethod: 'GET',
      headers: { authorization: 'Bearer tok_user_a' },
      actionHint: 'inspect',
      query: { sessionId: s1.sessionId },
    });

    const approve503 = await handleNoSigner({
      httpMethod: 'POST',
      headers: { authorization: 'Bearer tok_user_a' },
      actionHint: 'approve',
      body: JSON.stringify({ sessionId: s1.sessionId }),
    });
    assert.equal(approve503.statusCode, 503);
    assert.equal(JSON.parse(approve503.body).error, 'SERVICE_ACCOUNT_NOT_CONFIGURED');

    const rejectRes = await handleNoSigner({
      httpMethod: 'POST',
      headers: { authorization: 'Bearer tok_user_a' },
      actionHint: 'reject',
      body: JSON.stringify({ sessionId: s1.sessionId }),
    });
    assert.equal(rejectRes.statusCode, 200);
    assert.equal(JSON.parse(rejectRes.body).status, 'rejected');

    const pollRejected = JSON.parse(
      (
        await handleNoSigner({
          httpMethod: 'POST',
          headers: {},
          actionHint: 'status',
          body: JSON.stringify({ sessionId: s1.sessionId, pollSecret: s1.pollSecret }),
        })
      ).body
    );
    assert.equal(pollRejected.status, 'rejected');
  });

  await runCheck('extractQrSessionIdFromText parses URL, hash URL, JSON, raw ID cleanly', () => {
    const validId = 'qr_AbCdEf1234567890_xyz';
    assert.equal(extractQrSessionIdFromText(validId), validId);
    assert.equal(
      extractQrSessionIdFromText(`https://tami-chat.vercel.app/#/?qr_session=${validId}`),
      validId
    );
    assert.equal(
      extractQrSessionIdFromText(`https://tami-chat.vercel.app/?qr_session=${validId}`),
      validId
    );
    assert.equal(
      extractQrSessionIdFromText(JSON.stringify({ qr_session: validId })),
      validId
    );
    assert.equal(extractQrSessionIdFromText('https://evil.com/?foo=bar'), null);
    assert.equal(extractQrSessionIdFromText('qr_short'), null);
  });

  console.log(`\nQR Auth Test Summary: ${passed} passed, ${failed} failed`);
  if (failed > 0) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
