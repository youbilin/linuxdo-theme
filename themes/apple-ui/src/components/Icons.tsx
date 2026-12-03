interface IconProps {
  size?: number;
  class?: string;
}

const base = (size = 16) => ({
  width: size,
  height: size,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  'stroke-width': 1.85,
  'stroke-linecap': 'round' as const,
  'stroke-linejoin': 'round' as const,
});

export function IconSearch({ size = 16, class: cls }: IconProps) {
  return (
    <svg {...base(size)} class={cls}>
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.5-3.5" />
    </svg>
  );
}

export function IconBell({ size = 16, class: cls }: IconProps) {
  return (
    <svg {...base(size)} class={cls}>
      <path d="M18 8a6 6 0 1 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
      <path d="M13.73 21a2 2 0 0 1-3.46 0" />
    </svg>
  );
}

export function IconPlus({ size = 16, class: cls }: IconProps) {
  return (
    <svg {...base(size)} class={cls}>
      <path d="M12 5v14M5 12h14" />
    </svg>
  );
}

export function IconClose({ size = 16, class: cls }: IconProps) {
  return (
    <svg {...base(size)} class={cls}>
      <path d="M18 6 6 18M6 6l12 12" />
    </svg>
  );
}

export function IconRefresh({ size = 16, class: cls }: IconProps) {
  return (
    <svg {...base(size)} class={cls}>
      <path d="M21 12a9 9 0 1 1-2.64-6.36L21 8" />
      <path d="M21 3v5h-5" />
    </svg>
  );
}

export function IconSun({ size = 16, class: cls }: IconProps) {
  return (
    <svg {...base(size)} class={cls}>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
    </svg>
  );
}

export function IconMoon({ size = 16, class: cls }: IconProps) {
  return (
    <svg {...base(size)} class={cls}>
      <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
    </svg>
  );
}

export function IconSettings({ size = 16, class: cls }: IconProps) {
  return (
    <svg {...base(size)} class={cls}>
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.01a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51h.01a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.01a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
    </svg>
  );
}

export function IconBookmark({ size = 16, filled = false, class: cls }: IconProps & { filled?: boolean }) {
  return (
    <svg {...base(size)} fill={filled ? 'currentColor' : 'none'} class={cls}>
      <path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z" />
    </svg>
  );
}

export function IconFlame({ size = 16, class: cls }: IconProps) {
  return (
    <svg {...base(size)} class={cls}>
      <path d="M12 2c.5 4-2 6-2 9a4 4 0 0 0 8 0c0-3-2-5-2-7 2.5 1.5 5 5 5 9a9 9 0 1 1-18 0c0-4.5 3.5-8 9-11z" />
    </svg>
  );
}

export function IconChevronDown({ size = 16, class: cls }: IconProps) {
  return (
    <svg {...base(size)} class={cls}>
      <path d="m6 9 6 6 6-6" />
    </svg>
  );
}

export function IconChevronUp({ size = 16, class: cls }: IconProps) {
  return (
    <svg {...base(size)} class={cls}>
      <path d="m18 15-6-6-6 6" />
    </svg>
  );
}

export function IconArrowUpToLine({ size = 14, class: cls }: IconProps) {
  return (
    <svg {...base(size)} class={cls}>
      <path d="M5 4h14" />
      <path d="m18 14-6-6-6 6" />
      <path d="M12 8v12" />
    </svg>
  );
}

export function IconArrowDownToLine({ size = 14, class: cls }: IconProps) {
  return (
    <svg {...base(size)} class={cls}>
      <path d="M12 4v12" />
      <path d="m6 10 6 6 6-6" />
      <path d="M5 20h14" />
    </svg>
  );
}

export function IconExpand({ size = 16, class: cls }: IconProps) {
  return (
    <svg {...base(size)} class={cls}>
      <path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7" />
    </svg>
  );
}

export function IconDownload({ size = 16, class: cls }: IconProps) {
  return (
    <svg {...base(size)} class={cls}>
      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
      <path d="m7 10 5 5 5-5M12 15V3" />
    </svg>
  );
}

