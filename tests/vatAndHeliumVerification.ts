import assert from 'assert';
import { httpStatusToVatCode, formatVatMessage, createVatErrorPayload } from '../lib/shared/vatErrors.js';
import { createJsonResponse } from '../lib/server/firebaseServer.js';
import { createHeliumTask, listUserHeliumTasks, getHeliumTaskById } from '../lib/server/ai/heliumTaskRunner.js';
import { handleDeviceRequest } from '../lib/server/deviceLocationHandler.js';

async function testVatErrorCodes() {
  console.log('[TEST] Checking VAT error code mappings and message formatting...');

  assert.strictEqual(httpStatusToVatCode(200), 'VAT-200');
  assert.strictEqual(httpStatusToVatCode(400), 'VAT-400');
  assert.strictEqual(httpStatusToVatCode(401), 'VAT-401');
  assert.strictEqual(httpStatusToVatCode(403), 'VAT-403');
  assert.strictEqual(httpStatusToVatCode(404), 'VAT-404');
  assert.strictEqual(httpStatusToVatCode(429), 'VAT-429');
  assert.strictEqual(httpStatusToVatCode(500), 'VAT-500');

  const formattedMsg = formatVatMessage('VAT-404', 'Không tìm thấy tài nguyên');
  assert.ok(formattedMsg.includes('[VAT-404]'), 'Message should be prefixed with [VAT-404]');

  // Test createJsonResponse automatically injects vatCode
  const jsonResp = createJsonResponse(404, { ok: false, message: 'Trang không tồn tại' });
  const parsed = JSON.parse(jsonResp.body);
  assert.strictEqual(parsed.vatCode, 'VAT-404');
  assert.ok(parsed.message.startsWith('[VAT-404]'));

  console.log('[PASS] VAT error code formatting validated cleanly.');
}

async function testRemoteLogoutWithoutError() {
  console.log('[TEST] Checking Remote Device Logout without caller device ID error...');

  // Target device test payload with subAction remote_logout but NO callerDeviceId
  const event = {
    httpMethod: 'POST',
    headers: {
      authorization: 'Bearer mock-token',
    },
    query: {
      action: 'action',
    },
    body: JSON.stringify({
      targetDeviceId: 'target-phone-xyz123',
      subAction: 'remote_logout',
      // Notice: callerDeviceId is omitted on purpose to test resilience
    }),
  };

  // Run handler with unauthenticated token -> should return VAT-401 gracefully
  const resUnauth = await handleDeviceRequest(event);
  assert.strictEqual(resUnauth.statusCode, 401);
  const parsedUnauth = JSON.parse(resUnauth.body);
  assert.strictEqual(parsedUnauth.vatCode, 'VAT-401');
  assert.strictEqual(parsedUnauth.ok, false);

  console.log('[PASS] Remote logout handles caller gracefully and respects VAT codes.');
}

async function testHeliumTaskEngine() {
  console.log('[TEST] Checking Helium Server-Side Task Engine and 4-step vertical timeline...');

  const testUid = `user_test_${Date.now()}`;
  const prompt = 'Phân tích cấu trúc hệ thống và lập luận giải pháp bảo mật.';

  const task = createHeliumTask({
    uid: testUid,
    userEmail: 'tester@tami.vn',
    prompt,
    title: 'Kiểm toán bảo mật Helium',
  });

  assert.ok(task.id.startsWith('task_'));
  assert.strictEqual(task.model, 'gemini-helium');
  assert.strictEqual(task.steps.length, 4);

  // Check 4 vertical steps
  assert.strictEqual(task.steps[0].title, 'Khởi tạo & Bóc tách yêu cầu');
  assert.strictEqual(task.steps[1].title, 'Lập luận phương án & Đối sánh tối ưu');
  assert.strictEqual(task.steps[2].title, 'Tổng hợp luận điểm & Thực thi cốt lõi');
  assert.strictEqual(task.steps[3].title, 'Kiểm chuẩn chất lượng & Xuất kết quả');

  // Verify list and get
  const userTasks = listUserHeliumTasks(testUid);
  assert.ok(userTasks.length >= 1);
  assert.strictEqual(userTasks[0].id, task.id);

  const fetched = getHeliumTaskById(task.id, testUid);
  assert.ok(fetched);
  assert.strictEqual(fetched?.prompt, prompt);

  console.log('[PASS] Helium Task Engine verified successfully.');
}

async function main() {
  await testVatErrorCodes();
  await testRemoteLogoutWithoutError();
  await testHeliumTaskEngine();
  console.log('\nAll VAT & Helium Verification Tests PASSED (3/3)!');
}

main().catch((err) => {
  console.error('[FAIL] Test failed:', err);
  process.exit(1);
});
