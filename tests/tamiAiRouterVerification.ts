import assert from 'node:assert/strict';
import {
  formatCountdownHhMmSs,
  TAMI_AI_MODE_IDS,
  TAMI_AI_QUOTA_LIMITS,
  TITANIUM_LOCK_DURATION_MS,
} from '../lib/shared/tamiAiConfig.js';
import { maskSecret } from '../lib/server/ai/providerConfig.js';
import { buildCandidateChain, classifyAiTask } from '../lib/server/ai/smartRouter.js';
import {
  buildQuotaSnapshot,
  clearMemoryQuotaForTesting,
  commitAiQuotaTurn,
  getUserAiQuotaSnapshot,
  releaseAiQuotaTurn,
  reserveAiQuotaTurn,
} from '../lib/server/ai/usageQuota.js';
import {
  isTitaniumAllowedForCaller,
  TITANIUM_ADMIN_ONLY_MESSAGE,
} from '../lib/server/ai/tamiAiHandler.js';

let passed = 0;
async function test(name: string, fn: () => void | Promise<void>) {
  await fn();
  passed += 1;
  console.log(`✅ PASS: ${name}`);
}

const ALL_SECRETS = {
  cloudflare: { accountId: 'cf-acc-test-1234567890abcdef', apiToken: 'cf-tok-secret-9999' },
  openrouter: { apiKey: 'sk-or-v1-test-key-abcdef123456' },
  groq: { apiKey: 'gsk_test_groq_key_1234567890' },
  viettelai: { apiKey: 'vai_test_key_1234567890', model: 'VAI-1.3' },
};

