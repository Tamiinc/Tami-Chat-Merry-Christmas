import type { Request, Response } from 'express';
import {
  clearGithubSession,
  consumeOAuthStateChallenge,
  createOAuthStateChallenge,
  getAppUrl,
  getGithubRedirectUri,
  getGithubSessionFromRequest,
  isAllowedRequestOrigin,
  renderOAuthCallbackHtml,
  setGithubSessionCookie,
} from '../oauthHelpers.js';

const GITHUB_USER_AGENT = 'Tami-AI-Workspace';

export function mapGithubApiError(status: number, rawMessage?: string): string {
  const lower = (rawMessage || '').toLowerCase();
  if (status === 401) {
    return 'Phiên đăng nhập GitHub đã hết hạn. Vui lòng kết nối lại GitHub trong Quản lý Plugin.';
  }
  if (status === 403) {
    if (lower.includes('rate limit') || lower.includes('abuse')) {
      return 'GitHub đang tạm giới hạn lượt truy cập API. Vui lòng đợi ít phút rồi thử lại.';
    }
    return 'Tài khoản GitHub không có quyền ghi vào repository này hoặc chưa cấp quyền repo.';
  }
  if (status === 404) {
    return 'Không tìm thấy repository, nhánh hoặc đường dẫn tệp trên GitHub.';
  }
  if (status === 409) {
    return 'Tệp trên GitHub vừa có thay đổi xung đột. Vui lòng thử đọc lại tệp và xác nhận lại.';
  }
  if (status === 422) {
    return 'Thông tin tạo/cập nhật tệp GitHub chưa hợp lệ (kiểm tra lại tên nhánh hoặc đường dẫn).';
  }
  if (status >= 500) {
    return 'GitHub đang gặp sự cố tạm thời. Vui lòng thử lại sau.';
  }
  return rawMessage
    ? `Lỗi GitHub API: ${rawMessage}`
    : 'Không thể kết nối tới GitHub lúc này.';
}

export function handleGithubAuthUrl(req: Request, res: Response) {
  const clientId = (process.env['GITHUB_CLIENT_ID'] || '').trim();
  const clientSecret = (process.env['GITHUB_CLIENT_SECRET'] || '').trim();
  const redirectUri = getGithubRedirectUri();

  if (!clientId || !clientSecret) {
    return res.status(503).json({
      ok: false,
      code: 'GITHUB_OAUTH_NOT_CONFIGURED',
      error:
        'Chức năng GitHub chưa được cấu hình Client ID / Client Secret. Hãy làm theo hướng dẫn cài đặt GitHub OAuth.',
    });
  }

  if (!redirectUri) {
    return res.status(503).json({
      ok: false,
      code: 'APP_URL_MISSING',
      error: 'Thiếu cấu hình APP_URL trên máy chủ để tạo liên kết đăng nhập GitHub.',
    });
  }

  const state = createOAuthStateChallenge(res);
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    scope: 'repo',
    state,
  });

  const url = `https://github.com/login/oauth/authorize?${params.toString()}`;
  return res.json({ ok: true, url });
}

