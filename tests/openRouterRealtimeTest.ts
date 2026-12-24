import assert from 'assert';
import type { IncomingMessage } from 'http';
import {
  buildOpenRouterSessionUpdatePayload,
  GEMINI_LIVE_INPUT_SAMPLE_RATE,
  GEMINI_LIVE_MODEL,
  GEMINI_LIVE_OUTPUT_SAMPLE_RATE,
  OPENROUTER_REALTIME_DEFAULT_URL,
} from '../lib/shared/geminiLiveRealtime.js';
import {
  buildUpstreamOpenRouterUrl,
  consumeRealtimeTicket,
  isAllowedUpgradeOrigin,
  issueRealtimeTicket,
} from '../lib/server/ai/openRouterRealtimeProxy.js';
import {
  base64Pcm16ToFloat32,
  downsampleFloat32ToInt16,
  int16BufferToBase64,
} from '../src/hooks/useGeminiLiveRealtime.js';

function runTests() {
  let passed = 0;

  // 1. Upstream URL builder
  const upstreamUrl = buildUpstreamOpenRouterUrl(OPENROUTER_REALTIME_DEFAULT_URL, GEMINI_LIVE_MODEL);
  assert.strictEqual(
    upstreamUrl,
    'wss://openrouter.ai/api/alpha/realtime?model=google%2Fgemini-4-live'
  );
  passed++;

  // 2. Session update payload shape (fast mode, server_vad, pcm16, Vietnamese instructions)
  const payload = buildOpenRouterSessionUpdatePayload({
    voice: 'Kore',
    firstName: 'Hiệp',
  }) as {
    type: string;
    session: Record<string, any>;
  };
  assert.strictEqual(payload.type, 'session.update');
  assert.strictEqual(payload.session.voice, 'Kore');
  assert.strictEqual(payload.session.input_audio_format, 'pcm16');
  assert.strictEqual(payload.session.output_audio_format, 'pcm16');
  assert.strictEqual(payload.session.turn_detection.type, 'server_vad');
  assert.strictEqual(payload.session.turn_detection.interrupt_response, true);
  assert.strictEqual(payload.session.audio.input.format.rate, GEMINI_LIVE_INPUT_SAMPLE_RATE);
  assert.strictEqual(payload.session.audio.output.format.rate, GEMINI_LIVE_OUTPUT_SAMPLE_RATE);
  assert.strictEqual(payload.session.thinking_level, undefined);
  assert.ok(String(payload.session.instructions).includes('Hiệp'));
  passed++;

  // 3. Unknown voice falls back to safe preset default
  const fallbackPayload = buildOpenRouterSessionUpdatePayload({ voice: 'malicious_voice' }) as {
    session: Record<string, any>;
  };
  assert.strictEqual(fallbackPayload.session.voice, 'Leda');
  passed++;

  // 4. Single-use ticket lifecycle
  const { ticket, expiresAtMs } = issueRealtimeTicket({
    uid: 'user_123',
    voice: 'Zephyr',
    firstName: 'Minh',
  });
  assert.ok(ticket.length >= 24);
  assert.ok(expiresAtMs > Date.now());
  const firstUse = consumeRealtimeTicket(ticket);
  assert.ok(firstUse);
  assert.strictEqual(firstUse.uid, 'user_123');
  assert.strictEqual(firstUse.voice, 'Zephyr');
  // Reusing the same ticket MUST fail
  assert.strictEqual(consumeRealtimeTicket(ticket), null);
  assert.strictEqual(consumeRealtimeTicket('short'), null);
  passed++;

  // 5. Origin validation blocks cross-site WebSocket hijacking
  const sameOriginReq = {
    headers: { origin: 'https://tami-chat.app', host: 'tami-chat.app' },
  } as unknown as IncomingMessage;
  assert.strictEqual(isAllowedUpgradeOrigin(sameOriginReq), true);

  const forwardedReq = {
    headers: {
      origin: 'https://preview.run.app',
      host: '0.0.0.0:3000',
      'x-forwarded-host': 'preview.run.app',
    },
  } as unknown as IncomingMessage;
  assert.strictEqual(isAllowedUpgradeOrigin(forwardedReq), true);

  const evilOriginReq = {
    headers: { origin: 'https://evil-attacker.example', host: 'tami-chat.app' },
  } as unknown as IncomingMessage;
  assert.strictEqual(isAllowedUpgradeOrigin(evilOriginReq), false);
  passed++;

  // 6. PCM16 downsampling (48kHz -> 16kHz) and base64 round-trip
  const input48k = new Float32Array(480); // 10ms at 48kHz
  for (let i = 0; i < input48k.length; i++) {
    input48k[i] = Math.sin((2 * Math.PI * 440 * i) / 48000) * 0.5;
  }
  const { buffer, rms } = downsampleFloat32ToInt16(input48k, 48000, 16000);
  assert.strictEqual(buffer.byteLength, 160 * 2); // 160 samples * 2 bytes
  assert.ok(rms > 0.3 && rms < 0.4);

  const b64 = int16BufferToBase64(buffer);
  const decoded = base64Pcm16ToFloat32(b64);
  assert.strictEqual(decoded.samples.length, 160);
  assert.ok(Math.abs(decoded.rms - rms) < 0.01);
  passed++;

  console.log(`✅ openRouterRealtimeTest: ${passed}/${passed} checks passed`);
}

runTests();
