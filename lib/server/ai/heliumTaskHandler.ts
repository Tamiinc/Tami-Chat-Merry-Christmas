import type { Request, Response } from 'express';
import {
  createHeliumTask,
  listUserHeliumTasks,
  getHeliumTaskById,
  deleteHeliumTask,
  type HeliumServerTask,
} from './heliumTaskRunner.js';
import { verifyFirebaseIdToken, createJsonResponse } from '../firebaseServer.js';
import { httpStatusToVatCode } from '../../shared/vatErrors.js';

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
      // Token expired or invalid, fallback to client id header if present
    }
  }

  // Support client-supplied UID header or query for guest / unauthenticated sessions
  const uidHeader = (req.headers['x-user-id'] || req.query.uid) as string | undefined;
  if (uidHeader && typeof uidHeader === 'string' && uidHeader.trim().length > 0) {
    return { uid: uidHeader.trim() };
  }

  // Default guest session so ALL users (free, pro, unauthenticated) can run tasks
  return { uid: 'guest-account' };
}

export async function handleHeliumTasksRequest(req: Request, res: Response): Promise<void> {
  const method = req.method.toUpperCase();
  const urlPath = req.path || '';
  const user = await resolveUserFromRequest(req);

  // Extract ID if URL has format /api/ai/tasks/:id or Vercel rewrite query ?taskId=:id
  const pathParts = urlPath.split('/').filter(Boolean);
  const tasksIndex = pathParts.indexOf('tasks');
  const queryTaskId = Array.isArray(req.query?.taskId)
    ? String(req.query.taskId[0] || '')
    : typeof req.query?.taskId === 'string'
      ? req.query.taskId
      : undefined;
  const taskId =
    (tasksIndex !== -1 && pathParts[tasksIndex + 1] ? pathParts[tasksIndex + 1] : undefined) ||
    queryTaskId ||
    undefined;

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
            message: `Không tìm thấy tác vụ [${taskId}].`,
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

      // List all tasks for this user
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
      const body = req.body || {};
      const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : '';
      const title = typeof body.title === 'string' ? body.title.trim() : undefined;

      if (!prompt) {
        const resp = createJsonResponse(400, {
          ok: false,
          vatCode: 'VAT-400',
          error: 'EMPTY_TASK_PROMPT',
          message: 'Nội dung tác vụ không được để trống.',
        });
        res.status(resp.statusCode).send(resp.body);
        return;
      }

      const newTask = createHeliumTask({
        uid: user.uid,
        userEmail: user.email,
        prompt,
        title,
      });

      const resp = createJsonResponse(200, {
        ok: true,
        vatCode: 'VAT-200',
        task: newTask,
        message: 'Tác vụ Helium đã được khởi tạo và đang thực thi ngầm trên máy chủ Tami.',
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
          message: 'Vui lòng cung cấp mã tác vụ cần xóa.',
        });
        res.status(resp.statusCode).send(resp.body);
        return;
      }

      const deleted = deleteHeliumTask(taskId, user.uid);
      const resp = createJsonResponse(200, {
        ok: true,
        vatCode: 'VAT-200',
        deleted,
        message: 'Đã xóa tác vụ thành công.',
      });
      res.status(resp.statusCode).send(resp.body);
      return;
    }

    // Unsupported method
    const resp = createJsonResponse(405, {
      ok: false,
      vatCode: 'VAT-405',
      error: 'METHOD_NOT_ALLOWED',
      message: `Phương thức ${method} không được hỗ trợ.`,
    });
    res.status(resp.statusCode).send(resp.body);
  } catch (err: any) {
    const resp = createJsonResponse(500, {
      ok: false,
      vatCode: 'VAT-500',
      error: 'HELIUM_TASK_HANDLER_ERROR',
      message: err?.message || 'Lỗi xử lý tác vụ trên máy chủ.',
    });
    res.status(resp.statusCode).send(resp.body);
  }
}