export function IconExternal({ size = 14, class: cls }: IconProps) {
  return (
    <svg {...base(size)} class={cls}>
      <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
      <path d="M15 3h6v6M10 14 21 3" />
    </svg>
  );
}

export function IconReply({ size = 15, class: cls }: IconProps) {
  return (
    <svg {...base(size)} class={cls}>
      <path d="M9 17 4 12l5-5" />
      <path d="M20 18v-2a4 4 0 0 0-4-4H4" />
    </svg>
  );
}

export function IconImage({ size = 16, class: cls }: IconProps) {
  return (
    <svg {...base(size)} class={cls}>
      <rect x="3" y="3" width="18" height="18" rx="2" />
      <circle cx="8.5" cy="8.5" r="1.5" />
      <path d="m21 15-5-5L5 21" />
    </svg>
  );
}

export function IconSend({ size = 15, class: cls }: IconProps) {
  return (
    <svg {...base(size)} class={cls}>
      <path d="m22 2-7 20-4-9-9-4Z" />
      <path d="M22 2 11 13" />
    </svg>
  );
}

export function IconUser({ size = 16, class: cls }: IconProps) {
  return (
    <svg {...base(size)} class={cls}>
      <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
      <circle cx="12" cy="7" r="4" />
    </svg>
  );
}

export function IconMessage({ size = 15, class: cls }: IconProps) {
  return (
    <svg {...base(size)} class={cls}>
      <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
    </svg>
  );
}

export function IconSparkles({ size = 15, class: cls }: IconProps) {
  return (
    <svg {...base(size)} class={cls}>
      <path d="m12 3 1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9Z" />
    </svg>
  );
}

export function IconCheck({ size = 15, class: cls }: IconProps) {
  return (
    <svg {...base(size)} class={cls}>
      <path d="M20 6 9 17l-5-5" />
    </svg>
  );
}

export function IconTrash({ size = 15, class: cls }: IconProps) {
  return (
    <svg {...base(size)} class={cls}>
      <path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6" />
    </svg>
  );
}

export function IconSmile({ size = 15, class: cls }: IconProps) {
  return (
    <svg {...base(size)} class={cls}>
      <circle cx="12" cy="12" r="9" />
      <path d="M8 14s1.5 2 4 2 4-2 4-2M9 9h.01M15 9h.01" />
    </svg>
  );
}

export function IconEdit({ size = 15, class: cls }: IconProps) {
  return (
    <svg {...base(size)} class={cls}>
      <path d="M12 20h9" />
      <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" />
    </svg>
  );
}

export function IconCoins({ size = 15, class: cls }: IconProps) {
  return (
    <svg {...base(size)} class={cls}>
      <circle cx="9" cy="9" r="6" />
      <path d="M15.47 10.12A6 6 0 1 1 10.12 15.47" />
      <path d="M9 6.5v5M7.5 8h3" />
    </svg>
  );
}

export function IconAward({ size = 15, class: cls }: IconProps) {
  return (
    <svg {...base(size)} class={cls}>
      <circle cx="12" cy="8" r="6" />
      <path d="M15.477 12.89 17 22l-5-3-5 3 1.523-9.11" />
    </svg>
  );
}

export function IconRocket({ size = 14, class: cls }: IconProps) {
  return (
    <svg {...base(size)} class={cls}>
      <path d="M4.5 16.5c-1.5 1.26-2 5-2 5s3.74-.5 5-2c.71-.84.7-2.13-.09-2.91a2.18 2.18 0 0 0-2.91-.09z" />
      <path d="m12 15-3-3a22 22 0 0 1 2-3.95A12.88 12.88 0 0 1 22 2c0 2.72-.78 7.5-6 11a22.35 22.35 0 0 1-4 2z" />
      <path d="M9 12H4s.55-3.03 2-4c1.62-1.08 5 0 5 0" />
      <path d="M12 15v5s3.03-.55 4-2c1.08-1.62 0-5 0-5" />
    </svg>
  );
}

export function IconCompass({ size = 15, class: cls }: IconProps) {
  return (
    <svg {...base(size)} class={cls}>
      <circle cx="12" cy="12" r="9" />
      <polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76" />
    </svg>
  );
}
