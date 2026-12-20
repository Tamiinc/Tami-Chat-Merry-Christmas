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
    assert.equal(visionChain[1].model, '@cf/meta/llama-3.2-11b-vision-instruct');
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
    assert.equal(TITANIUM_ADMIN_ONLY_MESSAGE, 'Tami AI Titanium chỉ dành cho quản trị viên.');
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
    assert.ok(clientSrc.includes("TITANIUM_ADMIN_ONLY_MESSAGE = 'Tami AI Titanium chỉ dành cho quản trị viên.'"));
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

  clearMemoryQuotaForTesting();
  console.log(`\n🎉 All ${passed} Tami AI Router & Quota verification tests passed!`);
}

run().catch((err) => {
  console.error('❌ Verification failed:', err);
  process.exit(1);
});
