import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signInWithCustomToken,
  signInWithPopup,
  signOut,
  sendPasswordResetEmail,
  sendEmailVerification,
  updateProfile as updateAuthProfile,
  EmailAuthProvider,
  reauthenticateWithCredential,
  reauthenticateWithPopup,
  updatePassword,
  GoogleAuthProvider,
  GithubAuthProvider,
  type User,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  query,
  where,
  limit,
  serverTimestamp,
} from 'firebase/firestore';
import { auth, db, OperationType, handleFirestoreError } from './config';
import type {
  AccountLifecycleStatus,
  BusinessAdminMember,
  BusinessAdminRole,
  LanguageCode,
  PresencePrivacy,
  ProfileLinkItem,
  ProfileLinkKind,
  ProfileMusicStatus,
  ProfilePrivacySettings,
  UserProfile,
} from '@/src/types/tami';

const USERS_COLLECTION = 'users';
const PUBLIC_PROFILES_COLLECTION = 'public_profiles';

export function sanitizeProfileHttpUrl(raw?: string | null): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 500) return undefined;
  try {
    const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    const parsed = new URL(withProto);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return undefined;
    if (!parsed.hostname || !parsed.hostname.includes('.')) return undefined;
    return parsed.toString();
  } catch {
    return undefined;
  }
}

export function sanitizeProfileLinks(raw: unknown): ProfileLinkItem[] {
  if (!Array.isArray(raw)) return [];
  const validKinds = new Set<ProfileLinkKind>(['website', 'social', 'business', 'other']);
  const out: ProfileLinkItem[] = [];
  for (let i = 0; i < raw.length && out.length < 8; i++) {
    const item = raw[i] as Partial<ProfileLinkItem> | null;
    if (!item || typeof item !== 'object') continue;
    const cleanUrl = sanitizeProfileHttpUrl(item.url);
    if (!cleanUrl) continue;
    const label = String(item.label || cleanUrl.replace(/^https?:\/\//i, '').split('/')[0])
      .trim()
      .slice(0, 60);
    const kind: ProfileLinkKind =
      item.kind && validKinds.has(item.kind) ? item.kind : 'website';
    out.push({
      id: typeof item.id === 'string' && item.id ? item.id.slice(0, 60) : `lnk_${i}_${Date.now()}`,
      label,
      url: cleanUrl,
      kind,
    });
  }
  return out;
}

export function sanitizeProfileLinkItem(raw: unknown): ProfileLinkItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const arr = sanitizeProfileLinks([raw]);
  return arr[0] || null;
}

export function sanitizeBusinessAdmins(raw: unknown): {
  admins: BusinessAdminMember[];
  adminUids: string[];
} {
  if (!Array.isArray(raw)) return { admins: [], adminUids: [] };
  const validRoles = new Set<BusinessAdminRole>(['owner', 'admin', 'editor']);
  const seen = new Set<string>();
  const admins: BusinessAdminMember[] = [];
  for (const item of raw) {
    const row = item as Partial<BusinessAdminMember> | null;
    const uid = typeof row?.uid === 'string' ? row.uid.trim() : '';
    if (!uid || uid.length > 128 || seen.has(uid)) continue;
    seen.add(uid);
    const role: BusinessAdminRole =
      row?.role && validRoles.has(row.role) ? row.role : 'editor';
    admins.push({
      uid,
      role,
      ...(typeof row?.name === 'string' && row.name ? { name: row.name.slice(0, 100) } : {}),
      ...(typeof row?.username === 'string' && row.username
        ? { username: row.username.slice(0, 60) }
        : {}),
      ...(typeof row?.avatarUrl === 'string' && row.avatarUrl ? { avatarUrl: row.avatarUrl } : {}),
      addedAtMs: typeof row?.addedAtMs === 'number' ? row.addedAtMs : Date.now(),
      addedBy: typeof row?.addedBy === 'string' ? row.addedBy : uid,
    });
    if (admins.length >= 25) break;
  }
  return { admins, adminUids: admins.map((a) => a.uid) };
}

function sanitizeMusicMediaUrl(raw?: string | null): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 1000) return undefined;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return undefined;
    if (!parsed.hostname || !parsed.hostname.includes('.')) return undefined;
    return parsed.toString();
  } catch {
    return undefined;
  }
}

function sanitizeMusicStoragePath(raw?: string | null): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 360 || trimmed.includes('..') || trimmed.startsWith('/')) {
    return undefined;
  }
  return trimmed;
}

export function sanitizeMusicStatus(raw: unknown): ProfileMusicStatus | null {
  if (!raw || typeof raw !== 'object') return null;
  const row = raw as Partial<ProfileMusicStatus>;
  const title = typeof row.title === 'string' ? row.title.trim().slice(0, 100) : '';
  if (!title) return null;
  const artist = typeof row.artist === 'string' ? row.artist.trim().slice(0, 80) : '';
  const audioUrl = sanitizeMusicMediaUrl(row.audioUrl);
  const audioStoragePath = sanitizeMusicStoragePath(row.audioStoragePath);
  const coverUrl = sanitizeMusicMediaUrl(row.coverUrl);
  const coverStoragePath = sanitizeMusicStoragePath(row.coverStoragePath);
  const durationSec =
    typeof row.durationSec === 'number' && Number.isFinite(row.durationSec) && row.durationSec > 0
      ? Math.round(row.durationSec)
      : undefined;

  return {
    title,
    ...(artist ? { artist } : {}),
    ...(audioUrl ? { audioUrl } : {}),
    ...(audioStoragePath ? { audioStoragePath } : {}),
    ...(coverUrl ? { coverUrl } : {}),
    ...(coverStoragePath ? { coverStoragePath } : {}),
    ...(durationSec ? { durationSec } : {}),
    updatedAtMs: typeof row.updatedAtMs === 'number' ? row.updatedAtMs : Date.now(),
  };
}

export function sanitizeProfilePrivacy(raw: unknown): ProfilePrivacySettings {
  const row = (raw && typeof raw === 'object' ? raw : {}) as Partial<ProfilePrivacySettings>;
  return {
    showLocation: row.showLocation !== false,
    showHometown: row.showHometown !== false,
    showBirthday: row.showBirthday !== false,
    showWork: row.showWork !== false,
    showEducation: row.showEducation !== false,
    showContact: row.showContact !== false,
    showFriends: row.showFriends !== false,
    showFollowers: row.showFollowers !== false,
    defaultPostPrivacy:
      row.defaultPostPrivacy === 'followers' || row.defaultPostPrivacy === 'private'
        ? row.defaultPostPrivacy
        : 'public',
  };
}

const PROFILE_EXT_FIELDS = [
  'hometown',
  'birthday',
  'work',
  'education',
  'musicStatus',
  'profilePrivacy',
  'protectProfileMedia',
] as const;

function stripLegacyDisallowedProfileKeys(payload: Record<string, any>): Record<string, any> {
  const copy = { ...payload };
  for (const k of PROFILE_EXT_FIELDS) {
    delete copy[k];
  }
  return copy;
}

const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

const githubProvider = new GithubAuthProvider();
githubProvider.addScope('read:user');
githubProvider.addScope('user:email');

// Per-UID locks & pending sign-up metadata to eliminate concurrent profile creation races
// between `signUpWithEmail` / OAuth sign-in and `onAuthStateChanged`.
const inFlightProfileUpserts = new Map<string, Promise<UserProfile>>();
const pendingSignUpProfiles = new Map<string, { name: string; username: string }>();

/**
 * Normalizes text for accent-insensitive, case-insensitive, whitespace-trimmed account search.
 */
export function normalizeSearchText(input: string): string {
  return (input || '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'd')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ');
}

/**
 * Clamps display name to match Firestore rules (`1..100` chars).
 */
export function clampName(raw: string, fallback = 'Thành viên Tami Chat'): string {
  const cleaned = (raw || '').trim().replace(/\s+/g, ' ');
  if (cleaned.length > 0) return cleaned.slice(0, 100);
  return fallback.trim().slice(0, 100) || 'Tami Member';
}

/**
 * Normalizes `@username` consistently across sign-up, login, profile updates, and search (`1..50` chars).
 */
