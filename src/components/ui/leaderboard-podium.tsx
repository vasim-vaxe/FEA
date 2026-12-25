import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { Crown } from 'lucide-react';
import { cn } from '../../lib/utils';

export interface LeaderboardRanking {
  userId: string;
  userName: string | null;
  rank: number;
  value: number;
  avatarUrl?: string | null;
}

const podiumVariants = cva('flex items-end justify-center gap-4', {
  variants: {
    size: {
      sm: 'gap-2',
      default: 'gap-4',
      lg: 'gap-6',
    },
  },
  defaultVariants: {
    size: 'default',
  },
});

const PODIUM_CONFIG = {
  1: {
    icon: Crown,
    color: 'text-amber-700',
    crownColor: 'text-amber-500',
    bg: 'bg-amber-100',
    avatarBg: 'bg-[#2563EB] text-white',
    height: 'h-32',
    heightSm: 'h-24',
    heightLg: 'h-40',
  },
  2: {
    icon: Crown,
    color: 'text-slate-700',
    crownColor: 'text-slate-500',
    bg: 'bg-slate-100',
    avatarBg: 'bg-[#F1F5F9] text-[#111827] border border-[#E5E7EB]',
    height: 'h-24',
    heightSm: 'h-20',
    heightLg: 'h-32',
  },
  3: {
    icon: Crown,
    color: 'text-orange-700',
    crownColor: 'text-orange-500',
    bg: 'bg-orange-100',
    avatarBg: 'bg-[#F1F5F9] text-[#111827] border border-[#E5E7EB]',
    height: 'h-20',
    heightSm: 'h-16',
    heightLg: 'h-28',
  },
} as const;

export interface LeaderboardPodiumProps
  extends React.HTMLAttributes<HTMLDivElement>,
    VariantProps<typeof podiumVariants> {
  rankings: LeaderboardRanking[];
  showValue?: boolean;
  showAvatar?: boolean;
  medalStyle?: 'classic' | 'modern' | 'minimal';
  unit?: string;
}

function getInitials(name: string): string {
  return name
    .split(' ')
    .map((n) => n[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
}

const LeaderboardPodium = React.forwardRef<HTMLDivElement, LeaderboardPodiumProps>(
  (
    {
      className,
      size,
      rankings,
      showValue = true,
      showAvatar = true,
      medalStyle = 'classic',
      unit = '',
      ...props
    },
    ref
  ) => {
    const top3 = rankings.slice(0, 3);
    const podiumOrder = [
      top3.find((r) => r.rank === 2),
      top3.find((r) => r.rank === 1),
      top3.find((r) => r.rank === 3),
    ].filter(Boolean) as LeaderboardRanking[];

    if (podiumOrder.length === 0) {
      return null;
    }

    const avatarSize = {
      sm: 'h-10 w-10 text-xs',
      default: 'h-14 w-14 text-sm',
      lg: 'h-20 w-20 text-xl',
    }[size ?? 'default'];

    const iconSize = {
      sm: 'h-4 w-4',
      default: 'h-5 w-5',
      lg: 'h-6 w-6',
    }[size ?? 'default'];

    const textSize = {
      sm: 'text-xs',
      default: 'text-sm',
      lg: 'text-base',
    }[size ?? 'default'];

    return (
      <div
        ref={ref}
        className={cn(podiumVariants({ size }), className)}
        role="list"
        aria-label="Top 3 rankings"
        {...props}
      >
        {podiumOrder.map((ranking, idx) => {
          const config = PODIUM_CONFIG[ranking.rank as 1 | 2 | 3];
          if (!config) return null;

          const displayName = ranking.userName || `User ${ranking.userId.slice(0, 6)}`;
          const podiumHeight = {
            sm: config.heightSm,
            default: config.height,
            lg: config.heightLg,
          }[size ?? 'default'];

          const itemLabel = `Rank ${ranking.rank}: ${displayName}${
            showValue ? `, ${ranking.value.toLocaleString()}${unit}` : ''
          }`;

          return (
            <div
              key={ranking.userId}
              role="listitem"
              aria-label={itemLabel}
              style={{ animationDelay: `${idx * 80}ms` }}
              className="flex flex-col items-center animate-pop-in"
            >
              {/* Avatar with crown */}
              <div className="relative mb-2" aria-hidden="true">
                {showAvatar && ranking.avatarUrl ? (
                  <img
                    src={ranking.avatarUrl}
                    alt={`${displayName} avatar`}
                    className={cn('rounded-full object-cover', avatarSize)}
                  />
                ) : showAvatar ? (
                  <div
                    className={cn(
                      'flex items-center justify-center rounded-full font-semibold',
                      avatarSize,
                      config.avatarBg
                    )}
                  >
                    {getInitials(displayName)}
                  </div>
                ) : (
                  <div
                    className={cn(
                      'flex items-center justify-center rounded-full',
                      avatarSize,
                      config.bg
                    )}
                  >
                    <config.icon className={cn(iconSize, config.crownColor)} />
                  </div>
                )}

                {medalStyle !== 'minimal' && (
                  <div
                    className={cn(
                      'bg-white border border-[#EAECEF] absolute -right-1 -bottom-1 flex items-center justify-center rounded-full shadow-xs',
                      size === 'sm' ? 'h-5 w-5' : size === 'lg' ? 'h-8 w-8' : 'h-6 w-6'
                    )}
                  >
                    <config.icon
                      className={cn(
                        config.crownColor,
                        ranking.rank === 1 && 'animate-float',
                        size === 'sm' ? 'h-3 w-3' : size === 'lg' ? 'h-5 w-5' : 'h-3.5 w-3.5'
                      )}
                    />
                  </div>
                )}
              </div>

              {/* Name */}
              <span
                className={cn('max-w-24 truncate text-center font-medium text-[#111827]', textSize)}
                title={displayName}
              >
                {displayName}
              </span>

              {/* Value */}
              {showValue && (
                <span
                  className={cn(
                    'text-[#64748B] tabular-nums',
                    size === 'sm' ? 'text-xs' : 'text-xs font-medium'
                  )}
                >
                  {ranking.value.toFixed(2)}
                  {unit}
                </span>
              )}

              {/* Podium block */}
              <div
                aria-hidden="true"
                className={cn(
                  'mt-2 w-22 rounded-t-lg transition-all',
                  size === 'sm' && 'w-20',
                  size === 'lg' && 'w-24',
                  podiumHeight,
                  config.bg,
                  medalStyle === 'modern' && 'rounded-t-xl'
                )}
              >
                <div className={cn('flex h-8 items-center justify-center font-bold', config.color)}>
                  {ranking.rank}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    );
  }
);
LeaderboardPodium.displayName = 'LeaderboardPodium';

export { LeaderboardPodium, podiumVariants };