export async function handleGithubAuthCallback(req: Request, res: Response) {
  const code = typeof req.query.code === 'string' ? req.query.code.trim() : '';
  const state = typeof req.query.state === 'string' ? req.query.state.trim() : '';
  const oauthError = typeof req.query.error === 'string' ? req.query.error.trim() : '';

  if (oauthError) {
    return res.status(200).type('html').send(
      renderOAuthCallbackHtml({
        ok: false,
        errorMessage:
          oauthError === 'access_denied'
            ? 'Bạn đã từ chối cấp quyền truy cập GitHub.'
            : `GitHub từ chối đăng nhập (${oauthError}).`,
      })
    );
  }

  if (!code || !consumeOAuthStateChallenge(req, res, state)) {
    return res.status(200).type('html').send(
      renderOAuthCallbackHtml({
        ok: false,
        errorMessage: 'Phiên xác thực không hợp lệ hoặc đã hết hạn. Vui lòng thử kết nối lại.',
      })
    );
  }

  const clientId = (process.env['GITHUB_CLIENT_ID'] || '').trim();
  const clientSecret = (process.env['GITHUB_CLIENT_SECRET'] || '').trim();
  const redirectUri = getGithubRedirectUri();

  if (!clientId || !clientSecret || !redirectUri) {
    return res.status(200).type('html').send(
      renderOAuthCallbackHtml({
        ok: false,
        errorMessage: 'Thiếu cấu hình GitHub OAuth trên máy chủ.',
      })
    );
  }

  try {
    const tokenRes = await fetch('https://github.com/login/oauth/access_token', {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        'User-Agent': GITHUB_USER_AGENT,
      },
      body: JSON.stringify({
        client_id: clientId,
        client_secret: clientSecret,
        code,
        redirect_uri: redirectUri,
      }),
    });

    const tokenJson = (await tokenRes.json().catch(() => ({}))) as {
      access_token?: string;
      error?: string;
      error_description?: string;
    };

    if (!tokenRes.ok || !tokenJson.access_token) {
      return res.status(200).type('html').send(
        renderOAuthCallbackHtml({
          ok: false,
          errorMessage:
            tokenJson.error_description || 'Không thể đổi mã xác thực lấy token GitHub.',
        })
      );
    }

    let login: string | undefined;
    let avatarUrl: string | undefined;
    let name: string | undefined;

    try {
      const userRes = await fetch('https://api.github.com/user', {
        headers: {
          Authorization: `Bearer ${tokenJson.access_token}`,
          Accept: 'application/vnd.github+json',
          'User-Agent': GITHUB_USER_AGENT,
        },
      });
      if (userRes.ok) {
        const userJson = (await userRes.json().catch(() => ({}))) as {
          login?: string;
          avatar_url?: string;
          name?: string;
        };
        login = userJson.login;
        avatarUrl = userJson.avatar_url;
        name = userJson.name;
      }
    } catch {
      // Optional user profile fetch; session still valid
    }

    setGithubSessionCookie(res, {
      accessToken: tokenJson.access_token,
      login,
      avatarUrl,
      name,
    });

    return res.status(200).type('html').send(renderOAuthCallbackHtml({ ok: true }));
  } catch {
    return res.status(200).type('html').send(
      renderOAuthCallbackHtml({
        ok: false,
        errorMessage: 'Không thể kết nối máy chủ GitHub để hoàn tất đăng nhập.',
      })
    );
  }
}

export function handleGithubAuthStatus(req: Request, res: Response) {
  const configured = Boolean(
    (process.env['GITHUB_CLIENT_ID'] || '').trim() &&
      (process.env['GITHUB_CLIENT_SECRET'] || '').trim() &&
      getAppUrl()
  );
  const session = getGithubSessionFromRequest(req);

  return res.json({
    ok: true,
    configured,
    connected: Boolean(session),
    user: session
      ? {
          login: session.login || 'GitHub User',
          name: session.name || session.login || 'GitHub User',
          avatarUrl: session.avatarUrl || '',
        }
      : null,
  });
}

export function handleGithubAuthLogout(req: Request, res: Response) {
  if (!isAllowedRequestOrigin(req)) {
    return res.status(403).json({
      ok: false,
      error: 'Yêu cầu không hợp lệ do nguồn gốc không khớp.',
    });
  }
  clearGithubSession(req, res);
  return res.json({ ok: true });
}

export async function listGithubReposWithToken(accessToken: string) {
  const ghRes = await fetch(
    'https://api.github.com/user/repos?sort=updated&per_page=25&affiliation=owner,collaborator',
    {
      headers: {
        Authorization: `Bearer ${accessToken}`,
        Accept: 'application/vnd.github+json',
        'User-Agent': GITHUB_USER_AGENT,
      },
    }
  );
  const data = await ghRes.json().catch(() => ({}));
  if (!ghRes.ok) {
    return {
      ok: false as const,
      status: ghRes.status,
      error: mapGithubApiError(ghRes.status, (data as any)?.message),
    };
  }
  const repos = Array.isArray(data)
    ? data.map((r: any) => ({
        fullName: String(r.full_name || ''),
        owner: String(r.owner?.login || ''),
        name: String(r.name || ''),
        private: Boolean(r.private),
        defaultBranch: String(r.default_branch || 'main'),
        htmlUrl: String(r.html_url || ''),
      }))
    : [];
  return { ok: true as const, repos };
}