export function normalizeUsername(raw: string, fallback = 'member'): string {
  const cleaned = normalizeSearchText(raw)
    .replace(/^@+/, '')
    .replace(/\s+/g, '')
    .replace(/[^a-z0-9._-]/g, '');
  if (cleaned.length > 0) return cleaned.slice(0, 50);

  const fb = normalizeSearchText(fallback)
    .replace(/^@+/, '')
    .replace(/\s+/g, '')
    .replace(/[^a-z0-9._-]/g, '');
  return (fb || 'member').slice(0, 50);
}

function addPrefixes(set: Set<string>, rawWord: string, maxLen = 24): void {
  const clean = normalizeSearchText(rawWord).replace(/^@+/, '');
  if (!clean) return;
  if (clean.length === 1) {
    set.add(clean);
    return;
  }
  const capped = clean.slice(0, maxLen);
  for (let i = 2; i <= capped.length; i++) {
    set.add(capped.slice(0, i));
  }
}

/**
 * Builds prioritized search tokens ensuring full username, name, words, and email (when opted in)
 * are NEVER truncated before prefix expansion.
 */
export function buildSearchTokens(
  name: string,
  username: string,
  searchableEmail?: string | null
): string[] {
  const tokens = new Set<string>();
  const normName = normalizeSearchText(name);
  const normUser = normalizeUsername(username, '');
  const normEmail = searchableEmail ? normalizeSearchText(searchableEmail) : '';

  // 1. Prioritize exact match tokens first so they are always preserved
  if (normUser) {
    tokens.add(normUser);
  }
  if (normName) {
    tokens.add(normName);
    for (const part of normName.split(' ')) {
      if (part) tokens.add(part);
    }
  }
  if (normEmail) {
    tokens.add(normEmail);
    const localPart = normEmail.split('@')[0];
    if (localPart) tokens.add(localPart);
  }

  // 2. Username prefixes (high priority for `@username` search)
  if (normUser) {
    addPrefixes(tokens, normUser);
  }

  // 3. Name and word prefixes
  if (normName) {
    for (const part of normName.split(' ')) {
      addPrefixes(tokens, part);
    }
    addPrefixes(tokens, normName);
  }

  // 4. Opt-in email local-part prefixes
  if (normEmail) {
    const localPart = normEmail.split('@')[0];
    if (localPart) addPrefixes(tokens, localPart);
  }

  return Array.from(tokens).slice(0, 80);
}

/**
 * Syncs a sanitized, searchable discovery document to `public_profiles/{uid}`.
 * Uses full replacement (`setDoc` without `{ merge: true }`) so any legacy disallowed fields
 * (such as accidental `email` fields) are cleanly purged to satisfy `firestore.rules`.
 */
export async function syncPublicProfileDoc(profile: UserProfile): Promise<void> {
  if (profile.account_status && profile.account_status !== 'active') {
    return;
  }
  const pubRef = doc(db, PUBLIC_PROFILES_COLLECTION, profile.id);
  const existingSnap = await getDoc(pubRef).catch(() => null);
  const existingData = existingSnap?.exists() ? existingSnap.data() : null;
  if (existingData?.account_status && existingData.account_status !== 'active') {
    return;
  }

  const allowEmailSearch = profile.allowEmailSearch !== false;
  const tokenEmail = auth.currentUser?.email?.trim().toLowerCase() || '';
  const profileEmail = (profile.email || '').trim().toLowerCase();
  const searchableEmail =
    allowEmailSearch && tokenEmail && profileEmail === tokenEmail
      ? profileEmail
      : null;
  const displayName = clampName(profile.displayName || profile.name);
  const cleanUsername = normalizeUsername(profile.username, profile.id.slice(0, 8));
  const searchName = normalizeSearchText(displayName);
  const searchUsername = normalizeUsername(cleanUsername, profile.id.slice(0, 8));
  const searchTokens = buildSearchTokens(displayName, searchUsername, searchableEmail);

  const preservedVerification: Record<string, any> = {};
  if (existingData) {
    if (existingData.verificationStatus !== undefined) {
      preservedVerification.verificationStatus = existingData.verificationStatus;
    }
    if (existingData.verificationType !== undefined) {
      preservedVerification.verificationType = existingData.verificationType;
    }
    if (existingData.verifiedAtMs !== undefined) {
      preservedVerification.verifiedAtMs = existingData.verifiedAtMs;
    }
    if (existingData.businessLegalName !== undefined) {
      preservedVerification.businessLegalName = existingData.businessLegalName;
    }
    if (existingData.verificationTokenJti !== undefined) {
      preservedVerification.verificationTokenJti = existingData.verificationTokenJti;
    }
    if (existingData.verificationRequestId !== undefined) {
      preservedVerification.verificationRequestId = existingData.verificationRequestId;
    }
    if (existingData.createdAt !== undefined) {
      preservedVerification.createdAt = existingData.createdAt;
    }
  }

  const cleanWebsite = sanitizeProfileHttpUrl(profile.website) || null;
  const cleanLinks = sanitizeProfileLinks(profile.links);
  const cleanFeaturedLink = sanitizeProfileLinkItem(profile.featuredLink);
  const { admins, adminUids } = sanitizeBusinessAdmins(profile.businessAdmins);
  const resolvedAccountKind =
    profile.accountKind === 'business' ||
    preservedVerification.verificationType === 'business' ||
    profile.verificationType === 'business'
      ? 'business'
      : 'personal';

  const resolvedRoleLabel =
    typeof existingData?.roleLabel === 'string' && existingData.roleLabel
      ? existingData.roleLabel
      : profile.roleLabel || 'Thành viên';
  const resolvedPostsCount =
    typeof existingData?.postsCount === 'number' ? existingData.postsCount : profile.postsCount ?? 0;
  const resolvedFollowersCount =
    typeof existingData?.followersCount === 'number'
      ? existingData.followersCount
      : profile.followersCount ?? 0;
  const resolvedFollowingCount =
    typeof existingData?.followingCount === 'number'
      ? existingData.followingCount
      : profile.followingCount ?? 0;

  const cleanMusicStatus = sanitizeMusicStatus(profile.musicStatus);
  const cleanPrivacy = sanitizeProfilePrivacy(profile.profilePrivacy);

  const publicProfilePayload: Record<string, any> = {
    uid: profile.id,
    account_status: existingData?.account_status || 'active',
    name: displayName,
    displayName,
    username: cleanUsername,
    bio: (profile.bio || '').slice(0, 500),
    location: cleanPrivacy.showLocation !== false ? profile.location || '' : '',
    hometown: cleanPrivacy.showHometown !== false ? (profile.hometown || '').slice(0, 120) : '',
    birthday: cleanPrivacy.showBirthday !== false ? (profile.birthday || '').slice(0, 40) : '',
    work: cleanPrivacy.showWork !== false ? (profile.work || '').slice(0, 140) : '',
    education: cleanPrivacy.showEducation !== false ? (profile.education || '').slice(0, 140) : '',
    musicStatus: cleanMusicStatus,
    profilePrivacy: cleanPrivacy,
    roleLabel: resolvedRoleLabel,
    accountKind: resolvedAccountKind,
    category: (profile.category || '').slice(0, 100),
    website: cleanPrivacy.showContact !== false ? cleanWebsite : null,
    publicContact:
      cleanPrivacy.showContact !== false ? (profile.publicContact || '').slice(0, 120) : '',
    links: cleanLinks,
    pinnedPostId: profile.pinnedPostId || null,
    featuredJournalId: profile.featuredJournalId || null,
    featuredEventId: profile.featuredEventId || null,
    featuredLink: cleanFeaturedLink,
    importantNotice: (profile.importantNotice || '').slice(0, 320),
    businessAdmins: admins,
    businessAdminUids: adminUids,
    avatarUrl: profile.avatarUrl || null,
    coverUrl: profile.coverUrl || null,
    customBackgroundUrl: profile.customBackgroundUrl || null,
    joinedAt: profile.joinedAt || '',
    postsCount: resolvedPostsCount,
    followersCount: resolvedFollowersCount,
    followingCount: resolvedFollowingCount,
    showLastSeen: profile.showLastSeen ?? true,
    presencePrivacy:
      profile.presencePrivacy || (profile.showLastSeen === false ? 'nobody' : 'everyone'),
    showPhoneTo: profile.showPhoneTo || 'nobody',
    publicPhone:
      profile.showPhoneTo && profile.showPhoneTo !== 'nobody' && profile.phone
        ? profile.phone.trim().slice(0, 30)
        : null,
    allowEmailSearch,
    protectProfileMedia: profile.protectProfileMedia !== false,
    searchableEmail,
    searchName,
    searchUsername,
    searchTokens,
    ...preservedVerification,
    publicKeyJwk: profile.publicKeyJwk || null,
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(pubRef, publicProfilePayload);
  } catch (err: any) {
    if (err?.code === 'permission-denied') {
      await setDoc(pubRef, stripLegacyDisallowedProfileKeys(publicProfilePayload));
    } else {
      throw err;
    }
  }
}