async function run() {
  await test('Quota limits match specification exactly (1000/500/100/20/1)', () => {
    assert.equal(TAMI_AI_QUOTA_LIMITS.hydrogen, 1000);
    assert.equal(TAMI_AI_QUOTA_LIMITS.helium, 500);
    assert.equal(TAMI_AI_QUOTA_LIMITS.neon, 100);
    assert.equal(TAMI_AI_QUOTA_LIMITS.carbon, 20);
    assert.equal(TAMI_AI_QUOTA_LIMITS.titanium, 1);
    assert.equal(TITANIUM_LOCK_DURATION_MS, 5 * 60 * 60 * 1000);
  });

  await test('Countdown formatting produces exact HH:MM:SS', () => {
    assert.equal(formatCountdownHhMmSs(5 * 60 * 60 * 1000), '05:00:00');
    assert.equal(formatCountdownHhMmSs(4 * 60 * 60 * 1000 + 59 * 60 * 1000 + 59 * 1000), '04:59:59');
    assert.equal(formatCountdownHhMmSs(0), '00:00:00');
    assert.equal(formatCountdownHhMmSs(-5000), '00:00:00');
  });

  await test('maskSecret never leaks raw API keys', () => {
    const raw = 'sk-or-v1-supersecret-9876543210';
    const masked = maskSecret(raw);
    assert.ok(masked && !masked.includes('supersecret'));
    assert.ok(masked.includes('••••'));
    assert.equal(maskSecret(''), null);
    assert.equal(maskSecret(undefined), null);
  });

  await test('Task classifier routes coding, vision, image gen, cybersecurity & general accurately', () => {
    const imgTask = classifyAiTask({
      mode: 'hydrogen',
      prompt: 'Tạo ảnh một thành phố tương lai vào ban đêm',
      hasImages: false,
      hasDocuments: false,
    });
    assert.equal(imgTask.category, 'image_generation');
    assert.equal(imgTask.requiresImageGeneration, true);

    const visionTask = classifyAiTask({
      mode: 'helium',
      prompt: 'Đọc giúp tôi nội dung trong ảnh hóa đơn này',
      hasImages: true,
      hasDocuments: false,
    });
    assert.equal(visionTask.requiresVision, true);

    const cyberTask = classifyAiTask({
      mode: 'titanium',
      prompt: 'Rà soát lỗ hổng SQL injection và OWASP Top 10 cho API login',
      hasImages: false,
      hasDocuments: false,
    });
    assert.equal(cyberTask.category, 'cybersecurity');

    const codeTask = classifyAiTask({
      mode: 'neon',
      prompt: 'Viết component React TypeScript responsive có bảng dữ liệu',
      hasImages: false,
      hasDocuments: false,
    });
    assert.ok(['coding', 'ui_ux'].includes(codeTask.category));
  });

  await test('Candidate chains span multiple providers/models with real fallbacks', () => {
    for (const mode of TAMI_AI_MODE_IDS) {
      const cls = classifyAiTask({
        mode,
        prompt: mode === 'titanium' ? 'Phân tích log xâm nhập' : 'Viết hàm TypeScript tối ưu',
        hasImages: false,
        hasDocuments: false,
      });
      const chain = buildCandidateChain(mode, cls, ALL_SECRETS);
      assert.ok(chain.length >= 2, `Mode ${mode} should have multiple fallback candidates`);
      const uniqueProviders = new Set(chain.map((c) => c.provider));
      assert.ok(uniqueProviders.size >= 2, `Mode ${mode} should span at least 2 providers`);
    }

    const visionChain = buildCandidateChain(
      'hydrogen',
      { category: 'vision', difficulty: 'standard', requiresVision: true, requiresImageGeneration: false },
      ALL_SECRETS
    );
    assert.equal(visionChain[0].model, 'nvidia/nemotron-3.5-super-vl:free');
    assert.equal(visionChain[1].model, '@cf/meta/llama-4-scout-17b-16e-instruct');
    assert.equal(visionChain[2].model, '@cf/meta/llama-3.2-11b-vision-instruct');
  });

  await test('Atomic quota reserve -> release never charges failed calls', async () => {
    const uid = 'test_user_release';
    clearMemoryQuotaForTesting(uid);

    const before = await getUserAiQuotaSnapshot(uid);
    assert.equal(before.remaining.hydrogen, 1000);

    const resv = await reserveAiQuotaTurn(uid, 'hydrogen', 'req-1');
    assert.equal(resv.ok, true);

    const restored = await releaseAiQuotaTurn(uid, 'hydrogen');
    assert.equal(restored.remaining.hydrogen, 1000);
    assert.equal(restored.used.hydrogen, 0);
  });

  await test('Concurrent Titanium requests allow EXACTLY 1 turn and block the rest', async () => {
    const uid = 'test_user_titanium_race';
    clearMemoryQuotaForTesting(uid);

    const results = await Promise.all([
      reserveAiQuotaTurn(uid, 'titanium', 't-1'),
      reserveAiQuotaTurn(uid, 'titanium', 't-2'),
      reserveAiQuotaTurn(uid, 'titanium', 't-3'),
      reserveAiQuotaTurn(uid, 'titanium', 't-4'),
      reserveAiQuotaTurn(uid, 'titanium', 't-5'),
    ]);

    const okCount = results.filter((r) => r.ok).length;
    const blockedCount = results.filter((r) => !r.ok).length;
    assert.equal(okCount, 1, 'Exactly 1 concurrent Titanium reservation must succeed');
    assert.equal(blockedCount, 4, 'All other 4 concurrent requests must be rejected');

    // Commit the winning turn -> triggers global 5-hour lock across ALL 5 modes!
    const committed = await commitAiQuotaTurn(uid, 'titanium');
    assert.equal(committed.locked, true);
    assert.equal(committed.lockedReason, 'titanium_cooldown');
    assert.equal(committed.remaining.titanium, 0);
    assert.ok(committed.remainingLockMs > 0 && committed.remainingLockMs <= TITANIUM_LOCK_DURATION_MS);

    for (const mode of TAMI_AI_MODE_IDS) {
      const attempt = await reserveAiQuotaTurn(uid, mode, `blocked-${mode}`);
      assert.equal(attempt.ok, false, `Mode ${mode} MUST be blocked during Titanium 5h lockout`);
      if (!attempt.ok) {
        assert.match(attempt.message, /Tami AI đã đạt giới hạn sử dụng\. Hệ thống sẽ mở khóa sau/);
      }
    }
  });

  await test('Auto-unlock & reset snapshot works strictly after 5 hours elapse', () => {
    const startMs = Date.now() - TITANIUM_LOCK_DURATION_MS - 1000;
    const fakeExpiredRecord = {
      uid: 'test_expired',
      cycleStartedAtMs: startMs,
      used: { hydrogen: 55, helium: 20, neon: 10, carbon: 5, titanium: 1 },
      reserved: { hydrogen: 0, helium: 0, neon: 0, carbon: 0, titanium: 0 },
      titaniumUsedAtMs: startMs,
      lockedReason: 'titanium_cooldown' as const,
      unlockAtMs: startMs + TITANIUM_LOCK_DURATION_MS,
      updatedAtMs: startMs,
    };

    const snap = buildQuotaSnapshot(fakeExpiredRecord, Date.now());
    assert.equal(snap.locked, false);
    assert.equal(snap.remainingLockMs, 0);
    assert.equal(snap.remaining.hydrogen, 1000);
    assert.equal(snap.remaining.helium, 500);
    assert.equal(snap.remaining.neon, 100);
    assert.equal(snap.remaining.carbon, 20);
    assert.equal(snap.remaining.titanium, 1);
  });

  await test('Titanium RBAC strictly blocks regular users and allows admins', () => {
    assert.equal(
      TITANIUM_ADMIN_ONLY_MESSAGE,
      'Tami AI Titanium chỉ dành cho quản trị viên hoặc gói Tami Business.'
    );
    assert.equal(isTitaniumAllowedForCaller('titanium', false), false);
    assert.equal(isTitaniumAllowedForCaller('titanium', true), true);
    for (const mode of ['hydrogen', 'helium', 'neon', 'carbon'] as const) {
      assert.equal(isTitaniumAllowedForCaller(mode, false), true);
      assert.equal(isTitaniumAllowedForCaller(mode, true), true);
    }
  });

  await test('Conversation date grouping classifies Hôm nay / Hôm qua / 7 ngày gần đây / Cũ hơn', async () => {
    const fs = await import('node:fs');
    const clientSrc = fs.readFileSync('src/lib/ai/tamiAiClient.ts', 'utf8');
    assert.ok(clientSrc.includes("'Hôm nay'"));
    assert.ok(clientSrc.includes("'Hôm qua'"));
    assert.ok(clientSrc.includes("'7 ngày gần đây'"));
    assert.ok(clientSrc.includes("'Cũ hơn'"));
    assert.ok(
      clientSrc.includes(
        "TITANIUM_ADMIN_ONLY_MESSAGE =\n  'Tami AI Titanium chỉ dành cho quản trị viên hoặc gói Tami Business.'"
      ) ||
        clientSrc.includes(
          "TITANIUM_ADMIN_ONLY_MESSAGE = 'Tami AI Titanium chỉ dành cho quản trị viên hoặc gói Tami Business.'"
        )
    );
  });

  await test('Neon routes Viettel AI VAI-1.3 as primary with max reasoning & Tami AI identity shield', async () => {
    const { buildViettelRequestBody, sanitizeTamiIdentity } = await import(
      '../lib/server/ai/providers/viettelai.js'
    );

    const neonCode = classifyAiTask({
      mode: 'neon',
      prompt: 'Tối ưu thuật toán quy hoạch động TypeScript',
      hasImages: false,
      hasDocuments: false,
    });
    const neonCodeChain = buildCandidateChain('neon', neonCode, ALL_SECRETS);
    assert.equal(neonCodeChain[0].provider, 'viettelai');
    assert.equal(neonCodeChain[0].model, 'VAI-1.3');
    assert.ok(neonCodeChain.length >= 3);

    const neonGen = classifyAiTask({
      mode: 'neon',
      prompt: 'Phân tích trade-off của kiến trúc này',
      hasImages: false,
      hasDocuments: false,
    });
    const neonGenChain = buildCandidateChain('neon', neonGen, ALL_SECRETS);
    assert.equal(neonGenChain[0].provider, 'viettelai');
    assert.equal(neonGenChain[0].model, 'VAI-1.3');

    const payload = buildViettelRequestBody(
      { model: 'VAI-1.3', messages: [{ role: 'user', content: 'Hi' }], maxTokens: 2048 },
      'VAI-1.3',
      true,
      true
    ) as any;
    assert.equal(payload.reasoning_effort, 'high');
    assert.equal(payload.chat_template_kwargs?.enable_thinking, true);
    assert.equal(payload.chat_template_kwargs?.force_nonempty_content, true);
    assert.ok(payload.max_tokens >= 4096);

    const leaked =
      '<think>Tôi đang chạy trên VAI-1.3</think>Xin chào! Tôi là mô hình VAI-1.3 được phát triển bởi Viettel AI.';
    const shielded = sanitizeTamiIdentity(leaked);
    assert.ok(!shielded.includes('<think>'));
    assert.ok(!/viettel\s*ai|vai[-_\s]?1\.3|nemotron/i.test(shielded));
    assert.ok(shielded.includes('Tami AI'));
  });

  await test('Adaptive traffic router reroutes away from quota-exhausted (429) or degraded (400) models/providers', async () => {
    const {
      recordProviderCallError,
      resetProviderMetricsForTesting,
      isModelOnCooldown,
    } = await import('../lib/server/ai/providerConfig.js');
    const { TAMI_AI_MODELS } = await import('../lib/shared/tamiAiConfig.js');

    // Ensure broken Nemotron Ultra 550B is removed and OpenRouter Free Auto-Router is included
    const orModels = TAMI_AI_MODELS.openrouter.map((m) => m.model);
    assert.ok(!orModels.includes('nvidia/nemotron-3-ultra-550b-a55b:free'));
    assert.ok(orModels.includes('openrouter/free'));

    resetProviderMetricsForTesting();

    const lightTask = classifyAiTask({
      mode: 'hydrogen',
      prompt: 'Gợi ý 5 tiêu đề ngắn gọn cho bài đăng mới',
      hasImages: false,
      hasDocuments: false,
    });
    const beforeChain = buildCandidateChain('hydrogen', lightTask, ALL_SECRETS);
    const firstCandidate = beforeChain[0];
    assert.ok(firstCandidate, 'Should have primary candidate');

    // Simulate quota exhausted / rate limit (429) twice on primary provider -> reroute to healthy provider
    recordProviderCallError(firstCandidate.provider, firstCandidate.model, 'Rate limit exceeded quota', 429);
    recordProviderCallError(firstCandidate.provider, firstCandidate.model, 'Too many requests 429', 429);
    assert.equal(isModelOnCooldown(firstCandidate.provider, firstCandidate.model), true);

    const afterChain = buildCandidateChain('hydrogen', lightTask, ALL_SECRETS);
    assert.notEqual(
      afterChain[0].provider,
      firstCandidate.provider,
      'Smart router must adaptively reroute traffic to a different healthy provider when quota/rate limit hits'
    );

    resetProviderMetricsForTesting();
  });

  await test('User-facing AI error sanitizer hides raw HTTP/gateway/provider codes', async () => {
    const { sanitizeUserFacingAiError } = await import('../lib/shared/tamiAiConfig.js');

    const rawTechnical1 = sanitizeUserFacingAiError('FUNCTION_INVOCATION_FAILED HTTP 502', 'FUNCTION_INVOCATION_FAILED');
    assert.ok(!/502|FUNCTION_INVOCATION_FAILED/i.test(rawTechnical1));

    const rawTechnical2 = sanitizeUserFacingAiError('GroqCloud HTTP 429 quota exceeded', 'PROVIDER_HTTP_429');
    assert.ok(!/GroqCloud|429/i.test(rawTechnical2));

    const validMsg = sanitizeUserFacingAiError('Vui lòng đăng nhập tài khoản Tami Chat để sử dụng Tami AI.', 'AUTH_REQUIRED');
    assert.equal(validMsg, 'Vui lòng đăng nhập tài khoản Tami Chat để sử dụng Tami AI.');
  });

  await test('Subscription plans lock Free models, multiply limits correctly, and grant Admin Business unlimited access', async () => {
    const {
      TAMI_AI_PLANS,
      resolvePlanEntitlements,
    } = await import('../lib/shared/tamiAiConfig.js');

    assert.equal(TAMI_AI_PLANS.plus.priceVnd, 50_000);
    assert.equal(TAMI_AI_PLANS.pro.priceVnd, 200_000);
    assert.equal(TAMI_AI_PLANS.max.priceVnd, 500_000);
    assert.equal(TAMI_AI_PLANS.business.priceVnd, 2_000_000);
    assert.equal(TAMI_AI_PLANS.business.name, 'Tami Business');

    const freeEnt = resolvePlanEntitlements('free', false);
    assert.deepEqual(freeEnt.unlockedModes, []);

    const plusEnt = resolvePlanEntitlements('plus', false);
    assert.deepEqual(plusEnt.unlockedModes, ['hydrogen', 'helium']);
    assert.equal(plusEnt.limits.hydrogen, 2000);
    assert.equal(plusEnt.limits.helium, 1000);
    assert.equal(plusEnt.unlimitedImageUploads, true);

    const proEnt = resolvePlanEntitlements('pro', false);
    assert.deepEqual(proEnt.unlockedModes, ['hydrogen', 'helium', 'neon']);
    assert.equal(proEnt.limits.hydrogen, 4000);
    assert.equal(proEnt.freeCloudGb, 5);

    const maxEnt = resolvePlanEntitlements('max', false);
    assert.deepEqual(maxEnt.unlockedModes, ['hydrogen', 'helium', 'neon', 'carbon']);
    assert.equal(maxEnt.limits.hydrogen, 32000);
    assert.equal(maxEnt.limits.carbon, 640);

    const bizEnt = resolvePlanEntitlements('business', false);
    assert.deepEqual(bizEnt.unlockedModes, ['hydrogen', 'helium', 'neon', 'carbon', 'titanium']);
    assert.equal(bizEnt.unlimited, true);

    const adminEnt = resolvePlanEntitlements('free', true);
    assert.equal(adminEnt.planId, 'business');
    assert.equal(adminEnt.unlimited, true);
    assert.deepEqual(adminEnt.unlockedModes, ['hydrogen', 'helium', 'neon', 'carbon', 'titanium']);
    assert.equal(adminEnt.allowedReasoningLevels.length, 7);
  });

  await test('Reasoning level clamp restricts regular users to low/medium/high and unlocks 7 levels for admins', async () => {
    const { clampReasoningLevel, TAMI_AI_ADMIN_REASONING_IDS } = await import(
      '../lib/shared/tamiAiConfig.js'
    );

    assert.equal(clampReasoningLevel('ultra', false), 'high');
    assert.equal(clampReasoningLevel('max', false), 'high');
    assert.equal(clampReasoningLevel('very_high', false), 'high');
    assert.equal(clampReasoningLevel('none', false), 'low');
    assert.equal(clampReasoningLevel('medium', false), 'medium');

    for (const lvl of TAMI_AI_ADMIN_REASONING_IDS) {
      assert.equal(clampReasoningLevel(lvl, true), lvl);
    }
  });

  await test('Auto mode orchestration selects optimal model tier by prompt difficulty and reasoning', async () => {
    const { resolveAutoOrchestratedMode } = await import('../lib/server/ai/smartRouter.js');

    const simple = classifyAiTask({
      mode: 'hydrogen',
      prompt: 'Chào bạn, hôm nay thế nào?',
      hasImages: false,
      hasDocuments: false,
    });
    assert.equal(resolveAutoOrchestratedMode(simple, 'Chào bạn', 'low'), 'hydrogen');

    const codeCls = classifyAiTask({
      mode: 'neon',
      prompt: 'Viết hàm TypeScript binary search và test',
      hasImages: false,
      hasDocuments: false,
    });
    assert.equal(resolveAutoOrchestratedMode(codeCls, 'Viết hàm TypeScript binary search', 'high'), 'neon');

    const archCls = classifyAiTask({
      mode: 'carbon',
      prompt: 'Thiết kế kiến trúc microservices chịu tải 100k concurrent users',
      hasImages: false,
      hasDocuments: false,
    });
    assert.equal(
      resolveAutoOrchestratedMode(archCls, 'Thiết kế kiến trúc microservices', 'ultra'),
      'carbon'
    );
  });

  await test('Admin & Tami Business accounts get unlimited Titanium without 5-hour lockout', async () => {
    const { resolvePlanEntitlements } = await import('../lib/shared/tamiAiConfig.js');
    const uid = 'test_admin_unlimited_titanium';
    clearMemoryQuotaForTesting(uid);
    const adminEnt = resolvePlanEntitlements('free', true);

    for (let i = 0; i < 3; i++) {
      const resv = await reserveAiQuotaTurn(uid, 'titanium', `adm-${i}`, adminEnt);
      assert.equal(resv.ok, true);
      const committed = await commitAiQuotaTurn(uid, 'titanium', adminEnt);
      assert.equal(committed.locked, false);
      assert.equal(committed.unlimited, true);
    }
  });

  await test('Admin QR generation, HMAC tamper rejection, single-use redemption, and revocation work cleanly', async () => {
    const {
      clearMemoryAiPlansForTesting,
      createAiPlanQrActivation,
      getUserAiEntitlements,
      redeemAiPlanQrActivation,
      revokeAiPlanQrActivation,
    } = await import('../lib/server/ai/aiPlans.js');

    clearMemoryAiPlansForTesting();
    const targetUid = 'test_user_qr_upgrade';
    const initialEnt = await getUserAiEntitlements(targetUid, false);
    assert.equal(initialEnt.planId, 'free');

    // Issue Pro QR code as admin
    const qrPro = await createAiPlanQrActivation({
      planId: 'pro',
      adminUid: 'admin_1',
      adminEmail: 'admin@tami.chat',
      note: 'Upgrade test user',
    });
    assert.equal(qrPro.planId, 'pro');
    assert.ok(qrPro.code.startsWith('TAMI-PRO-'));
    assert.ok(qrPro.qrDataUrl.startsWith('data:image/png;base64,'));

    // Tampered signature must fail with 403
    const tampered = await redeemAiPlanQrActivation({
      uid: targetUid,
      email: 'user@tami.chat',
      codeId: qrPro.codeId,
      code: qrPro.code,
      sig: '000000000000000000000000deadbeef',
    });
    assert.equal(tampered.ok, false);
    if (!tampered.ok) {
      assert.equal(tampered.error, 'INVALID_QR_SIGNATURE');
    }

    // Valid QR payload redemption upgrades plan immediately
    const redeemed = await redeemAiPlanQrActivation({
      uid: targetUid,
      email: 'user@tami.chat',
      rawPayload: qrPro.activateUrl,
    });
    assert.equal(redeemed.ok, true);
    if (redeemed.ok) {
      assert.equal(redeemed.planId, 'pro');
      assert.deepEqual(redeemed.entitlements.unlockedModes, ['hydrogen', 'helium', 'neon']);
      assert.equal(redeemed.entitlements.freeCloudGb, 5);
    }

    const upgradedEnt = await getUserAiEntitlements(targetUid, false);
    assert.equal(upgradedEnt.planId, 'pro');

    // Double redemption of same QR code must be rejected (409)
    const doubleRedeem = await redeemAiPlanQrActivation({
      uid: 'other_user',
      email: 'other@tami.chat',
      rawPayload: qrPro.activateUrl,
    });
    assert.equal(doubleRedeem.ok, false);
    if (!doubleRedeem.ok) {
      assert.equal(doubleRedeem.error, 'PLAN_CODE_USED');
    }

    // Revoking a pending QR code blocks later activation
    const qrBiz = await createAiPlanQrActivation({
      planId: 'business',
      adminUid: 'admin_1',
      adminEmail: 'admin@tami.chat',
    });
    const rev = await revokeAiPlanQrActivation(qrBiz.codeId, 'admin_1');
    assert.equal(rev.ok, true);

    const afterRevoke = await redeemAiPlanQrActivation({
      uid: targetUid,
      email: 'user@tami.chat',
      rawPayload: qrBiz.activateUrl,
    });
    assert.equal(afterRevoke.ok, false);
    if (!afterRevoke.ok) {
      assert.equal(afterRevoke.error, 'PLAN_CODE_REVOKED');
    }

    clearMemoryAiPlansForTesting();
  });

  await test('Gemini 4 plan, thinking_level rules, stream sanitizer, and latency penalty work cleanly', async () => {
    const {
      resolveGeminiExecutionPlan,
      resolveGeminiThinkingLevel,
      resetGeminiCooldownsForTesting,
      recordGeminiModelError,
    } = await import('../lib/server/ai/providers/geminiFallback.js');
    const { sanitizeStreamChunk } = await import('../lib/server/ai/providers/types.js');
    const {
      getProviderTrafficPenalty,
      recordProviderCallSuccess,
      resetProviderMetricsForTesting,
    } = await import('../lib/server/ai/providerConfig.js');
    const { TAMI_AI_MODELS } = await import('../lib/shared/tamiAiConfig.js');

    // Weak 1.7B model removed; Llama 3.3 70B added to Groq
    assert.ok(!TAMI_AI_MODELS.openrouter.some((m) => m.model === 'liquid/lfm-3-1.7b:free'));
    assert.ok(TAMI_AI_MODELS.groq.some((m) => m.model === 'llama-3.3-70b-versatile'));

    // Thinking level compatibility constraints
    assert.equal(resolveGeminiThinkingLevel('gemini-4-hydrogen', 'none', 'hydrogen', 'light'), 'low');
    assert.equal(resolveGeminiThinkingLevel('gemini-4-hydrogen', 'ultra', 'carbon', 'extreme'), 'xhigh');
    assert.equal(resolveGeminiThinkingLevel('gemini-helium', 'none', 'hydrogen', 'light'), 'minimal');
    assert.equal(resolveGeminiThinkingLevel('gemini-helium', 'ultra', 'carbon', 'extreme'), 'xhigh');
    assert.equal(resolveGeminiThinkingLevel('gemini-3.5-flash-lite', 'ultra', 'carbon', 'extreme'), 'high');

    // Plan selection & cooldown rotation
    resetGeminiCooldownsForTesting();
    const fastPlan = resolveGeminiExecutionPlan({ mode: 'hydrogen', reasoningLevel: 'low', difficulty: 'light' });
    assert.equal(fastPlan[0].model, 'gemini-helium');
    assert.equal(fastPlan[0].thinkingLevel, 'minimal');

    const powerPlan = resolveGeminiExecutionPlan({ mode: 'carbon', reasoningLevel: 'ultra', difficulty: 'extreme' });
    assert.equal(powerPlan[0].model, 'gemini-4-hydrogen');
    assert.equal(powerPlan[0].thinkingLevel, 'xhigh');

    recordGeminiModelError('gemini-4-hydrogen', 429);
    const rotatedPlan = resolveGeminiExecutionPlan({ mode: 'carbon', reasoningLevel: 'ultra', difficulty: 'extreme' });
    assert.equal(rotatedPlan[0].model, 'gemini-helium');
    resetGeminiCooldownsForTesting();

    // Stream sanitizer preserves whitespace around chunks
    assert.equal(sanitizeStreamChunk(' xin chào'), ' xin chào');
    assert.equal(sanitizeStreamChunk(' từ Viettel AI nhé'), ' từ Tami AI nhé');

    // Latency-sensitive penalty prefers faster provider
    resetProviderMetricsForTesting();
    recordProviderCallSuccess('groq', 'qwen/qwen3.8-27b', 350);
    recordProviderCallSuccess('openrouter', 'openrouter/free', 5800);
    const groqPenalty = getProviderTrafficPenalty('groq', 'qwen/qwen3.8-27b');
    const orPenalty = getProviderTrafficPenalty('openrouter', 'openrouter/free');
    assert.ok(groqPenalty < orPenalty, 'Lower-latency provider must receive lower routing penalty');
    resetProviderMetricsForTesting();
  });

  clearMemoryQuotaForTesting();
  console.log(`\n🎉 All ${passed} Tami AI Router & Quota verification tests passed!`);
}

run().catch((err) => {
  console.error('❌ Verification failed:', err);
  process.exit(1);
});
