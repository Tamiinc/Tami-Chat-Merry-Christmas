import React, { useEffect, useState } from 'react';
import {
  Building2,
  Link2,
  Lock,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
  UserPlus,
} from 'lucide-react';
import { Modal } from '@/src/components/ui/Modal';
import { LiquidGlassSegmentedDock } from '@/src/components/ui/LiquidGlassSegmentedDock';
import { GradientButton } from '@/src/components/ui/GradientButton';
import { Avatar } from '@/src/components/ui/Avatar';
import { IOSToggleSwitch } from '@/src/components/ui/IOSToggleSwitch';
import { TAMI_ICON_STROKE } from '@/src/components/ui/TamiIcons';
import {
  clampName,
  normalizeUsername,
  sanitizeProfileHttpUrl,
  searchRegisteredUsers,
  type MutableProfilePatch,
} from '@/src/lib/firebase/authService';
import type {
  BusinessAdminMember,
  BusinessAdminRole,
  PostPrivacy,
  PresencePrivacy,
  ProfileLinkItem,
  ProfileLinkKind,
  ProfilePrivacySettings,
  UserProfile,
} from '@/src/types/tami';

interface ProfileEditModalProps {
  open: boolean;
  initialSection?: 'info' | 'links' | 'privacy' | 'business';
  onClose: () => void;
  profile: UserProfile;
  onSave: (patch: MutableProfilePatch) => Promise<void>;
}

const DEFAULT_PRIVACY: Required<ProfilePrivacySettings> = {
  showLocation: true,
  showHometown: true,
  showBirthday: true,
  showWork: true,
  showEducation: true,
  showContact: true,
  showFriends: true,
  showFollowers: true,
  defaultPostPrivacy: 'public',
};