/**
 * Maps Firebase Auth error codes to user-friendly messages in Vietnamese and English.
 */
export function getAuthErrorMessage(code: string, language: LanguageCode = 'vi'): string {
  const isVi = language === 'vi';
  const raw = String(code || '').trim();
  const lower = raw.toLowerCase();

  if (
    lower.includes('permission-denied') ||
    lower.includes('permission_denied') ||
    lower.includes('missing or insufficient permissions')
  ) {
    return isVi
      ? 'Chưa có đủ quyền truy cập dữ liệu tài khoản (Firestore). Vui lòng thử lại hoặc kiểm tra Firestore Rules.'
      : 'Insufficient Firestore permissions to access your account profile. Please try again or check Firestore Rules.';
  }

  if (raw.startsWith('{') && raw.includes('"error"')) {
    try {
      const parsed = JSON.parse(raw);
      const inner = String(parsed?.error || '').trim();
      if (inner) {
        const innerLower = inner.toLowerCase();
        if (
          innerLower.includes('permission') ||
          innerLower.includes('insufficient')
        ) {
          return isVi
            ? 'Chưa có đủ quyền truy cập dữ liệu tài khoản (Firestore). Vui lòng thử lại hoặc kiểm tra Firestore Rules.'
            : 'Insufficient Firestore permissions to access your account profile. Please try again or check Firestore Rules.';
        }
        return isVi
          ? `Không thể hoàn tất đăng nhập (${inner.slice(0, 120)}). Vui lòng thử lại.`
          : `Could not complete sign-in (${inner.slice(0, 120)}). Please try again.`;
      }
    } catch {
      // Fall through to generic handling
    }
  }

  switch (raw) {
    case 'auth/invalid-email':
      return isVi ? 'Địa chỉ email không đúng định dạng.' : 'Invalid email address.';
    case 'auth/user-disabled':
      return isVi ? 'Tài khoản này đã bị tạm khóa.' : 'This account has been disabled.';
    case 'auth/user-not-found':
      return isVi ? 'Không tìm thấy tài khoản với email này.' : 'No user found with this email.';
    case 'auth/wrong-password':
    case 'auth/invalid-credential':
      return isVi ? 'Email hoặc mật khẩu không chính xác.' : 'Invalid email or password.';
    case 'auth/email-already-in-use':
      return isVi
        ? 'Email này đã được sử dụng bởi một tài khoản khác.'
        : 'This email is already registered.';
    case 'auth/weak-password':
      return isVi ? 'Mật khẩu quá yếu, cần tối thiểu 6 ký tự.' : 'Password is too weak (min 6 chars).';
    case 'auth/popup-closed-by-user':
      return isVi
        ? 'Cửa sổ đăng nhập đã bị đóng trước khi hoàn tất.'
        : 'Login popup was closed before completion.';
    case 'auth/popup-blocked':
      return isVi
        ? 'Trình duyệt đã chặn cửa sổ bật lên. Vui lòng cấp quyền mở popup.'
        : 'Popup was blocked by your browser.';
    case 'auth/account-exists-with-different-credential':
      return isVi
        ? 'Email này đã được đăng ký bằng phương thức khác (ví dụ Google hoặc Mật khẩu). Hãy đăng nhập bằng phương thức ban đầu để tránh tạo tài khoản trùng.'
        : 'This email is already linked to another sign-in method. Please sign in with your original method.';
    case 'auth/too-many-requests':
      return isVi
        ? 'Quá nhiều yêu cầu. Vui lòng đợi một lát rồi thử lại.'
        : 'Too many attempts. Please wait a moment and try again.';
    case 'auth/operation-not-allowed':
      return isVi
        ? 'Phương thức đăng nhập này chưa được kích hoạt trong Firebase Console.'
        : 'This sign-in provider is not enabled in Firebase Console.';
    case 'auth/unauthorized-domain':
      return isVi
        ? 'Tên miền chưa được thêm vào Authorized Domains trong Firebase Console.'
        : 'This domain is not in the Authorized Domains list in Firebase Console.';
    default: {
      const safeLabel = raw.length > 100 ? `${raw.slice(0, 100)}…` : raw;
      return isVi
        ? safeLabel
          ? `Đã xảy ra lỗi xác thực (${safeLabel}). Vui lòng thử lại.`
          : 'Đã xảy ra lỗi xác thực. Vui lòng thử lại.'
        : safeLabel
          ? `Authentication error (${safeLabel}). Please try again.`
          : 'Authentication error. Please try again.';
    }
  }
}

export async function signInWithEmail(email: string, pass: string): Promise<User> {
  const cred = await signInWithEmailAndPassword(auth, email.trim(), pass);
  return cred.user;
}

export async function resetUserPassword(email: string): Promise<void> {
  await sendPasswordResetEmail(auth, email.trim());
}

export async function signUpWithEmail(
  email: string,
  pass: string,
  displayName: string,
  username: string
): Promise<UserProfile> {
  const emailLocal = email.trim().split('@')[0] || 'member';
  const normalizedName = clampName(displayName, emailLocal);
  const normalizedUsername = normalizeUsername(username, emailLocal);

  const cred = await createUserWithEmailAndPassword(auth, email.trim(), pass);
  const user = cred.user;

  // Store pending sign-up metadata immediately before any async await so concurrent
  // `onAuthStateChanged` calls use the exact user-chosen name & username.
  pendingSignUpProfiles.set(user.uid, {
    name: normalizedName,
    username: normalizedUsername,
  });

  if (normalizedName) {
    try {
      await updateAuthProfile(user, { displayName: normalizedName });
    } catch {
      // Non-fatal
    }
  }

  try {
    return await upsertUserProfile(user, {
      name: normalizedName,
      username: normalizedUsername,
    });
  } finally {
    pendingSignUpProfiles.delete(user.uid);
  }
}

export async function signInWithGoogle(): Promise<{ user: User; profile: UserProfile }> {
  const result = await signInWithPopup(auth, googleProvider);
  const profile = await upsertUserProfile(result.user);
  return { user: result.user, profile };
}

export async function signInWithGithub(): Promise<{ user: User; profile: UserProfile }> {
  const result = await signInWithPopup(auth, githubProvider);
  const profile = await upsertUserProfile(result.user);
  return { user: result.user, profile };
}

export async function signInWithQrCustomToken(
  customToken: string
): Promise<{ user: User; profile: UserProfile }> {
  const result = await signInWithCustomToken(auth, customToken);
  const profile = await upsertUserProfile(result.user);
  return { user: result.user, profile };
}

export async function signOutUser(): Promise<void> {
  await signOut(auth);
}

