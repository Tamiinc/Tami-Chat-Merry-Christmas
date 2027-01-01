import React from 'react';
import { Check, Cloud } from 'lucide-react';
import {
  TAMI_AI_LOGO_FALLBACK,
  TAMI_AI_LOGO_URL,
  type TamiSubPlanId,
} from '@/src/lib/ai/aiPreferences';

interface PlanBenefit {
  title: string;
  desc: string;
}

interface TamiPlanCardSpec {
  id: Exclude<TamiSubPlanId, 'free'>;
  tierName: 'Plus' | 'Pro' | 'Ultra';
  recommended?: boolean;
  storageLabel: string;
  oldPrice?: string;
  pricePrefix?: string;
  priceText: string;
  subPriceNote?: string;
  ctaLabel: string;
  primaryBenefits: PlanBenefit[];
  dailyGroupTitle: string;
  dailyBenefits: PlanBenefit[];
}

const TAMI_SUB_PLANS: readonly TamiPlanCardSpec[] = [
  {
    id: 'plus',
    tierName: 'Plus',
    recommended: true,
    storageLabel: 'Bộ nhớ 400 GB',
    oldPrice: '132.000 đ',
    priceText: '33.000 đ',
    subPriceNote: 'Sau đó là trong 3 tháng/132.000 đ/tháng',
    ctaLabel: 'Đăng ký Tami AI Plus',
    primaryBenefits: [
      {
        title: 'Quyền truy cập rộng hơn vào Tami AI',
        desc: 'Tận hưởng hạn mức sử dụng gấp đôi so với bản miễn phí.',
      },
      {
        title: 'Quyền sử dụng mô hình Oxygen 6.1 & Iron 6.5',
        desc: 'Tốc độ phản hồi nhanh và xử lý mượt mà các tác vụ thường ngày.',
      },
    ],
    dailyGroupTitle: 'Phù hợp nhất cho các nhiệm vụ hằng ngày',
    dailyBenefits: [
      {
        title: 'Năng suất',
        desc: 'Lưu trữ ký ức AI mở rộng, tóm tắt tài liệu và viết nội dung nhanh hơn.',
      },
      {
        title: 'Sáng tạo',
        desc: 'Biến ý tưởng thành hiện thực với tính năng tạo hình ảnh Tami AI.',
      },
    ],
  },
  {
    id: 'pro',
    tierName: 'Pro',
    storageLabel: 'Bộ nhớ 5 TB',
    oldPrice: '489.000 đ',
    priceText: '244.500 đ',
    subPriceNote: 'Sau đó là trong 2 tháng/489.000 đ/tháng',
    ctaLabel: 'Đăng ký Tami AI Pro',
    primaryBenefits: [
      {
        title: 'Quyền truy cập mở rộng vào Tami AI',
        desc: 'Tận hưởng hạn mức sử dụng cao gấp 4 lần so với bản miễn phí.',
      },
      {
        title: 'Phân tích sâu với Silver 6.7 & Radon 8.0',
        desc: 'Hiệu suất đột phá cho các quy trình công việc và phân tích phức tạp.',
      },
      {
        title: 'Tăng tốc xử lý AI siêu nhanh Beta',
        desc: 'Ưu tiên đường truyền phản hồi tốc độ cao và bộ nhớ ký ức AI dài hạn.',
      },
    ],
    dailyGroupTitle: 'Phù hợp nhất cho nhà sáng tạo muốn tăng năng suất',
    dailyBenefits: [
      {
        title: 'Năng suất',
        desc: 'Hoàn thành nhiều việc hơn với bộ nhớ 5 TB đồng bộ trên Tami Cloud.',
      },
      {
        title: 'Sáng tạo',
        desc: 'Tạo ảnh chất lượng cao và phân tích tệp đính kèm không giới hạn.',
      },
      {
        title: 'Lập trình',
        desc: 'Tăng hiệu quả lập trình hằng ngày với công cụ phân tích và sửa lỗi mã.',
      },
    ],
  },
  {
    id: 'ultra',
    tierName: 'Ultra',
    storageLabel: 'Bộ nhớ 20 TB',
    pricePrefix: 'Giá từ',
    priceText: '2.250.000 đ',
    ctaLabel: 'Đăng ký Tami AI Ultra',
    primaryBenefits: [
      {
        title: 'Hạn mức sử dụng cao gấp 5 lần so với gói Pro',
        desc: 'Thoải mái nghiên cứu, xử lý tài liệu lớn và hỏi đáp chuyên sâu.',
      },
      {
        title: 'Toàn quyền mô hình Radon 8.0 & Silver 6.7',
        desc: 'Tối ưu vượt trội cho lập trình hệ thống, kiểm thử và nghiên cứu khoa học.',
      },
      {
        title: 'Bộ nhớ ký ức AI & Tami Cloud tối đa',
        desc: 'Không gian lưu trữ 20 TB bảo mật cùng ưu tiên tính năng thử nghiệm mới.',
      },
    ],
    dailyGroupTitle: 'Phù hợp nhất cho nhà phát triển và chuyên gia',
    dailyBenefits: [
      {
        title: 'Năng suất tối đa',
        desc: 'Hạn mức cao gấp 5 lần gói Pro với tốc độ phản hồi ổn định liên tục.',
      },
      {
        title: 'Sáng tạo chuyên nghiệp',
        desc: 'Khám phá giới hạn mới với mô hình xử lý hình ảnh và văn bản nâng cao.',
      },
      {
        title: 'Lập trình & Nghiên cứu',
        desc: 'Phân tích codebase quy mô lớn, tổng hợp tài liệu và gỡ lỗi chuyên sâu.',
      },
      {
        title: 'Trải nghiệm sớm tính năng mới',
        desc: 'Quyền ưu tiên dùng thử các bản cập nhật Tami AI Beta mới nhất.',
      },
    ],
  },
];

