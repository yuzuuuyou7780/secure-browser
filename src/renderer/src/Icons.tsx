// 統一感のあるラインアイコン(絵文字を廃止)。currentColor で色は親に追従。
interface P {
  size?: number
}
const base = (size = 18): React.SVGProps<SVGSVGElement> => ({
  width: size,
  height: size,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const
})

export const IconBack = ({ size }: P): JSX.Element => (
  <svg {...base(size)}>
    <path d="M15 18l-6-6 6-6" />
  </svg>
)
export const IconForward = ({ size }: P): JSX.Element => (
  <svg {...base(size)}>
    <path d="M9 18l6-6-6-6" />
  </svg>
)
export const IconReload = ({ size }: P): JSX.Element => (
  <svg {...base(size)}>
    <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
    <path d="M3 3v5h5" />
  </svg>
)
export const IconHome = ({ size }: P): JSX.Element => (
  <svg {...base(size)}>
    <path d="M3 11l9-8 9 8" />
    <path d="M5 10v10h14V10" />
  </svg>
)
export const IconStar = ({ size, filled }: P & { filled?: boolean }): JSX.Element => (
  <svg {...base(size)} fill={filled ? 'currentColor' : 'none'}>
    <path d="M12 3l2.9 5.9 6.1.9-4.4 4.3 1 6.1L12 17.8 6.4 20.2l1-6.1L3 9.8l6.1-.9z" />
  </svg>
)
export const IconShield = ({ size }: P): JSX.Element => (
  <svg {...base(size)}>
    <path d="M12 3l8 3v6c0 4.5-3.2 7.8-8 9-4.8-1.2-8-4.5-8-9V6z" />
    <path d="M9 12l2 2 4-4" />
  </svg>
)
export const IconAudio = ({ size }: P): JSX.Element => (
  <svg {...base(size)}>
    <path d="M4 14v-2a8 8 0 0 1 16 0v2" />
    <rect x="2" y="13" width="4" height="7" rx="1.5" />
    <rect x="18" y="13" width="4" height="7" rx="1.5" />
  </svg>
)
export const IconChart = ({ size }: P): JSX.Element => (
  <svg {...base(size)}>
    <path d="M4 20V10M10 20V4M16 20v-8M22 20H2" />
  </svg>
)
export const IconSettings = ({ size }: P): JSX.Element => (
  <svg {...base(size)}>
    <circle cx="12" cy="12" r="3" />
    <path d="M19.4 15a1.6 1.6 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.6 1.6 0 0 0-2.7 1.1V21a2 2 0 0 1-4 0v-.1a1.6 1.6 0 0 0-2.7-1.1l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1A1.6 1.6 0 0 0 4.6 15H4a2 2 0 0 1 0-4h.1a1.6 1.6 0 0 0 1.1-2.7l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1A1.6 1.6 0 0 0 11 4.6V4a2 2 0 0 1 4 0v.1a1.6 1.6 0 0 0 2.7 1.1l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.6 1.6 0 0 0 1.1 2.7H21a2 2 0 0 1 0 4h-.1a1.6 1.6 0 0 0-1.5 1z" />
  </svg>
)
export const IconMenu = ({ size }: P): JSX.Element => (
  <svg {...base(size)}>
    <circle cx="12" cy="5" r="1.4" fill="currentColor" stroke="none" />
    <circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none" />
    <circle cx="12" cy="19" r="1.4" fill="currentColor" stroke="none" />
  </svg>
)
export const IconPlus = ({ size }: P): JSX.Element => (
  <svg {...base(size)}>
    <path d="M12 5v14M5 12h14" />
  </svg>
)
export const IconClose = ({ size }: P): JSX.Element => (
  <svg {...base(size)}>
    <path d="M6 6l12 12M18 6L6 18" />
  </svg>
)
export const IconWinMin = ({ size }: P): JSX.Element => (
  <svg {...base(size)}>
    <path d="M5 12h14" />
  </svg>
)
export const IconWinMax = ({ size }: P): JSX.Element => (
  <svg {...base(size)}>
    <rect x="5" y="5" width="14" height="14" rx="1.5" />
  </svg>
)
export const IconWinRestore = ({ size }: P): JSX.Element => (
  <svg {...base(size)}>
    <rect x="7" y="7" width="11" height="11" rx="1.5" />
    <path d="M9 7V5.5A1.5 1.5 0 0 1 10.5 4H18.5A1.5 1.5 0 0 1 20 5.5v8A1.5 1.5 0 0 1 18.5 15H17" />
  </svg>
)
export const IconSearch = ({ size }: P): JSX.Element => (
  <svg {...base(size)}>
    <circle cx="11" cy="11" r="7" />
    <path d="M21 21l-4-4" />
  </svg>
)
export const IconDownload = ({ size }: P): JSX.Element => (
  <svg {...base(size)}>
    <path d="M12 3v12" />
    <path d="M7 10l5 5 5-5" />
    <path d="M5 21h14" />
  </svg>
)
export const IconCamera = ({ size }: P): JSX.Element => (
  <svg {...base(size)}>
    <path d="M4 7h3l2-2h6l2 2h3v12H4z" />
    <circle cx="12" cy="13" r="3.5" />
  </svg>
)
export const IconRecord = ({ size }: P): JSX.Element => (
  <svg {...base(size)}>
    <circle cx="12" cy="12" r="8" />
    <circle cx="12" cy="12" r="3.5" fill="currentColor" stroke="none" />
  </svg>
)
export const IconMusic = ({ size }: P): JSX.Element => (
  <svg {...base(size)}>
    <path d="M9 18V6l11-2v12" />
    <circle cx="6" cy="18" r="2.5" />
    <circle cx="17" cy="16" r="2.5" />
  </svg>
)
export const IconPip = ({ size }: P): JSX.Element => (
  <svg {...base(size)}>
    <rect x="3" y="5" width="18" height="14" rx="2" />
    <rect x="12" y="11" width="7" height="5.5" rx="1" fill="currentColor" stroke="none" />
  </svg>
)
export const IconBookmarkBar = ({ size }: P): JSX.Element => (
  <svg {...base(size)}>
    <rect x="3" y="4" width="18" height="4" rx="1.5" />
    <path d="M8 12l2.5 2 2.5-2v6l-2.5-2L8 18z" />
  </svg>
)
export const IconMini = ({ size }: P): JSX.Element => (
  <svg {...base(size)}>
    <path d="M3 5h7" />
    <rect x="8" y="9" width="13" height="10" rx="2" />
    <path d="M12.5 12l4 2-4 2z" fill="currentColor" stroke="none" />
  </svg>
)