function mapDocToProfile(uid: string, data: any, includePrivateEmail: boolean): UserProfile {
  const displayName = clampName(data.displayName || data.name || 'Thành viên Tami Chat');
  const allowEmailSearch = data.allowEmailSearch !== false;
  const { admins, adminUids } = sanitizeBusinessAdmins(data.businessAdmins);
  return {
    id: uid,
    name: displayName,
    displayName,
    username: normalizeUsername(data.username || '', uid.slice(0, 8)),
    email: includePrivateEmail ? data.email || '' : allowEmailSearch ? data.searchableEmail || '' : '',
    bio: data.bio || '',
    location: typeof data.location === 'string' ? data.location : '',
    hometown: typeof data.hometown === 'string' ? data.hometown : '',
    birthday: typeof data.birthday === 'string' ? data.birthday : '',
    work: typeof data.work === 'string' ? data.work : '',
    education: typeof data.education === 'string' ? data.education : '',
    musicStatus: sanitizeMusicStatus(data.musicStatus),
    profilePrivacy: sanitizeProfilePrivacy(data.profilePrivacy),
    roleLabel: data.roleLabel || 'Thành viên',
    accountKind:
      data.accountKind === 'business' || data.verificationType === 'business'
        ? 'business'
        : 'personal',
    category: typeof data.category === 'string' ? data.category : '',
    website: sanitizeProfileHttpUrl(data.website),
    publicContact: typeof data.publicContact === 'string' ? data.publicContact : '',
    links: sanitizeProfileLinks(data.links),
    pinnedPostId: typeof data.pinnedPostId === 'string' ? data.pinnedPostId : null,
    featuredJournalId: typeof data.featuredJournalId === 'string' ? data.featuredJournalId : null,
    featuredEventId: typeof data.featuredEventId === 'string' ? data.featuredEventId : null,
    featuredLink: sanitizeProfileLinkItem(data.featuredLink),
    importantNotice: typeof data.importantNotice === 'string' ? data.importantNotice : '',
    businessAdmins: admins,
    businessAdminUids: adminUids,
    avatarUrl: data.avatarUrl || data.photoURL || undefined,
    coverUrl: data.coverUrl || undefined,
    customBackgroundUrl: data.customBackgroundUrl || undefined,
    avatarStoragePath: typeof data.avatarStoragePath === 'string' ? data.avatarStoragePath : undefined,
    coverStoragePath: typeof data.coverStoragePath === 'string' ? data.coverStoragePath : undefined,
    customBackgroundStoragePath: typeof data.customBackgroundStoragePath === 'string' ? data.customBackgroundStoragePath : undefined,
    verificationStatus: data.verificationStatus || 'unverified',
    verificationType: data.verificationType || undefined,
    verifiedAtMs: typeof data.verifiedAtMs === 'number' ? data.verifiedAtMs : undefined,
    businessLegalName: typeof data.businessLegalName === 'string' ? data.businessLegalName : undefined,
    verificationTokenJti: typeof data.verificationTokenJti === 'string' ? data.verificationTokenJti : undefined,
    verificationRequestId: typeof data.verificationRequestId === 'string' ? data.verificationRequestId : undefined,
    joinedAt:
      data.joinedAt ||
      new Date().toLocaleDateString('vi-VN', { month: '2-digit', year: 'numeric' }),
    postsCount: data.postsCount ?? 0,
    followersCount: data.followersCount ?? 0,
    followingCount: data.followingCount ?? 0,
    showLastSeen: data.showLastSeen ?? true,
    presencePrivacy:
      data.presencePrivacy === 'everyone' ||
      data.presencePrivacy === 'followers' ||
      data.presencePrivacy === 'nobody'
        ? (data.presencePrivacy as PresencePrivacy)
        : data.showLastSeen === false
          ? 'nobody'
          : 'everyone',
    phone: typeof data.phone === 'string' ? data.phone : undefined,
    publicPhone: typeof data.publicPhone === 'string' ? data.publicPhone : undefined,
    showPhoneTo:
      data.showPhoneTo === 'everyone' ||
      data.showPhoneTo === 'followers' ||
      data.showPhoneTo === 'nobody'
        ? data.showPhoneTo
        : 'nobody',
    allowEmailSearch,
    protectProfileMedia: data.protectProfileMedia !== false,
    publicKeyJwk: data.publicKeyJwk || undefined,
    account_id: typeof data.account_id === 'string' ? data.account_id : uid,
    account_status: normalizeLifecycleStatus(data.account_status),
    deactivated_at: typeof data.deactivated_at === 'string' ? data.deactivated_at : null,
    deletion_requested_at:
      typeof data.deletion_requested_at === 'string' ? data.deletion_requested_at : null,
    deletion_scheduled_at:
      typeof data.deletion_scheduled_at === 'string' ? data.deletion_scheduled_at : null,
    deletion_scheduled_atMs:
      typeof data.deletion_scheduled_atMs === 'number' ? data.deletion_scheduled_atMs : null,
    deletion_completed_at:
      typeof data.deletion_completed_at === 'string' ? data.deletion_completed_at : null,
    recovery_deadline: typeof data.recovery_deadline === 'string' ? data.recovery_deadline : null,
    recovery_deadlineMs:
      typeof data.recovery_deadlineMs === 'number' ? data.recovery_deadlineMs : null,
    email_verified: typeof data.email_verified === 'boolean' ? data.email_verified : undefined,
    sessionRevokedAtMs:
      typeof data.sessionRevokedAtMs === 'number' ? data.sessionRevokedAtMs : null,
    updated_at: typeof data.updated_at === 'string' ? data.updated_at : null,
  };
}

function normalizeLifecycleStatus(raw: unknown): AccountLifecycleStatus {
  if (
    raw === 'active' ||
    raw === 'deactivated' ||
    raw === 'deletion_pending' ||
    raw === 'deletion_processing' ||
    raw === 'deleted'
  ) {
    return raw;
  }
  return 'active';
}

export async function sendVerificationEmailToCurrentUser(): Promise<void> {
  if (typeof auth.authStateReady === 'function') {
    await auth.authStateReady();
  }
  if (!auth.currentUser) {
    throw new Error('NO_ACTIVE_AUTH_USER');
  }
  await sendEmailVerification(auth.currentUser);
}

export async function reloadCurrentAuthUser(): Promise<{ emailVerified: boolean; email: string | null }> {
  if (typeof auth.authStateReady === 'function') {
    await auth.authStateReady();
  }
  if (!auth.currentUser) {
    return { emailVerified: false, email: null };
  }
  await auth.currentUser.reload();
  await auth.currentUser.getIdToken(true);
  return {
    emailVerified: Boolean(auth.currentUser.emailVerified),
    email: auth.currentUser.email || null,
  };
}

export async function getUserProfile(uid: string): Promise<UserProfile | null> {
  if (!uid) return null;
  if (typeof auth.authStateReady === 'function') {
    await auth.authStateReady();
  }
  const isSelf = auth.currentUser?.uid === uid;
  try {
    if (isSelf) {
      const snap = await getDoc(doc(db, USERS_COLLECTION, uid));
      if (!snap.exists()) {
        // Self `users/{uid}` doc does not exist yet — let caller create it via `upsertUserProfile`
        return null;
      }
      const baseProfile = mapDocToProfile(uid, snap.data(), true);
      let profile = baseProfile;
      try {
        const extSnap = await getDoc(doc(db, USERS_COLLECTION, uid, 'private_settings', 'profile_extensions'));
        if (extSnap.exists()) {
          const ext = extSnap.data();
          profile = {
            ...baseProfile,
            hometown: baseProfile.hometown || (typeof ext.hometown === 'string' ? ext.hometown : ''),
            birthday: baseProfile.birthday || (typeof ext.birthday === 'string' ? ext.birthday : ''),
            work: baseProfile.work || (typeof ext.work === 'string' ? ext.work : ''),
            education: baseProfile.education || (typeof ext.education === 'string' ? ext.education : ''),
            musicStatus: baseProfile.musicStatus || sanitizeMusicStatus(ext.musicStatus),
            profilePrivacy:
              snap.data().profilePrivacy !== undefined
                ? baseProfile.profilePrivacy
                : ext.profilePrivacy
                  ? sanitizeProfilePrivacy(ext.profilePrivacy)
                  : baseProfile.profilePrivacy,
          };
        }
      } catch {
        // Non-fatal fallback
      }
      if ((profile.account_status || 'active') === 'active') {
        try {
          await syncPublicProfileDoc(profile);
        } catch (syncErr) {
          console.warn('[Public Profile Sync Warning]:', syncErr);
        }
      }
      return profile;
    }

    const pubSnap = await getDoc(doc(db, PUBLIC_PROFILES_COLLECTION, uid));
    if (pubSnap.exists()) {
      const pubData = pubSnap.data();
      if (pubData?.account_status && pubData.account_status !== 'active') {
        return null;
      }
      return mapDocToProfile(uid, pubData, false);
    }

    return null;
  } catch (error: any) {
    if (error?.code === 'permission-denied') {
      console.warn(
        '[Firestore Profile Read Warning]: Thiếu quyền đọc hồ sơ, đang chờ cập nhật Firestore Rules.'
      );
      return null;
    }
    handleFirestoreError(
      error,
      OperationType.GET,
      isSelf ? `${USERS_COLLECTION}/${uid}` : `${PUBLIC_PROFILES_COLLECTION}/${uid}`
    );
  }
}

export interface SearchRegisteredUsersOptions {
  throwOnError?: boolean;
  maxResults?: number;
}

export interface SearchRegisteredUsersResult {
  users: UserProfile[];
  matchedSelf: boolean;
}