function TamiAiMiniLogo() {
  return (
    <img
      src={TAMI_AI_LOGO_URL}
      onError={(e) => {
        const img = e.currentTarget as HTMLImageElement;
        if (!img.dataset.fallbackUsed) {
          img.dataset.fallbackUsed = '1';
          img.src = TAMI_AI_LOGO_FALLBACK;
        }
      }}
      alt="Tami AI"
      className="w-5 h-5 object-contain shrink-0"
      draggable={false}
    />
  );
}

interface TamiAiPlanCardsProps {
  selectedPlan: TamiSubPlanId;
  onSelectPlan: (planId: Exclude<TamiSubPlanId, 'free'>) => void;
}

export function TamiAiPlanCards({ selectedPlan, onSelectPlan }: TamiAiPlanCardsProps) {
  return (
    <div className="space-y-4">
      {TAMI_SUB_PLANS.map((plan) => {
        const isCurrent = selectedPlan === plan.id;

        const cardWrapperStyle: React.CSSProperties =
          plan.id === 'plus'
            ? {
                background:
                  'linear-gradient(180deg, rgba(59,130,246,0.95) 0%, rgba(96,165,250,0.65) 100%)',
              }
            : plan.id === 'pro'
              ? {
                  background:
                    'linear-gradient(135deg, #ef4444 0%, #f97316 55%, #fb923c 100%)',
                }
              : {
                  background:
                    'linear-gradient(135deg, #7dd3fc 0%, #93c5fd 45%, #f9a8d4 100%)',
                };

        const tierTextClass =
          plan.id === 'plus'
            ? 'text-[#5b9bff]'
            : plan.id === 'pro'
              ? 'bg-gradient-to-r from-[#ef4444] via-[#f97316] to-[#fb923c] bg-clip-text text-transparent'
              : 'bg-gradient-to-r from-[#7dd3fc] via-[#93c5fd] to-[#f472b6] bg-clip-text text-transparent';

        const ctaButtonClass =
          plan.id === 'plus'
            ? 'bg-[#a8c7fa] hover:bg-[#b8d2fb] text-[#082f69]'
            : plan.id === 'pro'
              ? 'bg-gradient-to-r from-[#ef4444] via-[#f97316] to-[#fb923c] hover:brightness-105 text-white'
              : 'bg-gradient-to-r from-[#7dd3fc] via-[#a5b4fc] to-[#f9a8d4] hover:brightness-105 text-[#0f172a]';

        return (
          <div
            key={plan.id}
            className="rounded-[24px] p-[1.5px] shadow-md"
            style={cardWrapperStyle}
          >
            <div className="rounded-[22.5px] bg-[#14171d] text-[#f1f5f9] p-5 space-y-4">
              {/* Top header */}
              <div className="space-y-2">
                {plan.recommended && (
                  <p className="text-[11px] font-bold tracking-wider uppercase text-[#5b9bff]">
                    ĐỀ XUẤT
                  </p>
                )}

                <h3 className="text-[24px] font-bold tracking-tight leading-none">
                  <span className="text-white">Tami AI </span>
                  <span className={tierTextClass}>{plan.tierName}</span>
                </h3>

                <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/[0.08] text-xs font-semibold text-white/90">
                  <Cloud className="w-3.5 h-3.5 text-white/80" />
                  <span>{plan.storageLabel}</span>
                </div>
              </div>

              {/* Pricing */}
              <div className="space-y-0.5 tabular-nums">
                {plan.oldPrice && (
                  <p className="text-xs text-white/55 line-through font-medium">
                    {plan.oldPrice}
                  </p>
                )}
                {plan.pricePrefix && (
                  <p className="text-xs text-white/70 font-medium">{plan.pricePrefix}</p>
                )}
                <p className="flex items-baseline gap-1">
                  <span
                    className={`text-[28px] font-extrabold tracking-tight leading-tight ${
                      plan.oldPrice ? 'text-[#59d26c]' : 'text-white'
                    }`}
                  >
                    {plan.priceText}
                  </span>
                  <span className="text-sm font-medium text-white/75">/tháng</span>
                </p>
                {plan.subPriceNote && (
                  <p className="text-xs text-white/65">{plan.subPriceNote}</p>
                )}
              </div>

              {/* CTA */}
              <button
                type="button"
                onClick={() => onSelectPlan(plan.id)}
                className={`w-full min-h-[44px] px-5 rounded-full text-sm font-bold transition-all active:scale-[0.99] cursor-pointer ${ctaButtonClass}`}
              >
                {isCurrent ? `Đang chọn Tami AI ${plan.tierName}` : plan.ctaLabel}
              </button>

              {/* Tami AI Logo + Benefits */}
              <div className="space-y-3 pt-1">
                <div className="flex items-center gap-2">
                  <TamiAiMiniLogo />
                  <span className="text-sm font-bold text-white">Tami AI</span>
                </div>

                <ul className="space-y-3">
                  {plan.primaryBenefits.map((b) => (
                    <li key={b.title} className="flex items-start gap-3">
                      <Check className="w-4 h-4 text-white/90 shrink-0 mt-0.5" />
                      <div className="min-w-0 space-y-0.5">
                        <p className="text-[13.5px] font-bold text-white leading-snug">
                          {b.title}
                        </p>
                        <p className="text-xs text-white/65 leading-relaxed">{b.desc}</p>
                      </div>
                    </li>
                  ))}
                </ul>

                <div className="pt-2 border-t border-white/10 space-y-3">
                  <p className="text-[13px] font-semibold text-white/90">
                    {plan.dailyGroupTitle}
                  </p>
                  <ul className="space-y-3">
                    {plan.dailyBenefits.map((b) => (
                      <li key={b.title} className="flex items-start gap-3">
                        <Check className="w-4 h-4 text-white/90 shrink-0 mt-0.5" />
                        <div className="min-w-0 space-y-0.5">
                          <p className="text-[13.5px] font-bold text-white leading-snug">
                            {b.title}
                          </p>
                          <p className="text-xs text-white/65 leading-relaxed">{b.desc}</p>
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
