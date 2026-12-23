import assert from 'node:assert/strict';
import {
  buildVietQrBankAppLink,
  parseUniversalQr,
  parseVietQrPayload,
  sanitizeHttpUrl,
} from '../src/lib/qr/universalQrParser';

// Helper to construct valid EMVCo TLV strings
function tlv(tag: string, value: string): string {
  const len = String(value.length).padStart(2, '0');
  return `${tag}${len}${value}`;
}

let passed = 0;
let failed = 0;

function runTest(name: string, fn: () => void) {
  try {
    fn();
    console.log(`[PASS] ${name}`);
    passed += 1;
  } catch (err: any) {
    console.error(`[FAIL] ${name}:`, err?.message || err);
    failed += 1;
  }
}

// 1. VietQR EMVCo Bank Transfer Parsing + Bank Deep Link Generation
runTest('VietQR EMVCo bank payload parses bank BIN, STK, VND amount, memo, and builds bank app URL', () => {
  const napasBen = tlv('00', '970436') + tlv('01', '0123456789');
  const tag38 = tlv('00', 'A000000727') + tlv('01', napasBen) + tlv('02', 'QRIBFTTA');
  const tag62 = tlv('08', 'Tra tien cafe');
  const sampleVietQr =
    tlv('00', '01') +
    tlv('01', '12') +
    tlv('38', tag38) +
    tlv('53', '704') +
    tlv('54', '150000') +
    tlv('58', 'VN') +
    tlv('59', 'NGUYEN VAN A') +
    tlv('62', tag62) +
    '6304ABCD';

  const bank = parseVietQrPayload(sampleVietQr);
  assert.ok(bank, 'Expected VietQR to parse');
  assert.equal(bank.bankBin, '970436');
  assert.equal(bank.bankInfo?.shortName, 'Vietcombank');
  assert.equal(bank.accountNumber, '0123456789');
  assert.equal(bank.amount, '150000');
  assert.equal(bank.amountFormatted, '150.000 đ');
  assert.equal(bank.description, 'Tra tien cafe');
  assert.equal(bank.accountName, 'NGUYEN VAN A');
  assert.equal(bank.isDynamic, true);

  const universal = parseUniversalQr(sampleVietQr);
  assert.equal(universal.kind, 'vietqr');

  const deepLink = buildVietQrBankAppLink(bank, 'mb');
  assert.equal(
    deepLink,
    'https://dl.vietqr.io/pay?app=mb&ba=0123456789%40970436&am=150000&tn=Tra+tien+cafe&bn=NGUYEN+VAN+A'
  );
});

import { buildQrLoginUrl } from '../src/lib/auth/qrLoginClient';

// 2. TamiID QR Login Detection
runTest('TamiID QR Login URL resolves to tami_login with sessionId', () => {
  const sid = 'qr_TamiLoginSession_991122aabbcc';
  const url = buildQrLoginUrl(sid);
  const parsed = parseUniversalQr(url);
  assert.equal(parsed.kind, 'tami_login');
  if (parsed.kind === 'tami_login') {
    assert.equal(parsed.sessionId, sid);
  }
});

// 3. Tami Profile / Friend Finder QR Detection
runTest('Personal Profile URL and @username handles resolve to tami_profile', () => {
  const byUid = parseUniversalQr('https://tamichat.vn/#/profile?uid=uid_buihong_2026');
  assert.equal(byUid.kind, 'tami_profile');
  if (byUid.kind === 'tami_profile') {
    assert.equal(byUid.uid, 'uid_buihong_2026');
  }

  const byHandle = parseUniversalQr('@buihong.tami');
  assert.equal(byHandle.kind, 'tami_profile');
  if (byHandle.kind === 'tami_profile') {
    assert.equal(byHandle.username, 'buihong.tami');
  }

  const byDeepLink = parseUniversalQr('tami://profile?username=minhanh_99');
  assert.equal(byDeepLink.kind, 'tami_profile');
  if (byDeepLink.kind === 'tami_profile') {
    assert.equal(byDeepLink.username, 'minhanh_99');
  }
});

// 4. Websites & XSS URL Sanitization
runTest('Any valid website resolves to url while dangerous javascript/data URIs are neutralized', () => {
  const web = parseUniversalQr('https://temchonggia.nxbgd.vn/2130389295971077');
  assert.equal(web.kind, 'url');
  if (web.kind === 'url') {
    assert.equal(web.hostname, 'temchonggia.nxbgd.vn');
    assert.equal(web.safeUrl, 'https://temchonggia.nxbgd.vn/2130389295971077');
  }

  const bareDomain = parseUniversalQr('tamichat.vn/guide');
  assert.equal(bareDomain.kind, 'url');

  assert.equal(sanitizeHttpUrl('javascript:alert(1)'), null);
  assert.equal(sanitizeHttpUrl('data:text/html,<script>alert(1)</script>'), null);
  const xssPayload = parseUniversalQr('javascript:alert(document.cookie)');
  assert.equal(xssPayload.kind, 'text');
});

// 5. Wi-Fi & Contact QR Parsing
runTest('Wi-Fi, phone, email, and plain text payloads classify cleanly', () => {
  const wifi = parseUniversalQr('WIFI:T:WPA;S:TamiOffice_5G;P:MatKhau123;;');
  assert.equal(wifi.kind, 'wifi');
  if (wifi.kind === 'wifi') {
    assert.equal(wifi.wifi.ssid, 'TamiOffice_5G');
    assert.equal(wifi.wifi.password, 'MatKhau123');
    assert.equal(wifi.wifi.encryption, 'WPA');
  }

  const phone = parseUniversalQr('tel:+84901234567');
  assert.equal(phone.kind, 'contact');

  const email = parseUniversalQr('mailto:hello@tamichat.vn');
  assert.equal(email.kind, 'contact');
});

console.log(`Universal QR Test Summary: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