function matchesSearchCandidate(
  sName: string,
  sUser: string,
  sEmail: string | null,
  allowEmail: boolean,
  normTerm: string
): boolean {
  if (!normTerm) return true;
  const terms = normTerm.split(' ').filter(Boolean);
  return terms.every(
    (t) =>
      sName.includes(t) ||
      sUser.includes(t) ||
      (allowEmail && Boolean(sEmail) && sEmail!.includes(t))
  );
}

/**
 * Detailed search returning matched users PLUS `matchedSelf` so callers can inform the user
 * cleanly if they searched for their own `@username` / display name / public email.
 */
export async function searchRegisteredUsersDetailed(
  queryText: string,
  excludeUid: string,
  options?: SearchRegisteredUsersOptions
): Promise<SearchRegisteredUsersResult> {
  const cleanRaw = queryText.trim();
  const normTerm = normalizeSearchText(cleanRaw.replace(/^@+/, ''));
  const compactUserQuery = normTerm.replace(/\s+/g, '');
  const maxResults = options?.maxResults ?? 40;

  const map = new Map<
    string,
    UserProfile & { _searchName?: string; _searchUser?: string; _searchableEmail?: string | null }
  >();
  let matchedSelf = false;

  const collectSnapshot = (snap: Awaited<ReturnType<typeof getDocs>>) => {
    for (const d of snap.docs) {
      const data: any = d.data();
      if (data?.account_status && data.account_status !== 'active') {
        continue;
      }
      const prof = mapDocToProfile(d.id, data, false);
      const allowEmail = Boolean(data.allowEmailSearch);
      const searchableEmail = allowEmail ? normalizeSearchText(data.searchableEmail || '') : null;
      const sName = normalizeSearchText(data.searchName || prof.name);
      const sUser = normalizeUsername(data.searchUsername || prof.username, d.id.slice(0, 8));

      if (d.id === excludeUid) {
        if (normTerm && matchesSearchCandidate(sName, sUser, searchableEmail, allowEmail, normTerm)) {
          matchedSelf = true;
        }
        continue;
      }

      if (map.has(d.id)) continue;
      map.set(d.id, {
        ...prof,
        email: searchableEmail || '',
        _searchName: sName,
        _searchUser: sUser,
        _searchableEmail: searchableEmail,
      });
    }
  };

  if (typeof auth.authStateReady === 'function') {
    try {
      await auth.authStateReady();
    } catch {
      // Non-fatal
    }
  }

  if (!auth.currentUser) {
    if (options?.throwOnError) {
      throw new Error(
        'AUTH_REQUIRED: Bạn cần đăng nhập để tìm kiếm danh sách tài khoản trên Tami Chat.'
      );
    }
    return { users: [], matchedSelf: false };
  }

  let publicReadSucceeded = false;
  let lastPermError: unknown = null;

  try {
    const queryTasks: Promise<void>[] = [];

    const runQuery = async (q: ReturnType<typeof query>) => {
      try {
        const snap = await getDocs(q);
        publicReadSucceeded = true;
        collectSnapshot(snap);
      } catch (err: any) {
        if (err?.code === 'permission-denied') {
          lastPermError = err;
        }
      }
    };

    if (normTerm) {
      // 1. Range prefix query on `searchUsername`
      if (compactUserQuery.length >= 1) {
        queryTasks.push(
          runQuery(
            query(
              collection(db, PUBLIC_PROFILES_COLLECTION),
              where('account_status', '==', 'active'),
              where('searchUsername', '>=', compactUserQuery),
              where('searchUsername', '<=', `${compactUserQuery}\uf8ff`),
              limit(maxResults)
            )
          )
        );
      }

      // 2. Range prefix query on `searchName`
      queryTasks.push(
        runQuery(
          query(
            collection(db, PUBLIC_PROFILES_COLLECTION),
            where('account_status', '==', 'active'),
            where('searchName', '>=', normTerm),
            where('searchName', '<=', `${normTerm}\uf8ff`),
            limit(maxResults)
          )
        )
      );

      // 3. Array-contains token query (covers word matches & prefixes)
      const firstToken = normTerm.split(' ')[0]?.slice(0, 24);
      if (firstToken && firstToken.length >= 2) {
        queryTasks.push(
          runQuery(
            query(
              collection(db, PUBLIC_PROFILES_COLLECTION),
              where('account_status', '==', 'active'),
              where('searchTokens', 'array-contains', firstToken),
              limit(maxResults)
            )
          )
        );
      }

      // 4. Exact public email query if query contains `@`
      if (normTerm.includes('@')) {
        queryTasks.push(
          runQuery(
            query(
              collection(db, PUBLIC_PROFILES_COLLECTION),
              where('account_status', '==', 'active'),
              where('searchableEmail', '==', normTerm),
              limit(10)
            )
          )
        );
      }
    }

    // 5. Broad scan on `public_profiles` (single-field index on `account_status` works even before composite index rollout)
    queryTasks.push(
      runQuery(
        query(
          collection(db, PUBLIC_PROFILES_COLLECTION),
          where('account_status', '==', 'active'),
          limit(200)
        )
      )
    );

    await Promise.all(queryTasks);

    if (!publicReadSucceeded && lastPermError && options?.throwOnError) {
      throw new Error(
        'PERMISSION_DENIED: Firestore đang chặn quyền đọc danh sách tài khoản (`public_profiles`). Hãy kiểm tra và xuất bản Firestore Rules trong Firebase Console.'
      );
    }

    const candidates = Array.from(map.values());
    if (!normTerm) {
      return { users: candidates.slice(0, maxResults), matchedSelf: false };
    }

    const filtered = candidates.filter((item) => {
      const sName = item._searchName || normalizeSearchText(item.name);
      const sUser = item._searchUser || normalizeUsername(item.username, item.id.slice(0, 8));
      const sEmail = item.allowEmailSearch ? item._searchableEmail || '' : '';
      return matchesSearchCandidate(sName, sUser, sEmail, Boolean(item.allowEmailSearch), normTerm);
    });

    filtered.sort((a, b) => {
      const aUser = a._searchUser || '';
      const bUser = b._searchUser || '';
      const aName = a._searchName || '';
      const bName = b._searchName || '';

      const score = (user: string, name: string) => {
        if (user === compactUserQuery || name === normTerm) return 0;
        if (user.startsWith(compactUserQuery) || name.startsWith(normTerm)) return 1;
        return 2;
      };
      return score(aUser, aName) - score(bUser, bName);
    });

    return {
      users: filtered.slice(0, maxResults),
      matchedSelf,
    };
  } catch (error) {
    if (options?.throwOnError) {
      throw error;
    }
    console.warn('[Search Users Warning]:', error);
    return { users: [], matchedSelf: false };
  }
}

/**
 * Searches real registered Firebase accounts exclusively from sanitized `public_profiles`,
 * matching displayName, @username, and (ONLY if opted in via `allowEmailSearch`) email.
 * Never reads private `users/{uid}` documents of other accounts and never returns fake users.
 */
export async function searchRegisteredUsers(
  queryText: string,
  excludeUid: string,
  options?: SearchRegisteredUsersOptions
): Promise<UserProfile[]> {
  const { users } = await searchRegisteredUsersDetailed(queryText, excludeUid, options);
  return users;
}