export async function readGithubFileWithToken(
  accessToken: string,
  params: { owner: string; repo: string; path: string; branch?: string }
) {
  const cleanOwner = encodeURIComponent(params.owner.trim());
  const cleanRepo = encodeURIComponent(params.repo.trim());
  const cleanPath = params.path
    .trim()
    .replace(/^\/+/, '')
    .split('/')
    .map(encodeURIComponent)
    .join('/');
  const qs = params.branch?.trim() ? `?ref=${encodeURIComponent(params.branch.trim())}` : '';
  const url = `https://api.github.com/repos/${cleanOwner}/${cleanRepo}/contents/${cleanPath}${qs}`;

  const ghRes = await fetch(url, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
      Accept: 'application/vnd.github+json',
      'User-Agent': GITHUB_USER_AGENT,
    },
  });
  const data = (await ghRes.json().catch(() => ({}))) as any;
  if (!ghRes.ok) {
    return {
      ok: false as const,
      status: ghRes.status,
      error: mapGithubApiError(ghRes.status, data?.message),
    };
  }
  if (Array.isArray(data)) {
    return {
      ok: true as const,
      kind: 'dir' as const,
      entries: data.map((item: any) => ({
        name: String(item.name || ''),
        path: String(item.path || ''),
        type: String(item.type || 'file'),
      })),
    };
  }
  const content =
    typeof data.content === 'string' && data.encoding === 'base64'
      ? Buffer.from(data.content, 'base64').toString('utf8')
      : '';
  return {
    ok: true as const,
    kind: 'file' as const,
    path: String(data.path || params.path),
    sha: String(data.sha || ''),
    content,
    htmlUrl: String(data.html_url || ''),
  };
}

export async function upsertGithubFileWithToken(
  accessToken: string,
  params: {
    owner: string;
    repo: string;
    path: string;
    content: string;
    message: string;
    branch?: string;
  }
) {
  const cleanOwner = encodeURIComponent(params.owner.trim());
  const cleanRepo = encodeURIComponent(params.repo.trim());
  const cleanPath = params.path
    .trim()
    .replace(/^\/+/, '')
    .split('/')
    .map(encodeURIComponent)
    .join('/');
  const branch = params.branch?.trim() || undefined;
  const baseUrl = `https://api.github.com/repos/${cleanOwner}/${cleanRepo}/contents/${cleanPath}`;

  // Look up existing SHA if file already exists on target branch
  let existingSha: string | undefined;
  try {
    const checkUrl = branch ? `${baseUrl}?ref=${encodeURIComponent(branch)}` : baseUrl;
    const headRes = await fetch(checkUrl, {
      headers: {
        Authorization: `Bearer ${accessToken}`,
        Accept: 'application/vnd.github+json',
        'User-Agent': GITHUB_USER_AGENT,
      },
    });
    if (headRes.ok) {
      const headJson = (await headRes.json().catch(() => ({}))) as any;
      if (headJson && typeof headJson.sha === 'string') {
        existingSha = headJson.sha;
      }
    }
  } catch {
    // Proceed as create
  }

  const bodyPayload: Record<string, unknown> = {
    message: params.message.trim() || `Cập nhật ${params.path} qua Tami AI`,
    content: Buffer.from(params.content ?? '', 'utf8').toString('base64'),
  };
  if (existingSha) bodyPayload.sha = existingSha;
  if (branch) bodyPayload.branch = branch;

  const putRes = await fetch(baseUrl, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      Accept: 'application/vnd.github+json',
      'Content-Type': 'application/json',
      'User-Agent': GITHUB_USER_AGENT,
    },
    body: JSON.stringify(bodyPayload),
  });
  const putJson = (await putRes.json().catch(() => ({}))) as any;
  if (!putRes.ok) {
    return {
      ok: false as const,
      status: putRes.status,
      error: mapGithubApiError(putRes.status, putJson?.message),
    };
  }

  return {
    ok: true as const,
    action: existingSha ? ('updated' as const) : ('created' as const),
    path: String(putJson?.content?.path || params.path),
    htmlUrl: String(putJson?.content?.html_url || putJson?.commit?.html_url || ''),
    commitSha: String(putJson?.commit?.sha || ''),
  };
}