export function ProfileEditModal({
  open,
  initialSection = 'info',
  onClose,
  profile,
  onSave,
}: ProfileEditModalProps) {
  const [section, setSection] = useState<'info' | 'links' | 'privacy' | 'business'>(initialSection);
  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [accountKind, setAccountKind] = useState<'personal' | 'business'>('personal');
  const [category, setCategory] = useState('');
  const [bio, setBio] = useState('');
  const [location, setLocation] = useState('');
  const [hometown, setHometown] = useState('');
  const [birthday, setBirthday] = useState('');
  const [work, setWork] = useState('');
  const [education, setEducation] = useState('');
  const [publicContact, setPublicContact] = useState('');
  const [website, setWebsite] = useState('');
  const [links, setLinks] = useState<ProfileLinkItem[]>([]);
  const [featuredLinkLabel, setFeaturedLinkLabel] = useState('');
  const [featuredLinkUrl, setFeaturedLinkUrl] = useState('');
  const [importantNotice, setImportantNotice] = useState('');
  const [businessAdmins, setBusinessAdmins] = useState<BusinessAdminMember[]>([]);

  // Privacy toggles
  const [profilePrivacy, setProfilePrivacy] = useState<Required<ProfilePrivacySettings>>(DEFAULT_PRIVACY);
  const [protectProfileMedia, setProtectProfileMedia] = useState(true);
  const [presencePrivacy, setPresencePrivacy] = useState<PresencePrivacy>('everyone');
  const [allowEmailSearch, setAllowEmailSearch] = useState(true);

  // New link draft
  const [newLinkLabel, setNewLinkLabel] = useState('');
  const [newLinkUrl, setNewLinkUrl] = useState('');
  const [newLinkKind, setNewLinkKind] = useState<ProfileLinkKind>('website');

  // Admin search
  const [adminQuery, setAdminQuery] = useState('');
  const [adminSearchResults, setAdminSearchResults] = useState<UserProfile[]>([]);
  const [searchingAdmins, setSearchingAdmins] = useState(false);

  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (!open) return;
    setSection(initialSection);
    setName(profile.name || '');
    setUsername(profile.username || '');
    setAccountKind(
      profile.accountKind || (profile.verificationType === 'business' ? 'business' : 'personal')
    );
    setCategory(profile.category || profile.roleLabel || '');
    setBio(profile.bio || '');
    setLocation(profile.location || '');
    setHometown(profile.hometown || '');
    setBirthday(profile.birthday || '');
    setWork(profile.work || '');
    setEducation(profile.education || '');
    setPublicContact(profile.publicContact || '');
    setWebsite(profile.website || '');
    setLinks(profile.links ? [...profile.links] : []);
    setFeaturedLinkLabel(profile.featuredLink?.label || '');
    setFeaturedLinkUrl(profile.featuredLink?.url || '');
    setImportantNotice(profile.importantNotice || '');
    setBusinessAdmins(profile.businessAdmins ? [...profile.businessAdmins] : []);
    setProfilePrivacy({
      ...DEFAULT_PRIVACY,
      ...(profile.profilePrivacy || {}),
    });
    setProtectProfileMedia(profile.protectProfileMedia !== false);
    setPresencePrivacy(profile.presencePrivacy || 'everyone');
    setAllowEmailSearch(profile.allowEmailSearch !== false);
    setAdminQuery('');
    setAdminSearchResults([]);
    setErrorMsg('');
  }, [open, initialSection, profile]);

  useEffect(() => {
    if (!open || section !== 'business') return;
    const clean = adminQuery.trim();
    if (!clean) {
      setAdminSearchResults([]);
      return;
    }
    let cancelled = false;
    setSearchingAdmins(true);
    const timer = window.setTimeout(() => {
      searchRegisteredUsers(clean, profile.id, { maxResults: 12 })
        .then((users) => {
          if (!cancelled) setAdminSearchResults(users);
        })
        .catch(() => {})
        .finally(() => {
          if (!cancelled) setSearchingAdmins(false);
        });
    }, 260);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [open, section, adminQuery, profile.id]);

  const handleAddLink = () => {
    setErrorMsg('');
    const cleanUrl = sanitizeProfileHttpUrl(newLinkUrl);
    if (!cleanUrl) {
      setErrorMsg('Liên kết phải là địa chỉ web hợp lệ (bắt đầu bằng https:// hoặc http://).');
      return;
    }
    if (links.length >= 8) {
      setErrorMsg('Tối đa 8 liên kết công khai trên hồ sơ.');
      return;
    }
    const label =
      newLinkLabel.trim() ||
      cleanUrl.replace(/^https?:\/\/(www\.)?/i, '').split('/')[0] ||
      'Liên kết';
    setLinks((prev) => [
      ...prev,
      {
        id: `lnk_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        label: label.slice(0, 60),
        url: cleanUrl,
        kind: newLinkKind,
      },
    ]);
    setNewLinkLabel('');
    setNewLinkUrl('');
  };

  const handleAddAdmin = (user: UserProfile, role: BusinessAdminRole = 'admin') => {
    if (user.id === profile.id) return;
    if (businessAdmins.some((a) => a.uid === user.id)) return;
    setBusinessAdmins((prev) => [
      ...prev,
      {
        uid: user.id,
        role,
        name: user.name,
        username: user.username,
        avatarUrl: user.avatarUrl,
        addedAtMs: Date.now(),
        addedBy: profile.id,
      },
    ]);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    if (!name.trim() || !username.trim()) {
      setErrorMsg('Tên hiển thị và @username không được để trống.');
      return;
    }

    const websiteTrimmed = website.trim();
    if (websiteTrimmed && !sanitizeProfileHttpUrl(websiteTrimmed)) {
      setErrorMsg('Website không hợp lệ. Vui lòng nhập URL đầy đủ (ví dụ: https://example.com).');
      return;
    }

    const featUrlTrimmed = featuredLinkUrl.trim();
    let featuredLink: ProfileLinkItem | null = null;
    if (featUrlTrimmed) {
      const cleanFeat = sanitizeProfileHttpUrl(featUrlTrimmed);
      if (!cleanFeat) {
        setErrorMsg('Liên kết nổi bật phải là URL hợp lệ.');
        return;
      }
      featuredLink = {
        id: 'featured_link',
        label:
          featuredLinkLabel.trim() ||
          cleanFeat.replace(/^https?:\/\/(www\.)?/i, '').split('/')[0] ||
          'Liên kết nổi bật',
        url: cleanFeat,
        kind: accountKind === 'business' ? 'business' : 'website',
      };
    }

    setSaving(true);
    try {
      await onSave({
        name: clampName(name, profile.name),
        username: normalizeUsername(username, profile.username),
        accountKind,
        category: category.trim().slice(0, 100),
        roleLabel: category.trim().slice(0, 80) || profile.roleLabel || 'Thành viên Tami',
        bio: bio.trim().slice(0, 500),
        location: location.trim().slice(0, 100),
        hometown: hometown.trim().slice(0, 100),
        birthday: birthday.trim().slice(0, 60),
        work: work.trim().slice(0, 120),
        education: education.trim().slice(0, 120),
        publicContact: publicContact.trim().slice(0, 120),
        website: websiteTrimmed ? sanitizeProfileHttpUrl(websiteTrimmed) || '' : '',
        links,
        featuredLink,
        importantNotice: importantNotice.trim().slice(0, 320),
        businessAdmins,
        profilePrivacy,
        protectProfileMedia,
        presencePrivacy,
        allowEmailSearch,
      });
      onClose();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Không thể lưu thay đổi hồ sơ.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={() => !saving && onClose()}
      title="Chỉnh sửa trang cá nhân"
      maxWidthClass="max-w-xl"
      darkSurface
    >
      <form onSubmit={handleSubmit} className="space-y-4 max-h-[75vh] overflow-y-auto pr-1 text-xs">
        <LiquidGlassSegmentedDock<'info' | 'links' | 'privacy' | 'business'>
          ariaLabel="Mục chỉnh sửa hồ sơ"
          size="xs"
          fullWidth={false}
          equalWidth={false}
          tone="dark"
          className="max-w-full overflow-x-auto no-scrollbar"
          value={section}
          onChange={setSection}
          options={[
            { id: 'info', label: 'Giới thiệu' },
            { id: 'links', label: 'Liên kết' },
            {
              id: 'privacy',
              label: 'Quyền riêng tư',
              icon: <Lock className="w-3.5 h-3.5 text-[#FB923C]" />,
            },
            {
              id: 'business',
              label: 'Doanh nghiệp',
              icon: <Building2 className="w-3.5 h-3.5 text-[#FACC15]" />,
            },
          ]}
        />

        {section === 'info' && (
          <div className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="block font-bold text-[#d4d4d8]">Tên hiển thị *</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full min-h-[38px] px-3 rounded-xl bg-[#121212] border border-white/10 text-sm text-white focus:outline-none focus:ring-2 focus:ring-[#F97316]"
                />
              </div>
              <div className="space-y-1">
                <label className="block font-bold text-[#d4d4d8]">Tên người dùng (@username) *</label>
                <input
                  type="text"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  className="w-full min-h-[38px] px-3 rounded-xl bg-[#121212] border border-white/10 text-sm text-white focus:outline-none focus:ring-2 focus:ring-[#F97316]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="block font-bold text-[#d4d4d8]">Loại trang</label>
                <select
                  value={accountKind}
                  onChange={(e) => setAccountKind(e.target.value as 'personal' | 'business')}
                  className="w-full min-h-[38px] px-3 rounded-xl bg-[#121212] border border-white/10 text-xs font-bold text-white"
                >
                  <option value="personal">Trang cá nhân</option>
                  <option value="business">Trang doanh nghiệp / Thương hiệu</option>
                </select>
              </div>
              <div className="space-y-1">
                <label className="block font-bold text-[#d4d4d8]">
                  {accountKind === 'business' ? 'Ngành nghề / Lĩnh vực' : 'Vai trò / Danh mục'}
                </label>
                <input
                  type="text"
                  maxLength={100}
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  placeholder="Ví dụ: Người sáng tạo nội dung số"
                  className="w-full min-h-[38px] px-3 rounded-xl bg-[#121212] border border-white/10 text-xs text-white focus:outline-none focus:ring-2 focus:ring-[#F97316]"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className="block font-bold text-[#d4d4d8]">Tiểu sử</label>
              <textarea
                rows={3}
                maxLength={500}
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                placeholder="Giới thiệu ngắn gọn về bạn..."
                className="w-full p-3 rounded-xl bg-[#121212] border border-white/10 text-sm text-white resize-none focus:outline-none focus:ring-2 focus:ring-[#F97316]"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="block font-bold text-[#d4d4d8]">Sống tại</label>
                <input
                  type="text"
                  maxLength={100}
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder="TP. Hồ Chí Minh, Vietnam"
                  className="w-full min-h-[38px] px-3 rounded-xl bg-[#121212] border border-white/10 text-xs text-white focus:outline-none focus:ring-2 focus:ring-[#F97316]"
                />
              </div>
              <div className="space-y-1">
                <label className="block font-bold text-[#d4d4d8]">Đến từ (Quê quán)</label>
                <input
                  type="text"
                  maxLength={100}
                  value={hometown}
                  onChange={(e) => setHometown(e.target.value)}
                  placeholder="Hà Nội / Vinh / Đà Nẵng..."
                  className="w-full min-h-[38px] px-3 rounded-xl bg-[#121212] border border-white/10 text-xs text-white focus:outline-none focus:ring-2 focus:ring-[#F97316]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="block font-bold text-[#d4d4d8]">Ngày sinh</label>
                <input
                  type="text"
                  maxLength={60}
                  value={birthday}
                  onChange={(e) => setBirthday(e.target.value)}
                  placeholder="Ví dụ: 20 tháng 4, 1995"
                  className="w-full min-h-[38px] px-3 rounded-xl bg-[#121212] border border-white/10 text-xs text-white focus:outline-none focus:ring-2 focus:ring-[#F97316]"
                />
              </div>
              <div className="space-y-1">
                <label className="block font-bold text-[#d4d4d8]">Làm việc tại</label>
                <input
                  type="text"
                  maxLength={120}
                  value={work}
                  onChange={(e) => setWork(e.target.value)}
                  placeholder="Ví dụ: Studio Tami / Tự do"
                  className="w-full min-h-[38px] px-3 rounded-xl bg-[#121212] border border-white/10 text-xs text-white focus:outline-none focus:ring-2 focus:ring-[#F97316]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="block font-bold text-[#d4d4d8]">Học tại</label>
                <input
                  type="text"
                  maxLength={120}
                  value={education}
                  onChange={(e) => setEducation(e.target.value)}
                  placeholder="Trường / Chuyên ngành"
                  className="w-full min-h-[38px] px-3 rounded-xl bg-[#121212] border border-white/10 text-xs text-white focus:outline-none focus:ring-2 focus:ring-[#F97316]"
                />
              </div>
              <div className="space-y-1">
                <label className="block font-bold text-[#d4d4d8]">Liên hệ công khai</label>
                <input
                  type="text"
                  maxLength={120}
                  value={publicContact}
                  onChange={(e) => setPublicContact(e.target.value)}
                  placeholder="contact@example.com"
                  className="w-full min-h-[38px] px-3 rounded-xl bg-[#121212] border border-white/10 text-xs text-white focus:outline-none focus:ring-2 focus:ring-[#F97316]"
                />
              </div>
            </div>
          </div>
        )}

        {section === 'links' && (
          <div className="space-y-4">
            <div className="space-y-1">
              <label className="block font-bold text-[#d4d4d8]">Website chính</label>
              <input
                type="url"
                value={website}
                onChange={(e) => setWebsite(e.target.value)}
                placeholder="https://website-cua-ban.com"
                className="w-full min-h-[38px] px-3 rounded-xl bg-[#121212] border border-white/10 text-xs text-white focus:outline-none focus:ring-2 focus:ring-[#F97316]"
              />
            </div>

            <div className="p-3 rounded-2xl bg-[#121212] border border-white/[0.08] space-y-2.5">
              <p className="font-bold text-white flex items-center gap-1.5">
                <Link2 className="w-3.5 h-3.5 text-[#FB923C]" />
                <span>Danh sách liên kết công khai ({links.length}/8)</span>
              </p>

              {links.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-2 p-2 rounded-xl bg-white/[0.04]"
                >
                  <div className="min-w-0">
                    <p className="font-bold text-white truncate">{item.label}</p>
                    <p className="text-[11px] text-[#9ca3af] truncate">{item.url}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setLinks((prev) => prev.filter((l) => l.id !== item.id))}
                    className="p-1.5 text-red-400 hover:bg-red-500/10 rounded-lg"
                    aria-label="Xóa liên kết"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
                <input
                  type="text"
                  value={newLinkLabel}
                  onChange={(e) => setNewLinkLabel(e.target.value)}
                  placeholder="Tên hiển thị"
                  className="min-h-[34px] px-2.5 rounded-xl bg-[#181818] border border-white/10 text-xs text-white"
                />
                <input
                  type="text"
                  value={newLinkUrl}
                  onChange={(e) => setNewLinkUrl(e.target.value)}
                  placeholder="https://..."
                  className="min-h-[34px] px-2.5 rounded-xl bg-[#181818] border border-white/10 text-xs text-white"
                />
                <div className="flex gap-1.5">
                  <select
                    value={newLinkKind}
                    onChange={(e) => setNewLinkKind(e.target.value as ProfileLinkKind)}
                    className="flex-1 min-h-[34px] px-2 rounded-xl bg-[#181818] border border-white/10 text-xs font-semibold text-white"
                  >
                    <option value="website">Website</option>
                    <option value="social">MXH</option>
                    <option value="business">Doanh nghiệp</option>
                    <option value="other">Khác</option>
                  </select>
                  <button
                    type="button"
                    onClick={handleAddLink}
                    className="min-h-[34px] px-3 rounded-xl tami-fire-gradient text-white font-bold inline-flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Thêm</span>
                  </button>
                </div>
              </div>
            </div>

            <div className="p-3 rounded-2xl bg-[#121212] border border-white/[0.08] space-y-2.5">
              <p className="font-bold text-white">Nội dung nổi bật</p>
              <div className="space-y-1">
                <label className="block text-[11px] font-semibold text-[#9ca3af]">
                  Thông báo quan trọng (để trống để ẩn)
                </label>
                <textarea
                  rows={2}
                  maxLength={320}
                  value={importantNotice}
                  onChange={(e) => setImportantNotice(e.target.value)}
                  placeholder="Ví dụ: Lịch làm việc / Thông báo mới nhất..."
                  className="w-full p-2.5 rounded-xl bg-[#181818] border border-white/10 text-xs text-white resize-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  type="text"
                  value={featuredLinkLabel}
                  onChange={(e) => setFeaturedLinkLabel(e.target.value)}
                  placeholder="Tiêu đề liên kết nổi bật"
                  className="min-h-[34px] px-2.5 rounded-xl bg-[#181818] border border-white/10 text-xs text-white"
                />
                <input
                  type="text"
                  value={featuredLinkUrl}
                  onChange={(e) => setFeaturedLinkUrl(e.target.value)}
                  placeholder="URL liên kết nổi bật (https://...)"
                  className="min-h-[34px] px-2.5 rounded-xl bg-[#181818] border border-white/10 text-xs text-white"
                />
              </div>
            </div>
          </div>
        )}

        {section === 'privacy' && (
          <div className="space-y-3">
            <div className="p-3.5 rounded-2xl bg-[#121212] border border-white/[0.08] space-y-2.5">
              <p className="font-bold text-white">Hiển thị thông tin trong mục &ldquo;Xem nhanh&rdquo;</p>
              <p className="text-[11px] text-[#9ca3af]">
                Các mục tắt đi sẽ bị ẩn hoàn toàn đối với người lạ và trong chế độ &ldquo;Xem dưới góc nhìn người khác&rdquo;.
              </p>

              {(
                [
                  { key: 'showLocation', label: 'Hiển thị nơi sống hiện tại' },
                  { key: 'showHometown', label: 'Hiển thị quê quán' },
                  { key: 'showBirthday', label: 'Hiển thị ngày sinh' },
                  { key: 'showWork', label: 'Hiển thị công việc' },
                  { key: 'showEducation', label: 'Hiển thị học vấn' },
                  { key: 'showContact', label: 'Hiển thị liên hệ & website' },
                  { key: 'showFriends', label: 'Hiển thị danh sách bạn bè' },
                  { key: 'showFollowers', label: 'Hiển thị số người theo dõi' },
                ] as const
              ).map((item) => (
                <div
                  key={item.key}
                  className="flex items-center justify-between gap-3 py-1.5 border-b border-white/[0.06] last:border-b-0"
                >
                  <span className="text-[#e4e4e7] font-semibold">{item.label}</span>
                  <IOSToggleSwitch
                    checked={profilePrivacy[item.key]}
                    onChange={(next) =>
                      setProfilePrivacy((prev) => ({ ...prev, [item.key]: next }))
                    }
                    size="sm"
                    ariaLabel={item.label}
                  />
                </div>
              ))}
            </div>

            <div className="p-3.5 rounded-2xl bg-[#121212] border border-white/[0.08] space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="font-bold text-white">Bảo vệ ảnh đại diện & ảnh bìa</p>
                  <p className="text-[11px] text-[#9ca3af]">
                    Hạn chế tải xuống và sao chép ảnh hồ sơ trái phép.
                  </p>
                </div>
                <IOSToggleSwitch
                  checked={protectProfileMedia}
                  onChange={setProtectProfileMedia}
                  size="sm"
                  ariaLabel="Bảo vệ ảnh đại diện"
                />
              </div>

              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="font-bold text-white">Cho phép tìm theo email</p>
                  <p className="text-[11px] text-[#9ca3af]">
                    Người khác có thể tìm trang cá nhân của bạn qua email.
                  </p>
                </div>
                <IOSToggleSwitch
                  checked={allowEmailSearch}
                  onChange={setAllowEmailSearch}
                  size="sm"
                  ariaLabel="Tìm kiếm theo email"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <div className="space-y-1">
                  <label className="block font-bold text-[#d4d4d8]">Trạng thái hoạt động</label>
                  <select
                    value={presencePrivacy}
                    onChange={(e) => setPresencePrivacy(e.target.value as PresencePrivacy)}
                    className="w-full min-h-[36px] px-2.5 rounded-xl bg-[#181818] border border-white/10 text-xs font-bold text-white"
                  >
                    <option value="everyone">Mọi người</option>
                    <option value="followers">Người theo dõi</option>
                    <option value="nobody">Ẩn hoàn toàn</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="block font-bold text-[#d4d4d8]">Quyền riêng tư bài viết mặc định</label>
                  <select
                    value={profilePrivacy.defaultPostPrivacy}
                    onChange={(e) =>
                      setProfilePrivacy((prev) => ({
                        ...prev,
                        defaultPostPrivacy: e.target.value as PostPrivacy,
                      }))
                    }
                    className="w-full min-h-[36px] px-2.5 rounded-xl bg-[#181818] border border-white/10 text-xs font-bold text-white"
                  >
                    <option value="public">Công khai</option>
                    <option value="followers">Người theo dõi</option>
                    <option value="private">Chỉ mình tôi</option>
                  </select>
                </div>
              </div>
            </div>
          </div>
        )}

        {section === 'business' && (
          <div className="space-y-3">
            <div className="p-3 rounded-2xl bg-[#121212] border border-white/[0.08] space-y-2">
              <p className="font-bold text-white flex items-center gap-1.5">
                <Building2 className="w-4 h-4 text-[#FACC15]" />
                <span>Chế độ Trang Doanh Nghiệp</span>
              </p>
              <p className="text-[11px] text-[#9ca3af] leading-relaxed">
                Khi bật chế độ Trang doanh nghiệp, bạn có thể chỉ định thêm quản trị viên hoặc biên tập viên để hỗ trợ đăng bài viết, nhật ký và sự kiện trên trang này.
              </p>
              <select
                value={accountKind}
                onChange={(e) => setAccountKind(e.target.value as 'personal' | 'business')}
                className="w-full min-h-[36px] px-3 rounded-xl bg-[#181818] border border-white/10 text-xs font-bold text-white"
              >
                <option value="personal">Trang cá nhân</option>
                <option value="business">Trang doanh nghiệp</option>
              </select>
            </div>

            {accountKind === 'business' && (
              <div className="p-3 rounded-2xl bg-[#121212] border border-white/[0.08] space-y-3">
                <p className="font-bold text-white flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-emerald-400" />
                  <span>Phân quyền quản trị trang ({businessAdmins.length})</span>
                </p>

                {businessAdmins.length > 0 && (
                  <div className="divide-y divide-white/[0.08]">
                    {businessAdmins.map((admin) => (
                      <div key={admin.uid} className="py-2 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <Avatar src={admin.avatarUrl} name={admin.name || admin.uid} size="sm" />
                          <div className="min-w-0">
                            <p className="font-bold text-white truncate">{admin.name || admin.uid}</p>
                            {admin.username && (
                              <p className="text-[11px] text-[#9ca3af] truncate">@{admin.username}</p>
                            )}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <select
                            value={admin.role}
                            onChange={(e) => {
                              const nextRole = e.target.value as BusinessAdminRole;
                              setBusinessAdmins((prev) =>
                                prev.map((a) => (a.uid === admin.uid ? { ...a, role: nextRole } : a))
                              );
                            }}
                            className="min-h-[30px] px-2 rounded-lg bg-[#181818] border border-white/10 text-[11px] font-bold text-white"
                          >
                            <option value="admin">Quản trị viên</option>
                            <option value="editor">Biên tập viên</option>
                          </select>
                          <button
                            type="button"
                            onClick={() =>
                              setBusinessAdmins((prev) => prev.filter((a) => a.uid !== admin.uid))
                            }
                            className="p-1.5 text-red-400 hover:bg-red-500/10 rounded-lg"
                            aria-label="Gỡ quản trị viên"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                <div className="space-y-2 pt-1 border-t border-white/[0.08]">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-[#9ca3af] absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={adminQuery}
                      onChange={(e) => setAdminQuery(e.target.value)}
                      placeholder="Tìm thành viên theo tên hoặc @username để cấp quyền..."
                      className="w-full min-h-[34px] pl-8 pr-3 rounded-xl bg-[#181818] border border-white/10 text-xs text-white"
                    />
                  </div>

                  {searchingAdmins && (
                    <p className="text-[11px] text-[#9ca3af]">Đang tìm thành viên...</p>
                  )}

                  {adminSearchResults.length > 0 && (
                    <div className="max-h-36 overflow-y-auto divide-y divide-white/[0.08]">
                      {adminSearchResults.map((u) => {
                        const already = businessAdmins.some((a) => a.uid === u.id);
                        return (
                          <div key={u.id} className="py-2 flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <Avatar src={u.avatarUrl} name={u.name} size="sm" />
                              <div className="min-w-0">
                                <p className="font-bold text-white truncate">{u.name}</p>
                                <p className="text-[11px] text-[#9ca3af] truncate">@{u.username}</p>
                              </div>
                            </div>
                            <button
                              type="button"
                              disabled={already}
                              onClick={() => handleAddAdmin(u, 'admin')}
                              className="min-h-[30px] px-2.5 rounded-lg tami-fire-gradient text-white font-bold inline-flex items-center gap-1 disabled:opacity-45"
                            >
                              <UserPlus strokeWidth={TAMI_ICON_STROKE} className="w-3 h-3" />
                              <span>{already ? 'Đã thêm' : 'Cấp quyền'}</span>
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {errorMsg && (
          <p className="text-xs font-semibold text-red-400" role="alert">
            {errorMsg}
          </p>
        )}

        <div className="flex items-center justify-end gap-2 pt-3 border-t border-white/[0.08]">
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="min-h-[38px] px-4 rounded-xl bg-white/[0.06] font-bold text-[#d4d4d8]"
          >
            Hủy
          </button>
          <GradientButton type="submit" size="sm" disabled={saving}>
            {saving ? 'Đang lưu...' : 'Lưu thay đổi'}
          </GradientButton>
        </div>
      </form>
    </Modal>
  );
}
