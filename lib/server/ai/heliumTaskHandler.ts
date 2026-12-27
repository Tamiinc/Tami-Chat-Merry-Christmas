import type { Request, Response } from 'express';
import {
  createHeliumTask,
  createHeliumTaskAndWait,
  listUserHeliumTasks,
  getHeliumTaskById,
  deleteHeliumTask,
} from './heliumTaskRunner.js';
import {
  verifyFirebaseIdToken,
  createJsonResponse,
  createRequestId,
  mapCaughtServerError,
  safeParseJsonObject,
} from '../firebaseServer.js';

const isServerlessEnv = Boolean(
  process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME
);

async function resolveUserFromRequest(req: Request): Promise<{ uid: string; email?: string }> {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    try {
      const verified = await verifyFirebaseIdToken(token);
      if (verified?.uid) {
        return { uid: verified.uid, email: verified.email };
      }
    } catch {
      // Fallback to client id header if token expired or guest
    }
  }

  const rawUid = req.headers['x-user-id'] || req.query?.uid;
  const uidHeader = Array.isArray(rawUid) ? rawUid[0] : rawUid;
  if (uidHeader && typeof uidHeader === 'string' && uidHeader.trim().length > 0) {
    return { uid: uidHeader.trim() };
  }

  return { uid: 'guest-account' };
}

function extractTaskIdFromRequest(req: Request): string | undefined {
  const rawQueryId = req.query?.id;
  const qId = Array.isArray(rawQueryId) ? rawQueryId[0] : rawQueryId;
  if (typeof qId === 'string' && qId.trim().length > 0) {
    return qId.trim();
  }
  const urlPath = (req.path || req.url || '').split('?')[0] || '';
  const pathParts = urlPath.split('/').filter(Boolean);
  const tasksIndex = pathParts.indexOf('tasks');
  if (tasksIndex !== -1 && pathParts[tasksIndex + 1]) {
    return pathParts[tasksIndex + 1];
  }
  return undefined;
}

export async function handleHeliumTasksRequest(req: Request, res: Response): Promise<void> {
  const method = (req.method || 'GET').toUpperCase();
  const user = await resolveUserFromRequest(req);
  const taskId = extractTaskIdFromRequest(req);

  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');

  try {
    if (method === 'GET') {
      if (taskId) {
        const task = getHeliumTaskById(taskId);
        if (!task) {
          const resp = createJsonResponse(404, {
            ok: false,
            vatCode: 'VAT-404',
            error: 'TASK_NOT_FOUND',
            message: `Không tìm thấy nhiệm vụ [${taskId}].`,
          });
          res.status(resp.statusCode).send(resp.body);
          return;
        }
        const resp = createJsonResponse(200, {
          ok: true,
          vatCode: 'VAT-200',
          task,
        });
        res.status(resp.statusCode).send(resp.body);
        return;
      }

      const tasks = listUserHeliumTasks(user.uid);
      const resp = createJsonResponse(200, {
        ok: true,
        vatCode: 'VAT-200',
        tasks,
      });
      res.status(resp.statusCode).send(resp.body);
      return;
    }

    if (method === 'POST') {
      const body = safeParseJsonObject(req.body);
      const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : '';
      const title = typeof body.title === 'string' ? body.title.trim() : undefined;
      const memoryContext =
        typeof body.memoryContext === 'string' ? body.memoryContext.trim().slice(0, 1200) : undefined;

      if (!prompt) {
        const resp = createJsonResponse(400, {
          ok: false,
          vatCode: 'VAT-400',
          error: 'EMPTY_TASK_PROMPT',
          message: 'Nội dung nhiệm vụ không được để trống.',
        });
        res.status(resp.statusCode).send(resp.body);
        return;
      }

      // Run synchronously on Vercel serverless so the function does not freeze mid-task
      const wantsSync = isServerlessEnv || body.sync === true || req.query?.sync === '1';
      const task = wantsSync
        ? await createHeliumTaskAndWait({
            uid: user.uid,
            userEmail: user.email,
            prompt,
            title,
            memoryContext,
          })
        : createHeliumTask({
            uid: user.uid,
            userEmail: user.email,
            prompt,
            title,
            memoryContext,
          });

      const resp = createJsonResponse(200, {
        ok: task.status !== 'failed',
        vatCode: task.status === 'failed' ? 'VAT-TASK-500' : 'VAT-200',
        task,
        message:
          task.status === 'failed'
            ? task.error || 'Không thể xử lý nhiệm vụ lúc này.'
            : task.status === 'completed'
              ? 'Nhiệm vụ đã hoàn tất.'
              : 'Nhiệm vụ đã được khởi tạo và đang thực thi.',
      });
      res.status(resp.statusCode).send(resp.body);
      return;
    }

    if (method === 'DELETE') {
      if (!taskId) {
        const resp = createJsonResponse(400, {
          ok: false,
          vatCode: 'VAT-400',
          error: 'TASK_ID_REQUIRED',
          message: 'Vui lòng cung cấp mã nhiệm vụ cần xóa.',
        });
        res.status(resp.statusCode).send(resp.body);
        return;
      }

      const deleted = deleteHeliumTask(taskId, user.uid);
      const resp = createJsonResponse(200, {
        ok: true,
        vatCode: 'VAT-200',
        deleted,
        message: 'Đã xóa nhiệm vụ thành công.',
      });
      res.status(resp.statusCode).send(resp.body);
      return;
    }

    const resp = createJsonResponse(405, {
      ok: false,
      vatCode: 'VAT-405',
      error: 'METHOD_NOT_ALLOWED',
      message: `Phương thức ${method} không được hỗ trợ.`,
    });
    res.status(resp.statusCode).send(resp.body);
  } catch (err: unknown) {
    const resp = mapCaughtServerError(err, {
      requestId: createRequestId(),
      event: 'helium_task_handler_error',
      defaultError: 'HELIUM_TASK_HANDLER_ERROR',
      defaultMessage: 'Lỗi xử lý nhiệm vụ trên máy chủ.',
    });
    res.status(resp.statusCode).send(resp.body);
  }
}