export async function handleGithubReposProxy(req: Request, res: Response) {
  const session = getGithubSessionFromRequest(req);
  if (!session) {
    return res.status(401).json({
      ok: false,
      error: 'Bạn chưa kết nối GitHub. Hãy kết nối GitHub trong Quản lý Plugin.',
    });
  }
  const result = await listGithubReposWithToken(session.accessToken);
  if (!result.ok) {
    if (result.status === 401) clearGithubSession(req, res);
    return res.status(result.status || 502).json({ ok: false, error: result.error });
  }
  return res.json({ ok: true, repos: result.repos });
}

export async function handleGithubFileProxy(req: Request, res: Response) {
  const session = getGithubSessionFromRequest(req);
  if (!session) {
    return res.status(401).json({
      ok: false,
      error: 'Bạn chưa kết nối GitHub. Hãy kết nối GitHub trong Quản lý Plugin.',
    });
  }
  const owner = typeof req.query.owner === 'string' ? req.query.owner : '';
  const repo = typeof req.query.repo === 'string' ? req.query.repo : '';
  const filePath = typeof req.query.path === 'string' ? req.query.path : '';
  const branch = typeof req.query.branch === 'string' ? req.query.branch : undefined;

  if (!owner.trim() || !repo.trim() || !filePath.trim()) {
    return res.status(400).json({
      ok: false,
      error: 'Thiếu thông tin owner, repo hoặc đường dẫn tệp.',
    });
  }

  const result = await readGithubFileWithToken(session.accessToken, {
    owner,
    repo,
    path: filePath,
    branch,
  });
  if (!result.ok) {
    if (result.status === 401) clearGithubSession(req, res);
    return res.status(result.status || 502).json({ ok: false, error: result.error });
  }
  return res.json(result);
}

export async function handleGithubCommitProxy(req: Request, res: Response) {
  if (!isAllowedRequestOrigin(req)) {
    return res.status(403).json({
      ok: false,
      error: 'Yêu cầu ghi tệp GitHub bị từ chối do nguồn gốc không khớp.',
    });
  }
  const session = getGithubSessionFromRequest(req);
  if (!session) {
    return res.status(401).json({
      ok: false,
      error: 'Phiên GitHub đã hết hạn hoặc chưa đăng nhập. Vui lòng kết nối lại GitHub.',
    });
  }

  const body = (req.body || {}) as {
    owner?: string;
    repo?: string;
    path?: string;
    content?: string;
    message?: string;
    branch?: string;
  };

  if (!body.owner?.trim() || !body.repo?.trim() || !body.path?.trim()) {
    return res.status(400).json({
      ok: false,
      error: 'Thiếu thông tin repository (owner/repo) hoặc đường dẫn tệp.',
    });
  }

  const result = await upsertGithubFileWithToken(session.accessToken, {
    owner: body.owner,
    repo: body.repo,
    path: body.path,
    content: typeof body.content === 'string' ? body.content : '',
    message: body.message || `Cập nhật ${body.path} qua Tami AI`,
    branch: body.branch,
  });

  if (!result.ok) {
    if (result.status === 401) clearGithubSession(req, res);
    return res.status(result.status || 502).json({ ok: false, error: result.error });
  }

  return res.json(result);
}