async function performUpsertUserProfile(
  user: User,
  customData?: Partial<UserProfile>
): Promise<UserProfile> {
  if (typeof auth.authStateReady === 'function') {
    await auth.authStateReady();
  }
  const activeUid = auth.currentUser?.uid || user.uid;
  if (!activeUid || activeUid !== user.uid) {
    throw new Error('PERMISSION_DENIED_UID_MISMATCH');
  }

  const pending = pendingSignUpProfiles.get(user.uid);
  const mergedCustom: Partial<UserProfile> | undefined = pending
    ? {
        ...customData,
        name: customData?.name || pending.name,
        username: customData?.username || pending.username,
      }
    : customData;

  const docRef = doc(db, USERS_COLLECTION, user.uid);
  const email = user.email || mergedCustom?.email || '';
  const emailLocal = email.split('@')[0] || '';
  const fallbackName = clampName(
    mergedCustom?.name || user.displayName || emailLocal || 'Thành viên Tami Chat'
  );
  const fallbackUsername = normalizeUsername(
    mergedCustom?.username || emailLocal || user.uid.slice(0, 8),
    user.uid.slice(0, 8)
  );

  try {
    const existingSnap = await getDoc(docRef);
    const now = new Date().toLocaleDateString('vi-VN', { month: '2-digit', year: 'numeric' });

    if (existingSnap.exists()) {
      const data = existingSnap.data();
      if (data?.account_status && data.account_status !== 'active') {
        return mapDocToProfile(user.uid, data, true);
      }
      const allowEmailSearch =
        mergedCustom?.allowEmailSearch !== undefined
          ? Boolean(mergedCustom.allowEmailSearch)
          : data.allowEmailSearch !== false;
      const displayName = clampName(
        mergedCustom?.name || data.name || data.displayName || fallbackName
      );
      const username = normalizeUsername(
        mergedCustom?.username || data.username || fallbackUsername,
        fallbackUsername
      );
      const resolvedEmail = email || data.email || '';
      const resolvedAvatar =
        mergedCustom?.avatarUrl !== undefined
          ? mergedCustom.avatarUrl
          : data.avatarUrl || user.photoURL || undefined;
      const resolvedBio =
        mergedCustom?.bio !== undefined
          ? mergedCustom.bio.slice(0, 500)
          : typeof data.bio === 'string'
            ? data.bio.slice(0, 500)
            : '';
      const resolvedLocation =
        mergedCustom?.location !== undefined
          ? mergedCustom.location.slice(0, 100)
          : data.location || 'Việt Nam';

      const { admins, adminUids } = sanitizeBusinessAdmins(
        mergedCustom?.businessAdmins !== undefined ? mergedCustom.businessAdmins : data.businessAdmins
      );

      const updatedProfile: UserProfile = {
        id: user.uid,
        name: displayName,
        displayName,
        username,
        email: resolvedEmail,
        bio: resolvedBio,
        location: resolvedLocation,
        hometown:
          mergedCustom?.hometown !== undefined
            ? mergedCustom.hometown.slice(0, 120)
            : typeof data.hometown === 'string'
              ? data.hometown
              : '',
        birthday:
          mergedCustom?.birthday !== undefined
            ? mergedCustom.birthday.slice(0, 40)
            : typeof data.birthday === 'string'
              ? data.birthday
              : '',
        work:
          mergedCustom?.work !== undefined
            ? mergedCustom.work.slice(0, 140)
            : typeof data.work === 'string'
              ? data.work
              : '',
        education:
          mergedCustom?.education !== undefined
            ? mergedCustom.education.slice(0, 140)
            : typeof data.education === 'string'
              ? data.education
              : '',
        musicStatus:
          mergedCustom?.musicStatus !== undefined
            ? sanitizeMusicStatus(mergedCustom.musicStatus)
            : sanitizeMusicStatus(data.musicStatus),
        profilePrivacy:
          mergedCustom?.profilePrivacy !== undefined
            ? sanitizeProfilePrivacy(mergedCustom.profilePrivacy)
            : sanitizeProfilePrivacy(data.profilePrivacy),
        roleLabel: mergedCustom?.roleLabel ?? (data.roleLabel || 'Thành viên'),
        accountKind:
          mergedCustom?.accountKind ??
          (data.accountKind === 'business' || data.verificationType === 'business'
            ? 'business'
            : 'personal'),
        category: mergedCustom?.category ?? (typeof data.category === 'string' ? data.category : ''),
        website: sanitizeProfileHttpUrl(
          mergedCustom?.website !== undefined ? mergedCustom.website : data.website
        ),
        publicContact:
          mergedCustom?.publicContact ??
          (typeof data.publicContact === 'string' ? data.publicContact : ''),
        links: sanitizeProfileLinks(
          mergedCustom?.links !== undefined ? mergedCustom.links : data.links
        ),
        pinnedPostId:
          mergedCustom?.pinnedPostId !== undefined
            ? mergedCustom.pinnedPostId
            : data.pinnedPostId || null,
        featuredJournalId:
          mergedCustom?.featuredJournalId !== undefined
            ? mergedCustom.featuredJournalId
            : data.featuredJournalId || null,
        featuredEventId:
          mergedCustom?.featuredEventId !== undefined
            ? mergedCustom.featuredEventId
            : data.featuredEventId || null,
        featuredLink: sanitizeProfileLinkItem(
          mergedCustom?.featuredLink !== undefined ? mergedCustom.featuredLink : data.featuredLink
        ),
        importantNotice:
          mergedCustom?.importantNotice ??
          (typeof data.importantNotice === 'string' ? data.importantNotice : ''),
        businessAdmins: admins,
        businessAdminUids: adminUids,
        avatarUrl: resolvedAvatar,
        coverUrl:
          mergedCustom?.coverUrl !== undefined
            ? mergedCustom.coverUrl
            : data.coverUrl || undefined,
        avatarStoragePath:
          mergedCustom?.avatarStoragePath !== undefined
            ? mergedCustom.avatarStoragePath
            : data.avatarStoragePath || undefined,
        coverStoragePath:
          mergedCustom?.coverStoragePath !== undefined
            ? mergedCustom.coverStoragePath
            : data.coverStoragePath || undefined,
        verificationStatus: data.verificationStatus || 'unverified',
        verificationType: data.verificationType || undefined,
        verifiedAtMs: typeof data.verifiedAtMs === 'number' ? data.verifiedAtMs : undefined,
        businessLegalName: data.businessLegalName || undefined,
        verificationTokenJti: data.verificationTokenJti || undefined,
        verificationRequestId: data.verificationRequestId || undefined,
        joinedAt: data.joinedAt || now,
        postsCount: data.postsCount ?? 0,
        followersCount: data.followersCount ?? 0,
        followingCount: data.followingCount ?? 0,
        showLastSeen:
          mergedCustom?.presencePrivacy !== undefined
            ? mergedCustom.presencePrivacy !== 'nobody'
            : mergedCustom?.showLastSeen !== undefined
              ? Boolean(mergedCustom.showLastSeen)
              : Boolean(data.showLastSeen ?? true),
        presencePrivacy:
          mergedCustom?.presencePrivacy ||
          (data.presencePrivacy === 'everyone' ||
          data.presencePrivacy === 'followers' ||
          data.presencePrivacy === 'nobody'
            ? data.presencePrivacy
            : data.showLastSeen === false
              ? 'nobody'
              : 'everyone'),
        allowEmailSearch,
        protectProfileMedia:
          mergedCustom?.protectProfileMedia !== undefined
            ? Boolean(mergedCustom.protectProfileMedia)
            : data.protectProfileMedia !== false,
        publicKeyJwk: data.publicKeyJwk || undefined,
      };

      // Only write allowed mutable fields when custom data is provided or profile metadata needs backfill
      const patchPayload: Record<string, any> = {};
      if (updatedProfile.name !== data.name) {
        patchPayload.name = updatedProfile.name;
        patchPayload.displayName = updatedProfile.name;
        patchPayload.searchName = normalizeSearchText(updatedProfile.name);
      }
      if (updatedProfile.username !== data.username) {
        patchPayload.username = updatedProfile.username;
        patchPayload.searchUsername = updatedProfile.username;
      }
      if (updatedProfile.email !== (data.email || '')) {
        patchPayload.email = updatedProfile.email;
      }
      if ((updatedProfile.avatarUrl || null) !== (data.avatarUrl || null)) {
        patchPayload.avatarUrl = updatedProfile.avatarUrl || null;
      }
      if (mergedCustom?.coverUrl !== undefined && (updatedProfile.coverUrl || null) !== (data.coverUrl || null)) {
        patchPayload.coverUrl = updatedProfile.coverUrl || null;
      }
      if (mergedCustom?.bio !== undefined || typeof data.bio !== 'string') {
        patchPayload.bio = updatedProfile.bio;
      }
      if (mergedCustom?.location !== undefined) {
        patchPayload.location = updatedProfile.location;
      }
      if (typeof data.allowEmailSearch !== 'boolean' || mergedCustom?.allowEmailSearch !== undefined) {
        patchPayload.allowEmailSearch = allowEmailSearch;
      }
      if (mergedCustom?.protectProfileMedia !== undefined) {
        patchPayload.protectProfileMedia = Boolean(mergedCustom.protectProfileMedia);
      }
      if (typeof data.showLastSeen !== 'boolean' || mergedCustom?.showLastSeen !== undefined) {
        patchPayload.showLastSeen = updatedProfile.showLastSeen;
      }
      if (!data.presencePrivacy || mergedCustom?.presencePrivacy !== undefined) {
        patchPayload.presencePrivacy = updatedProfile.presencePrivacy;
      }

      // Never blindly delete unknown/server-managed fields (e.g. `aiPlan*`) during login,
      // because Firestore rules strictly forbid clients from modifying protected server keys.
      if (Object.keys(patchPayload).length > 0) {
        patchPayload.updatedAt = serverTimestamp();
        try {
          await updateDoc(docRef, patchPayload);
        } catch (err: any) {
          if (err?.code === 'permission-denied') {
            const strippedPatch = stripLegacyDisallowedProfileKeys(patchPayload);
            try {
              if (Object.keys(strippedPatch).length > 1) {
                await updateDoc(docRef, strippedPatch);
              }
            } catch (retryErr: any) {
              if (retryErr?.code === 'permission-denied') {
                console.warn(
                  '[Firestore Profile Backfill Warning]: Bỏ qua cập nhật metadata khi đăng nhập do thiếu quyền ghi.',
                  retryErr
                );
              } else {
                throw retryErr;
              }
            }
          } else {
            throw err;
          }
        }
      }

      try {
        await syncPublicProfileDoc(updatedProfile);
      } catch (syncErr: any) {
        console.warn('[Firestore Public Profile Sync Warning]:', syncErr);
      }
      return updatedProfile;
    } else {
      const allowEmailSearch = mergedCustom?.allowEmailSearch !== false;
      const newProfile: UserProfile = {
        id: user.uid,
        name: fallbackName,
        displayName: fallbackName,
        username: fallbackUsername,
        email,
        bio: (mergedCustom?.bio || 'Thành viên mới của Tami Chat.').slice(0, 500),
        location: (mergedCustom?.location || 'Việt Nam').slice(0, 100),
        roleLabel: 'Thành viên',
        avatarUrl: mergedCustom?.avatarUrl || user.photoURL || undefined,
        coverUrl: mergedCustom?.coverUrl || undefined,
        joinedAt: now,
        postsCount: 0,
        followersCount: 0,
        followingCount: 0,
        showLastSeen: mergedCustom?.showLastSeen ?? true,
        presencePrivacy: mergedCustom?.presencePrivacy || 'everyone',
        allowEmailSearch,
        protectProfileMedia: mergedCustom?.protectProfileMedia ?? true,
      };

      const initialDocPayload: Record<string, any> = {
        uid: user.uid,
        name: newProfile.name,
        displayName: newProfile.name,
        username: newProfile.username,
        email: newProfile.email,
        bio: newProfile.bio,
        location: newProfile.location,
        roleLabel: 'Thành viên',
        avatarUrl: newProfile.avatarUrl || null,
        coverUrl: newProfile.coverUrl || null,
        joinedAt: newProfile.joinedAt,
        postsCount: 0,
        followersCount: 0,
        followingCount: 0,
        showLastSeen: Boolean(newProfile.showLastSeen),
        presencePrivacy: newProfile.presencePrivacy || 'everyone',
        allowEmailSearch,
        protectProfileMedia: Boolean(newProfile.protectProfileMedia),
        searchName: normalizeSearchText(newProfile.name),
        searchUsername: newProfile.username,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      try {
        await setDoc(docRef, initialDocPayload);
      } catch (err: any) {
        if (err?.code === 'permission-denied') {
          const strippedDoc = stripLegacyDisallowedProfileKeys(initialDocPayload);
          try {
            await setDoc(docRef, strippedDoc);
          } catch (retryErr: any) {
            if (retryErr?.code === 'permission-denied') {
              const minimalCoreDoc: Record<string, any> = {
                uid: user.uid,
                name: newProfile.name,
                displayName: newProfile.name,
                username: newProfile.username,
                email: newProfile.email,
                bio: newProfile.bio,
                location: newProfile.location,
                roleLabel: 'Thành viên',
                avatarUrl: newProfile.avatarUrl || null,
                coverUrl: newProfile.coverUrl || null,
                joinedAt: newProfile.joinedAt,
                postsCount: 0,
                followersCount: 0,
                followingCount: 0,
                showLastSeen: Boolean(newProfile.showLastSeen),
                searchName: normalizeSearchText(newProfile.name),
                searchUsername: newProfile.username,
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              };
              await setDoc(docRef, minimalCoreDoc);
            } else {
              throw retryErr;
            }
          }
        } else {
          throw err;
        }
      }

      try {
        await syncPublicProfileDoc(newProfile);
      } catch (syncErr: any) {
        console.warn('[Firestore Public Profile Sync Warning]:', syncErr);
      }
      return newProfile;
    }
  } catch (error: any) {
    console.error('[Firestore Profile Sync Error]:', error);
    handleFirestoreError(error, OperationType.WRITE, `${USERS_COLLECTION}/${user.uid}`);
  }
}

export async function upsertUserProfile(
  user: User,
  customData?: Partial<UserProfile>
): Promise<UserProfile> {
  const existingTask = inFlightProfileUpserts.get(user.uid);
  if (existingTask) {
    const prevProfile = await existingTask;
    if (!customData) {
      return prevProfile;
    }
  }

  const task = performUpsertUserProfile(user, customData).finally(() => {
    if (inFlightProfileUpserts.get(user.uid) === task) {
      inFlightProfileUpserts.delete(user.uid);
    }
  });
  inFlightProfileUpserts.set(user.uid, task);
  return task;
}

export type MutableProfilePatch = Partial<
  Pick<
    UserProfile,
    | 'name'
    | 'username'
    | 'bio'
    | 'location'
    | 'hometown'
    | 'birthday'
    | 'work'
    | 'education'
    | 'musicStatus'
    | 'profilePrivacy'
    | 'roleLabel'
    | 'accountKind'
    | 'category'
    | 'website'
    | 'publicContact'
    | 'links'
    | 'pinnedPostId'
    | 'featuredJournalId'
    | 'featuredEventId'
    | 'featuredLink'
    | 'importantNotice'
    | 'businessAdmins'
    | 'businessAdminUids'
    | 'showLastSeen'
    | 'presencePrivacy'
    | 'phone'
    | 'showPhoneTo'
    | 'allowEmailSearch'
    | 'protectProfileMedia'
    | 'avatarUrl'
    | 'coverUrl'
    | 'customBackgroundUrl'
    | 'avatarStoragePath'
    | 'coverStoragePath'
    | 'customBackgroundStoragePath'
  >
>;

export async function updateUserProfile(uid: string, patch: MutableProfilePatch): Promise<void> {
  if (typeof auth.authStateReady === 'function') {
    await auth.authStateReady();
  }
  const activeUser = auth.currentUser;
  if (!activeUser || activeUser.uid !== uid) {
    throw new Error('PERMISSION_DENIED_UID_MISMATCH');
  }

  const docRef = doc(db, USERS_COLLECTION, activeUser.uid);
  try {
    const existingSnap = await getDoc(docRef);
    if (!existingSnap.exists()) {
      await upsertUserProfile(activeUser, patch);
      return;
    }

    const existingData = existingSnap.data();
    if (existingData?.account_status && existingData.account_status !== 'active') {
      throw new Error('ACCOUNT_NOT_ACTIVE');
    }
    const cleanPatch: Record<string, any> = {
      updatedAt: serverTimestamp(),
    };
    if (patch.name !== undefined) {
      cleanPatch.name = clampName(patch.name);
      cleanPatch.displayName = cleanPatch.name;
      cleanPatch.searchName = normalizeSearchText(cleanPatch.name);
    }
    if (patch.username !== undefined) {
      cleanPatch.username = normalizeUsername(patch.username, activeUser.uid.slice(0, 8));
      cleanPatch.searchUsername = cleanPatch.username;
    }
    if (patch.bio !== undefined) {
      cleanPatch.bio = patch.bio.slice(0, 500);
    }
    if (patch.location !== undefined) {
      cleanPatch.location = patch.location.slice(0, 100);
    }
    if (patch.hometown !== undefined) {
      cleanPatch.hometown = patch.hometown.slice(0, 120);
    }
    if (patch.birthday !== undefined) {
      cleanPatch.birthday = patch.birthday.slice(0, 40);
    }
    if (patch.work !== undefined) {
      cleanPatch.work = patch.work.slice(0, 140);
    }
    if (patch.education !== undefined) {
      cleanPatch.education = patch.education.slice(0, 140);
    }
    if (patch.musicStatus !== undefined) {
      cleanPatch.musicStatus = sanitizeMusicStatus(patch.musicStatus);
    }
    if (patch.profilePrivacy !== undefined) {
      cleanPatch.profilePrivacy = sanitizeProfilePrivacy(patch.profilePrivacy);
    }
    if (patch.roleLabel !== undefined) {
      cleanPatch.roleLabel = patch.roleLabel.slice(0, 80);
    }
    if (patch.accountKind !== undefined) {
      cleanPatch.accountKind = patch.accountKind === 'business' ? 'business' : 'personal';
    }
    if (patch.category !== undefined) {
      cleanPatch.category = patch.category.slice(0, 100);
    }
    if (patch.website !== undefined) {
      cleanPatch.website = sanitizeProfileHttpUrl(patch.website) || null;
    }
    if (patch.publicContact !== undefined) {
      cleanPatch.publicContact = patch.publicContact.slice(0, 120);
    }
    if (patch.links !== undefined) {
      cleanPatch.links = sanitizeProfileLinks(patch.links);
    }
    if (patch.pinnedPostId !== undefined) {
      cleanPatch.pinnedPostId = patch.pinnedPostId || null;
    }
    if (patch.featuredJournalId !== undefined) {
      cleanPatch.featuredJournalId = patch.featuredJournalId || null;
    }
    if (patch.featuredEventId !== undefined) {
      cleanPatch.featuredEventId = patch.featuredEventId || null;
    }
    if (patch.featuredLink !== undefined) {
      cleanPatch.featuredLink = sanitizeProfileLinkItem(patch.featuredLink);
    }
    if (patch.importantNotice !== undefined) {
      cleanPatch.importantNotice = patch.importantNotice.slice(0, 320);
    }
    if (patch.businessAdmins !== undefined) {
      const { admins, adminUids } = sanitizeBusinessAdmins(patch.businessAdmins);
      cleanPatch.businessAdmins = admins;
      cleanPatch.businessAdminUids = adminUids;
    }
    if (patch.presencePrivacy !== undefined) {
      cleanPatch.presencePrivacy = patch.presencePrivacy;
      cleanPatch.showLastSeen = patch.presencePrivacy !== 'nobody';
    } else if (patch.showLastSeen !== undefined) {
      cleanPatch.showLastSeen = Boolean(patch.showLastSeen);
      cleanPatch.presencePrivacy = patch.showLastSeen ? 'everyone' : 'nobody';
    }
    if (patch.allowEmailSearch !== undefined) {
      cleanPatch.allowEmailSearch = Boolean(patch.allowEmailSearch);
    }
    if (patch.protectProfileMedia !== undefined) {
      cleanPatch.protectProfileMedia = Boolean(patch.protectProfileMedia);
    }
    if (patch.phone !== undefined) {
      cleanPatch.phone = patch.phone ? patch.phone.trim().slice(0, 30) : null;
    }
    if (patch.showPhoneTo !== undefined) {
      cleanPatch.showPhoneTo = patch.showPhoneTo;
    }
    if (patch.avatarUrl !== undefined) {
      cleanPatch.avatarUrl = patch.avatarUrl || null;
    }
    if (patch.coverUrl !== undefined) {
      cleanPatch.coverUrl = patch.coverUrl || null;
    }
    if (patch.customBackgroundUrl !== undefined) {
      cleanPatch.customBackgroundUrl = patch.customBackgroundUrl || null;
    }
    if (patch.avatarStoragePath !== undefined) {
      cleanPatch.avatarStoragePath = patch.avatarStoragePath || null;
    }
    if (patch.coverStoragePath !== undefined) {
      cleanPatch.coverStoragePath = patch.coverStoragePath || null;
    }
    if (patch.customBackgroundStoragePath !== undefined) {
      cleanPatch.customBackgroundStoragePath = patch.customBackgroundStoragePath || null;
    }

    // Persist extended profile metadata safely under private_settings as durable backup
    const extMirror: Record<string, any> = {};
    if (patch.hometown !== undefined) extMirror.hometown = cleanPatch.hometown;
    if (patch.birthday !== undefined) extMirror.birthday = cleanPatch.birthday;
    if (patch.work !== undefined) extMirror.work = cleanPatch.work;
    if (patch.education !== undefined) extMirror.education = cleanPatch.education;
    if (patch.musicStatus !== undefined) extMirror.musicStatus = cleanPatch.musicStatus;
    if (patch.profilePrivacy !== undefined) extMirror.profilePrivacy = cleanPatch.profilePrivacy;

    if (Object.keys(extMirror).length > 0) {
      await setDoc(
        doc(db, USERS_COLLECTION, activeUser.uid, 'private_settings', 'profile_extensions'),
        { ...extMirror, updatedAtMs: Date.now() },
        { merge: true }
      ).catch(() => {});
    }

    try {
      await updateDoc(docRef, cleanPatch);
    } catch (err: any) {
      if (err?.code === 'permission-denied') {
        const fallbackPatch = stripLegacyDisallowedProfileKeys(cleanPatch);
        if (Object.keys(fallbackPatch).length > 1) {
          await updateDoc(docRef, fallbackPatch);
        }
      } else {
        throw err;
      }
    }

    const freshSnap = await getDoc(docRef);
    if (freshSnap.exists()) {
      const baseFull = mapDocToProfile(activeUser.uid, freshSnap.data(), true);
      const fullProfile: UserProfile = {
        ...baseFull,
        ...(patch.hometown !== undefined ? { hometown: cleanPatch.hometown } : {}),
        ...(patch.birthday !== undefined ? { birthday: cleanPatch.birthday } : {}),
        ...(patch.work !== undefined ? { work: cleanPatch.work } : {}),
        ...(patch.education !== undefined ? { education: cleanPatch.education } : {}),
        ...(patch.musicStatus !== undefined ? { musicStatus: cleanPatch.musicStatus } : {}),
        ...(patch.profilePrivacy !== undefined ? { profilePrivacy: cleanPatch.profilePrivacy } : {}),
      };
      try {
        await syncPublicProfileDoc(fullProfile);
      } catch (syncErr: any) {
        console.error('[Firestore Public Profile Sync Error]:', syncErr);
        handleFirestoreError(syncErr, OperationType.UPDATE, `${PUBLIC_PROFILES_COLLECTION}/${activeUser.uid}`);
      }
    }

    if (cleanPatch.name || patch.avatarUrl) {
      try {
        await updateAuthProfile(activeUser, {
          ...(cleanPatch.name ? { displayName: cleanPatch.name } : {}),
          ...(patch.avatarUrl ? { photoURL: patch.avatarUrl } : {}),
        });
      } catch {
        // Non-fatal
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${USERS_COLLECTION}/${activeUser.uid}`);
  }
}

export async function changeUserPassword(
  currentPassword: string,
  newPassword: string
): Promise<void> {
  if (typeof auth.authStateReady === 'function') {
    await auth.authStateReady();
  }
  const activeUser = auth.currentUser;
  if (!activeUser || !activeUser.email) {
    throw new Error('NO_EMAIL_SESSION');
  }
  const credential = EmailAuthProvider.credential(activeUser.email, currentPassword);
  await reauthenticateWithCredential(activeUser, credential);
  await updatePassword(activeUser, newPassword);
}

export function getCurrentAuthProviderIds(): string[] {
  const user = auth.currentUser;
  if (!user || !user.providerData) return [];
  return user.providerData.map((p) => p.providerId).filter(Boolean);
}

export async function reauthenticateCurrentUser(params?: { password?: string }): Promise<void> {
  if (typeof auth.authStateReady === 'function') {
    await auth.authStateReady();
  }
  const user = auth.currentUser;
  if (!user) {
    throw new Error('NO_USER_SESSION');
  }
  if (params?.password && user.email) {
    const cred = EmailAuthProvider.credential(user.email, params.password);
    await reauthenticateWithCredential(user, cred);
    return;
  }
  const providerId = user.providerData?.[0]?.providerId;
  if (providerId === 'google.com') {
    const provider = new GoogleAuthProvider();
    await reauthenticateWithPopup(user, provider);
    return;
  }
  if (providerId === 'github.com') {
    const provider = new GithubAuthProvider();
    await reauthenticateWithPopup(user, provider);
    return;
  }
  if (user.email && params?.password) {
    const cred = EmailAuthProvider.credential(user.email, params.password);
    await reauthenticateWithCredential(user, cred);
    return;
  }
  throw new Error('REAUTH_METHOD_NOT_SUPPORTED');
}

