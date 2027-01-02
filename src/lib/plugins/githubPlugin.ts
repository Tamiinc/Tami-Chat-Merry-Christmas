export interface GithubAuthStatus {
  configured: boolean;
  connected: boolean;
  user: {
    login: string;
    name: string;
    avatarUrl: string;
  } | null;
}

export interface GithubRepoSummary {
  fullName: string;
  owner: string;
  name: string;
  private: boolean;
  defaultBranch: string;
  htmlUrl: string;
}

export async function fetchGithubAuthStatus(): Promise<GithubAuthStatus> {
  try {
    const res = await fetch('/api/auth/github/status', {
      method: 'GET',
      credentials: 'include',
    });
    if (!res.ok) {
      return { configured: false, connected: false, user: null };
    }
    const data = await res.json();
    return {
      configured: Boolean(data?.configured),
      connected: Boolean(data?.connected),
      user: data?.user || null,
    };
  } catch {
    return { configured: false, connected: false, user: null };
  }
}

export async function connectGithubWithPopup(): Promise<
  | { ok: true; status: GithubAuthStatus }
  | { ok: false; error: string; code?: string }
> {
  try {
    const urlRes = await fetch('/api/auth/github/url', {
      method: 'GET',
      credentials: 'include',
    });
    const urlData = await urlRes.json().catch(() => ({}));
    if (!urlRes.ok || !urlData?.url) {
      return {
        ok: false,
        code: urlData?.code,
        error:
          urlData?.error ||
          'GitHub OAuth chưa sẵn sàng. Hãy kiểm tra phần hướng dẫn cấu hình.',
      };
    }

    const popup = window.open(
      urlData.url,
      'tami_github_oauth',
      'width=540,height=680,menubar=no,toolbar=no'
    );
    if (!popup) {
      return {
        ok: false,
        error: 'Trình duyệt đã chặn cửa sổ bật lên. Hãy cho phép popup rồi thử lại.',
      };
    }

    const authOutcome = await new Promise<{ ok: true } | { ok: false; error: string }>(
      (resolve) => {
        let settled = false;

        const finish = (outcome: { ok: true } | { ok: false; error: string }) => {
          if (settled) return;
          settled = true;
          window.removeEventListener('message', onMessage);
          window.clearInterval(pollTimer);
          window.clearTimeout(timeoutTimer);
          resolve(outcome);
        };

        const onMessage = (event: MessageEvent) => {
          if (event.origin !== window.location.origin) return;
          if (event.source !== popup) return;
          const payload = event.data as { type?: string; error?: string } | null;
          if (!payload) return;
          if (payload.type === 'OAUTH_AUTH_SUCCESS') {
            finish({ ok: true });
          } else if (payload.type === 'OAUTH_AUTH_ERROR') {
            finish({
              ok: false,
              error: payload.error || 'Không thể hoàn tất đăng nhập GitHub.',
            });
          }
        };

        const pollTimer = window.setInterval(() => {
          if (popup.closed) {
            finish({ ok: false, error: 'Bạn đã đóng cửa sổ đăng nhập GitHub.' });
          }
        }, 400);

        const timeoutTimer = window.setTimeout(() => {
          finish({ ok: false, error: 'Hết thời gian chờ đăng nhập GitHub.' });
        }, 180_000);

        window.addEventListener('message', onMessage);
      }
    );

    if (!authOutcome.ok) {
      return authOutcome;
    }

    const status = await fetchGithubAuthStatus();
    if (!status.connected) {
      return {
        ok: false,
        error: 'Không tìm thấy phiên đăng nhập GitHub sau khi xác thực.',
      };
    }
    return { ok: true, status };
  } catch {
    return {
      ok: false,
      error: 'Không thể kết nối GitHub lúc này. Vui lòng thử lại sau.',
    };
  }
}

export async function disconnectGithub(): Promise<void> {
  try {
    await fetch('/api/auth/github/logout', {
      method: 'POST',
      credentials: 'include',
    });
  } catch {
    // Ignore logout errors
  }
}

export async function listGithubRepos(): Promise<
  | { ok: true; repos: GithubRepoSummary[] }
  | { ok: false; error: string }
> {
  try {
    const res = await fetch('/api/plugins/github/repos', {
      method: 'GET',
      credentials: 'include',
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data?.ok) {
      return {
        ok: false,
        error: data?.error || 'Không thể tải danh sách repository từ GitHub.',
      };
    }
    return { ok: true, repos: Array.isArray(data.repos) ? data.repos : [] };
  } catch {
    return {
      ok: false,
      error: 'Không thể kết nối tới máy chủ để đọc repository GitHub.',
    };
  }
}

export async function commitGithubFile(params: {
  owner: string;
  repo: string;
  path: string;
  content: string;
  message: string;
  branch?: string;
}): Promise<
  | {
      ok: true;
      action: 'created' | 'updated';
      path: string;
      htmlUrl: string;
      commitSha: string;
    }
  | { ok: false; error: string }
> {
  try {
    const res = await fetch('/api/plugins/github/commit', {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(params),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data?.ok) {
      return {
        ok: false,
        error: data?.error || 'Không thể tạo hoặc cập nhật tệp trên GitHub.',
      };
    }
    return {
      ok: true,
      action: data.action === 'updated' ? 'updated' : 'created',
      path: String(data.path || params.path),
      htmlUrl: String(data.htmlUrl || ''),
      commitSha: String(data.commitSha || ''),
    };
  } catch {
    return {
      ok: false,
      error: 'Không thể gửi yêu cầu lưu tệp GitHub lúc này.',
    };
  }
}
