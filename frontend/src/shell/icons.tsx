/**
 * Inline SVG icons, no icon font or icon package: an icon is ~10 lines of markup
 * and can be edited or deleted without touching a dependency.
 */
interface IconProps {
  size?: number;
}

const base = (size: number) => ({
  width: size,
  height: size,
  viewBox: '0 0 48 48',
  focusable: false as const,
  'aria-hidden': true as const,
});

export function CalculatorIcon({ size = 48 }: IconProps) {
  return (
    <svg {...base(size)}>
      <rect x="9" y="5" width="30" height="38" rx="5" fill="#3d4657" />
      <rect x="13" y="9" width="22" height="8" rx="2" fill="#c9f24d" />
      {[0, 1, 2].map((row) =>
        [0, 1, 2].map((col) => (
          <rect
            key={`${row}-${col}`}
            x={13 + col * 7.6}
            y={21 + row * 7.6}
            width="6"
            height="6"
            rx="1.5"
            fill="#8f9bb3"
          />
        )),
      )}
    </svg>
  );
}

export function NotepadIcon({ size = 48 }: IconProps) {
  return (
    <svg {...base(size)}>
      <rect x="8" y="5" width="32" height="38" rx="4" fill="#f4f6fb" />
      <rect x="8" y="5" width="32" height="8" rx="4" fill="#2f6fed" />
      <path d="M14 20h20M14 26h20M14 32h13" stroke="#98a4bd" strokeWidth="2.5" strokeLinecap="round" />
    </svg>
  );
}

export function StickiesIcon({ size = 48 }: IconProps) {
  return (
    <svg {...base(size)}>
      <rect x="8" y="8" width="26" height="26" rx="3" fill="#ffd83d" transform="rotate(-6 21 21)" />
      <rect x="16" y="14" width="24" height="24" rx="3" fill="#4ec97f" />
      <path d="M21 22h14M21 28h9" stroke="#1c6b40" strokeWidth="2.5" strokeLinecap="round" />
    </svg>
  );
}

export function FolderIcon({ size = 48 }: IconProps) {
  return (
    <svg {...base(size)}>
      <path
        d="M5 13a3 3 0 0 1 3-3h9l4 5h19a3 3 0 0 1 3 3v17a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3z"
        fill="#e8b23a"
      />
      <path d="M5 19h38v16a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3z" fill="#ffd166" />
    </svg>
  );
}

export function ChatIcon({ size = 48 }: IconProps) {
  return (
    <svg {...base(size)}>
      <path
        d="M6 10a4 4 0 0 1 4-4h20a4 4 0 0 1 4 4v14a4 4 0 0 1-4 4H17l-8 7v-7H10a4 4 0 0 1-4-4z"
        fill="#4bb3a5"
      />
      <circle cx="15" cy="17" r="2.2" fill="#0e1726" />
      <circle cx="23" cy="17" r="2.2" fill="#0e1726" />
      <circle cx="31" cy="17" r="2.2" fill="#0e1726" />
    </svg>
  );
}

/** Two cards and an arrow: the same words, once in each language. */
export function TranslatorIcon({ size = 48 }: IconProps) {
  return (
    <svg {...base(size)}>
      <rect x="4" y="9" width="26" height="22" rx="4" fill="#4bb3a5" />
      <path d="M9 16h13M9 21h13M9 26h8" stroke="#0e2b28" strokeWidth="2.4" strokeLinecap="round" />
      <rect x="19" y="19" width="25" height="21" rx="4" fill="#4b8ef0" />
      <path
        d="M24 25h15M24 30h15M24 35h9"
        stroke="#0d1b30"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
      <path d="M33 6v9m0 0l4-4m-4 4l-4-4" stroke="#c9f24d" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" fill="none" />
    </svg>
  );
}

/**
 * A page with a sentence on it and two cursors: a document, and the fact that
 * somebody else is in it.
 */
export function WorkspaceIcon({ size = 48 }: IconProps) {
  return (
    <svg {...base(size)}>
      <rect x="8" y="5" width="32" height="38" rx="4" fill="#f2f5fb" />
      <rect x="13" y="11" width="18" height="3" rx="1.5" fill="#2f3a4f" />
      <rect x="13" y="18" width="22" height="2.4" rx="1.2" fill="#9aa8bf" />
      <rect x="13" y="23" width="19" height="2.4" rx="1.2" fill="#9aa8bf" />
      <rect x="13" y="31" width="14" height="7" rx="2" fill="#dfe6f2" />
      <path d="M27 27l4 12 2.4-4.6 4.6-2.4z" fill="#2f6fed" />
      <path d="M14 30l3.4 9 2-3.6 3.6-2z" fill="#b0333a" />
    </svg>
  );
}

/**
 * NOTE IcePanel: góra lodowa — widać tylko czubek (kontekst C1), pod
 * wodą jest kontenerów i komponentów więcej, niż się za pierwszym razem widzi.
 */
export function IcePanelIcon({ size = 48 }: IconProps) {
  return (
    <svg {...base(size)}>
      <rect x="4" y="4" width="40" height="40" rx="8" fill="#12233d" />
      {/* czubek ponad lustrem wody */}
      <path d="M24 8 L31 21 L17 21 Z" fill="#bfe3ff" />
      {/* masa pod wodą — większa niż wierzchołek */}
      <path d="M17 21 L31 21 L38 34 L24 42 L10 34 Z" fill="#4b8ef0" opacity="0.85" />
      {/* tafla wody */}
      <path d="M6 21 Q12 19 18 21 T30 21 T42 21" stroke="#7fd4ff" strokeWidth="1.6" fill="none" />
      {/* warstwy C4 wewnątrz bryły */}
      <path d="M15 27 L33 27 M13 32 L35 32" stroke="#bfe3ff" strokeWidth="1.2" opacity="0.6" />
    </svg>
  );
}

/**
 * Projekt architektury: trzy węzły połączone konektorami na siatki —
 * diagram systemu, a nie dokument ani okno.
 */
export function ArchitectIcon({ size = 48 }: IconProps) {
  return (
    <svg {...base(size)}>
      <rect x="5" y="6" width="38" height="36" rx="5" fill="#17324d" />
      <path
        d="M5 14h38M5 24h38M5 34h38M15 6v36M27 6v36M37 6v36"
        stroke="#245074"
        strokeWidth="1"
        opacity="0.7"
      />
      <rect x="9" y="9" width="12" height="8" rx="2" fill="#4b8ef0" />
      <rect x="27" y="27" width="13" height="8" rx="2" fill="#5fd08a" />
      <ellipse cx="33" cy="14" rx="6.5" ry="4.5" fill="#f2b544" />
      <path
        d="M21 13h5.5M15 17v7.5a2 2 0 0 0 2 2h9.5M33 18.5v8"
        stroke="#cfe3ff"
        strokeWidth="1.8"
        fill="none"
        strokeLinecap="round"
      />
      <path d="M33 26.5l-2 3h4z" fill="#cfe3ff" />
    </svg>
  );
}

export function SzachalizatorIcon({ size = 48 }: IconProps) {
  return (
    <svg {...base(size)}>
      <rect x="5" y="5" width="38" height="38" rx="4" fill="#17202d" stroke="#7fb3ff" strokeWidth="2" />
      {[0, 1, 2, 3].map((row) =>
        [0, 1, 2, 3].map((col) => (
          <rect
            key={`${row}-${col}`}
            x={9 + col * 8}
            y={9 + row * 8}
            width="8"
            height="8"
            fill={(row + col) % 2 === 0 ? '#f0d9b5' : '#b58863'}
          />
        )),
      )}
      <path d="M17 17h14v14H17z" fill="#3977d5" opacity=".85" />
      <path d="M20 28l4-7 4 7" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function FilesIcon({ size = 48 }: IconProps) {
  return (
    <svg {...base(size)}>
      <path d="M11 6h17l9 9v27a3 3 0 0 1-3 3H11a3 3 0 0 1-3-3V9a3 3 0 0 1 3-3z" fill="#4b8ef0" />
      <path d="M28 6l9 9h-9z" fill="#a9caff" />
      <path
        d="M24 35V21m0 0l-5 5m5-5l5 5"
        stroke="#0e1726"
        strokeWidth="3"
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />
    </svg>
  );
}

/**
 * Seven game glyphs. They share one visual trick — a dark plate with the thing
 * itself on it — so a row of them reads as one family in the Gry folder.
 */
const plate = () => <rect x="7" y="7" width="34" height="34" rx="8" fill="#1d2637" />;

export function SnakeIcon({ size = 48 }: IconProps) {
  return (
    <svg {...base(size)}>
      {plate()}
      <path
        d="M14 34h8v-8h8v-8h8"
        stroke="#4ec97f"
        strokeWidth="5"
        strokeLinecap="round"
        fill="none"
      />
      <circle cx="36" cy="16" r="3.4" fill="#b6ff8f" />
      <circle cx="14" cy="16" r="4" fill="#ff5d5d" />
    </svg>
  );
}

export function TetrisIcon({ size = 48 }: IconProps) {
  return (
    <svg {...base(size)}>
      {plate()}
      <rect x="13" y="25" width="9" height="9" rx="2" fill="#4cc3ff" />
      <rect x="22" y="25" width="9" height="9" rx="2" fill="#4cc3ff" />
      <rect x="22" y="16" width="9" height="9" rx="2" fill="#4cc3ff" />
      <rect x="31" y="16" width="9" height="9" rx="2" fill="#4cc3ff" />
      <rect x="13" y="34" width="22" height="5" rx="2" fill="#ffd83d" />
    </svg>
  );
}

export function BubblesIcon({ size = 48 }: IconProps) {
  return (
    <svg {...base(size)}>
      {plate()}
      <circle cx="17" cy="17" r="6" fill="#ff5d5d" />
      <circle cx="30" cy="17" r="6" fill="#4cc3ff" />
      <circle cx="23" cy="28" r="6" fill="#ffd83d" />
      <circle cx="24" cy="38" r="4.5" fill="#5ddc7f" />
    </svg>
  );
}

export function HexagonIcon({ size = 48 }: IconProps) {
  return (
    <svg {...base(size)}>
      {plate()}
      <path
        d="M24 9 37 16.5v15L24 39 11 31.5v-15z"
        fill="#0e2233"
        stroke="#5ad1ff"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <circle cx="19" cy="30" r="4" fill="#ff5d5d" />
      <circle cx="28" cy="30" r="4" fill="#4cc3ff" />
      <circle cx="24" cy="21" r="4" fill="#ffd83d" />
    </svg>
  );
}

export function GalagaIcon({ size = 48 }: IconProps) {
  return (
    <svg {...base(size)}>
      {plate()}
      <rect x="9" y="9" width="30" height="30" rx="3" fill="#070a12" />
      <g fill="#ffd23f">
        <rect x="13" y="13" width="5" height="4" />
        <rect x="22" y="13" width="5" height="4" />
        <rect x="31" y="13" width="5" height="4" />
      </g>
      <g fill="#ff5ad1">
        <rect x="13" y="20" width="5" height="4" />
        <rect x="22" y="20" width="5" height="4" />
        <rect x="31" y="20" width="5" height="4" />
      </g>
      <g fill="#5ad1ff">
        <rect x="18" y="27" width="4" height="4" />
        <rect x="27" y="27" width="4" height="4" />
        <path d="M24 32l3 6h-6z" />
      </g>
    </svg>
  );
}

export function GraveyardIcon({ size = 48 }: IconProps) {
  return (
    <svg {...base(size)}>
      {plate()}
      <rect x="9" y="9" width="30" height="30" rx="3" fill="#0a1620" />
      {/* Księżyc w nowiu — to on trzyma blask nad całym stołem. */}
      <circle cx="31" cy="16" r="4.2" fill="#e8f0d8" />
      <circle cx="29" cy="14.6" r="3.6" fill="#0a1620" />
      {/* Nagrobek z krzyzem. */}
      <path d="M14 36.5V23.5a6.4 6.4 0 0 1 12.8 0v13z" fill="#93a7b6" stroke="#25333e" strokeWidth="1.4" />
      <path d="M20.4 25.6v6.2M17.8 28.2h5.2" stroke="#3a4c5c" strokeWidth="1.7" strokeLinecap="round" />
      {/* Suchy krzak po prawej — ten sam motyw co w tle planszy. */}
      <path
        d="M32.6 36.5v-7m0 2.4 2.8-2.4m-2.8 4.2-2.8-2.6"
        stroke="#5f7686"
        strokeWidth="1.3"
        strokeLinecap="round"
      />
      <rect x="10" y="36" width="28" height="3.2" rx="1.4" fill="#435665" />
    </svg>
  );
}

export function BoulderDashIcon({ size = 48 }: IconProps) {
  return (
    <svg {...base(size)}>
      {plate()}
      {/* Ziemia w jaskini. */}
      <rect x="11" y="11" width="26" height="26" rx="3" fill="#7a4a21" />
      <rect x="11" y="11" width="26" height="4" rx="2" fill="#8a5a2b" />
      {/* Głaz z kraterkami. */}
      <circle cx="19.5" cy="28" r="7" fill="#9a8468" stroke="#4a3c2e" strokeWidth="1.2" />
      <circle cx="17.5" cy="26" r="1.7" fill="#6a5a48" />
      <circle cx="21.5" cy="30" r="1.4" fill="#6a5a48" />
      {/* Diament. */}
      <path d="M31 14l5 4.5-5 9-5-9z" fill="#7fd8ff" />
      <path d="M26 18.5h10M31 14v13.5" stroke="#d9f6ff" strokeWidth="0.9" />
    </svg>
  );
}

export function HashiIcon({ size = 48 }: IconProps) {
  return (
    <svg {...base(size)}>
      {plate()}
      {/* Dwie wyspy i podwójny most między nimi — cała gra w jednym geście. */}
      <path d="M17 24h14" stroke="#e6c389" strokeWidth="2.6" strokeLinecap="round" />
      <path d="M24 17v14" stroke="#e6c389" strokeWidth="2.6" strokeLinecap="round" />
      <circle cx="17" cy="24" r="6" fill="#4b6070" stroke="#7d97a9" strokeWidth="1.6" />
      <circle cx="31" cy="24" r="6" fill="#1c7a4d" stroke="#4fd28a" strokeWidth="1.6" />
      <circle cx="24" cy="17" r="5" fill="#8d2b33" stroke="#ff6b74" strokeWidth="1.5" />
      <text x="17" y="27.2" textAnchor="middle" fontSize="7" fontWeight="700" fill="#f2fbff">
        3
      </text>
      <text x="31" y="27.2" textAnchor="middle" fontSize="7" fontWeight="700" fill="#f2fbff">
        2
      </text>
    </svg>
  );
}

export function SlitherlinkIcon({ size = 48 }: IconProps) {
  return (
    <svg {...base(size)}>
      {plate()}
      {/* Siatka 2×2 i pętla, która po niej biegnie, plus liczba w polu. */}
      <path d="M13 24h22M24 13v22" stroke="#43566a" strokeWidth="1.6" />
      <path
        d="M13 13h22v22h-11"
        fill="none"
        stroke="#5b8cff"
        strokeWidth="3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <text x="18.5" y="32" textAnchor="middle" fontSize="8" fontWeight="700" fill="#c9d2e3">
        2
      </text>
    </svg>
  );
}

export function MastermindIcon({ size = 48 }: IconProps) {
  return (
    <svg {...base(size)}>
      {plate()}
      {/* Tajny kod: cztery kolorowe pionki. */}
      <circle cx="14" cy="16.5" r="4.1" fill="#e5484d" />
      <circle cx="23.3" cy="16.5" r="4.1" fill="#3f8efc" />
      <circle cx="32.6" cy="16.5" r="4.1" fill="#30a46c" />
      {/* Propozycja i znaczniki odpowiedzi: czarny i biały. */}
      <circle cx="14" cy="30" r="4.1" fill="#c9d2e3" />
      <circle cx="23.3" cy="30" r="4.1" fill="#0c0f13" stroke="#8b98a5" strokeWidth="1.3" />
      <circle cx="32.6" cy="30" r="4.1" fill="#f4f7fa" stroke="#8b98a5" strokeWidth="1.3" />
      <circle cx="23.3" cy="39" r="2" fill="#ffc861" />
    </svg>
  );
}

export function UnblockMeIcon({ size = 48 }: IconProps) {
  return (
    <svg {...base(size)}>
      {plate()}
      {/* Plansza 6×6 w miniaturze: niebieski i czerwony poziomy, zielony pionowy.
          Czerwony to cel — ma przed sobą wyjście (chevron po prawej). */}
      <rect x="10" y="12" width="18" height="8" rx="2.5" fill="#3f8efc" />
      <rect x="10" y="28" width="18" height="8" rx="2.5" fill="#e5484d" />
      <rect x="30" y="12" width="8" height="18" rx="2.5" fill="#30a46c" />
      <path
        d="m31.5 29 4 3.5-4 3.5"
        stroke="#ffc861"
        strokeWidth="2"
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function FlappyBirdIcon({ size = 48 }: IconProps) {
  return (
    <svg {...base(size)}>
      {plate()}
      {/* Dwie rury ze szczeliną pośrodku i ptak w locie: korpus, oko, dziób
          i skrzydło. Szpara jest wysoko jak w grze — ptak mieści się w niej
          razem z impetem, a rury mają ciemniejsze obrysy jak na planszy. */}
      <rect x="8" y="7" width="9" height="11" fill="#4ca24a" />
      <rect x="6.5" y="16" width="12" height="4" rx="1.5" fill="#54ab51" />
      <rect x="31" y="30" width="9" height="11" fill="#4ca24a" />
      <rect x="29.5" y="28" width="12" height="4" rx="1.5" fill="#54ab51" />
      <ellipse cx="23" cy="23" rx="6.5" ry="5.5" fill="#ffc93c" />
      <ellipse cx="21" cy="24" rx="3.4" ry="2.2" fill="#eda427" />
      <circle cx="25.5" cy="21.5" r="1.7" fill="#ffffff" />
      <circle cx="26" cy="21.6" r="0.9" fill="#26221c" />
      <path d="M29 22.4l4.4 1.3-4.4 1.6z" fill="#ff8c42" />
    </svg>
  );
}

export function GomokuIcon({ size = 48 }: IconProps) {
  return (
    <svg {...base(size)}>
      {plate()}
      {/* Miniaturka Gomoku: siatka przecięć i czarna piątka w linii —
          ruch zwycięski. Białe kamienie próbowały blokować, ale spóźniły
          się o ruch; czerwona kropka to znacznik ostatniego pionka. */}
      <path
        d="M12 12h24M12 18h24M12 24h24M12 30h24M12 36h24M12 12v24M18 12v24M24 12v24M30 12v24M36 12v24"
        stroke="#3a4a66"
        strokeWidth="1"
      />
      <circle cx="18" cy="12" r="3" fill="#e8edf5" />
      <circle cx="30" cy="12" r="3" fill="#e8edf5" />
      <circle cx="24" cy="36" r="3" fill="#e8edf5" />
      <circle cx="12" cy="24" r="3.3" fill="#10141b" stroke="#6b7a94" strokeWidth="0.9" />
      <circle cx="18" cy="24" r="3.3" fill="#10141b" stroke="#6b7a94" strokeWidth="0.9" />
      <circle cx="24" cy="24" r="3.3" fill="#10141b" stroke="#6b7a94" strokeWidth="0.9" />
      <circle cx="30" cy="24" r="3.3" fill="#10141b" stroke="#6b7a94" strokeWidth="0.9" />
      <circle cx="36" cy="24" r="3.3" fill="#10141b" stroke="#6b7a94" strokeWidth="0.9" />
      <circle cx="36" cy="24" r="1.1" fill="#e5484d" />
    </svg>
  );
}

export function NeonDreamsIcon({ size = 48 }: IconProps) {
  return (
    <svg {...base(size)}>
      {plate()}
      {/* Neonowy stół: łuk bandy, trzy bumpery, para flipperów i piłka. */}
      <path
        d="M11 28a13 13 0 0 1 26 0v9"
        fill="none"
        stroke="#33f6ff"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
      <circle cx="17.5" cy="23" r="3" fill="#ff3bd4" />
      <circle cx="30.5" cy="23" r="3" fill="#33f6ff" />
      <circle cx="24" cy="16.5" r="2.8" fill="#ffb02e" />
      <path
        d="M14 34l8 3.5M34 34l-8 3.5"
        stroke="#ff6be6"
        strokeWidth="3"
        strokeLinecap="round"
      />
      <circle cx="24" cy="29" r="2.3" fill="#f2fdff" />
      <circle cx="23.2" cy="28.2" r="0.8" fill="#ffffff" />
    </svg>
  );
}

export function PipeManiaIcon({ size = 48 }: IconProps) {
  return (
    <svg {...base(size)}>
      {plate()}
      {/* Rura: zakręt od źródła (lewy dół) do wyjścia (prawa góra). */}
      <path d="M13 32h9a5 5 0 0 0 5-5V15" fill="none" stroke="#43566a" strokeWidth="8" strokeLinecap="round" />
      <path d="M13 32h9a5 5 0 0 0 5-5V15" fill="none" stroke="#7f97ac" strokeWidth="4" strokeLinecap="round" />
      {/* Woda w rurze. */}
      <path d="M13 32h9a5 5 0 0 0 5-5V15" fill="none" stroke="#40c8ff" strokeWidth="2" strokeLinecap="round" strokeDasharray="3 3" />
      {/* Źródło i wyjście. */}
      <circle cx="13" cy="32" r="3.2" fill="#ff5533" />
      <circle cx="27" cy="15" r="3.2" fill="#33ff88" />
    </svg>
  );
}

export function Billiard2dIcon({ size = 48 }: IconProps) {
  return (
    <svg {...base(size)}>
      {plate()}
      <rect x="9" y="14" width="30" height="20" rx="4" fill="#15774e" stroke="#5c3520" strokeWidth="2.5" />
      <circle cx="15" cy="24" r="2.6" fill="#0a0d13" />
      <circle cx="33" cy="24" r="2.6" fill="#0a0d13" />
      <circle cx="22" cy="24" r="3.1" fill="#f7f3e8" />
      <circle cx="29" cy="21" r="3.1" fill="#d93a3a" />
      <path d="M31 29 43 36" stroke="#d8a35c" strokeWidth="2.4" strokeLinecap="round" />
    </svg>
  );
}

export function PinballIcon({ size = 48 }: IconProps) {
  return (
    <svg {...base(size)}>
      {plate()}
      <path d="M13 12h22v26H13z" fill="#1b1038" stroke="#6b4fa8" strokeWidth="2" />
      <path d="M13 20c0-6 4.5-9 11-9s11 3 11 9" fill="#1b1038" stroke="#6b4fa8" strokeWidth="2" />
      <circle cx="19" cy="20" r="3" fill="#e23c1c" />
      <circle cx="29" cy="18" r="3" fill="#20b2c8" />
      <circle cx="24" cy="26" r="3" fill="#f2c418" />
      <path d="M16 34l6 4" stroke="#e23c1c" strokeWidth="2.6" strokeLinecap="round" />
      <path d="M32 34l-6 4" stroke="#e23c1c" strokeWidth="2.6" strokeLinecap="round" />
      <circle cx="24" cy="31" r="2.4" fill="#f7f3e8" />
    </svg>
  );
}

export function ArkanoidIcon({ size = 48 }: IconProps) {
  return (
    <svg {...base(size)}>
      {plate()}
      <path d="M12 11h24v27H12z" fill="#101033" stroke="#3c5fa8" strokeWidth="2" />
      <rect x="15" y="14" width="6" height="3" fill="#2f9ee0" />
      <rect x="22" y="14" width="6" height="3" fill="#e04a35" />
      <rect x="29" y="14" width="5" height="3" fill="#f0b429" />
      <rect x="15" y="19" width="6" height="3" fill="#f0b429" />
      <rect x="22" y="19" width="6" height="3" fill="#2f9ee0" />
      <rect x="29" y="19" width="5" height="3" fill="#e04a35" />
      <rect x="18" y="24" width="6" height="3" fill="#e04a35" />
      <rect x="25" y="24" width="6" height="3" fill="#2f9ee0" />
      <circle cx="24" cy="31" r="2" fill="#f7f3e8" />
      <rect x="17" y="34" width="14" height="3" rx="1.5" fill="#f7f3e8" />
      <rect x="17" y="34" width="3" height="3" rx="1.5" fill="#e23c1c" />
      <rect x="28" y="34" width="3" height="3" rx="1.5" fill="#e23c1c" />
    </svg>
  );
}

export function Billiard3dIcon({ size = 48 }: IconProps) {
  return (
    <svg {...base(size)}>
      {plate()}
      <path d="M8 22 24 14l16 8-16 8z" fill="#15774e" stroke="#5c3520" strokeWidth="2" strokeLinejoin="round" />
      <path d="M8 22v5l16 8V22" fill="#0f5f3e" stroke="#5c3520" strokeWidth="2" strokeLinejoin="round" />
      <path d="M40 22v5l-16 8" fill="#0b4a30" stroke="#5c3520" strokeWidth="2" strokeLinejoin="round" />
      <circle cx="21" cy="23" r="3.4" fill="#f7f3e8" />
      <circle cx="29" cy="20" r="3.2" fill="#f2c744" />
      <path d="M33 26 44 33" stroke="#d8a35c" strokeWidth="2.4" strokeLinecap="round" />
    </svg>
  );
}

export function TilesIcon({ size = 48 }: IconProps) {
  return (
    <svg {...base(size)}>
      {plate()}
      <rect x="12" y="12" width="11" height="11" rx="3" fill="#e9e2d0" />
      <rect x="25" y="12" width="11" height="11" rx="3" fill="#f0a97a" />
      <rect x="12" y="25" width="11" height="11" rx="3" fill="#edc22e" />
      <rect x="25" y="25" width="11" height="11" rx="3" fill="#59d97f" />
    </svg>
  );
}

export function MinesIcon({ size = 48 }: IconProps) {
  return (
    <svg {...base(size)}>
      {plate()}
      <circle cx="24" cy="26" r="9" fill="#e9effa" />
      <path d="M24 12v6M24 34v6M10 26h6M32 26h6M14 16l4 4M34 16l-4 4M14 36l4-4M34 36l-4-4" stroke="#e9effa" strokeWidth="2.6" strokeLinecap="round" />
      <circle cx="21" cy="23" r="2.4" fill="#8f9bb3" />
    </svg>
  );
}

export function MemoryIcon({ size = 48 }: IconProps) {
  return (
    <svg {...base(size)}>
      {plate()}
      <rect x="12" y="13" width="12" height="22" rx="3" fill="#f2f5fc" />
      <rect x="26" y="13" width="12" height="22" rx="3" fill="#2f6fed" />
      <circle cx="18" cy="24" r="3.4" fill="#ff8a5c" />
    </svg>
  );
}

export function TicTacToeIcon({ size = 48 }: IconProps) {
  return (
    <svg {...base(size)}>
      {plate()}
      <path d="M20 12v24M28 12v24M12 20h24M12 28h24" stroke="#4a5772" strokeWidth="2" strokeLinecap="round" />
      <path d="M13 13l5 5M18 13l-5 5" stroke="#6fb0ff" strokeWidth="2.6" strokeLinecap="round" />
      <circle cx="33" cy="33" r="3.6" fill="none" stroke="#ffb46f" strokeWidth="2.6" />
    </svg>
  );
}

export function UnknownAppIcon({ size = 48 }: IconProps) {
  return (
    <svg {...base(size)}>
      <rect x="8" y="8" width="32" height="32" rx="6" fill="#5b6478" />
      <path
        d="M19 18a5 5 0 1 1 6.5 4.8c-1.2.4-1.5 1.2-1.5 2.2M24 33h.02"
        stroke="#e8ecf5"
        strokeWidth="3"
        strokeLinecap="round"
        fill="none"
      />
    </svg>
  );
}

export function CloseIcon({ size = 14 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 14 14" aria-hidden focusable="false">
      <path d="M3 3l8 8M11 3l-8 8" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

export function GridIcon({ size = 22 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden focusable="false">
      {[4, 11, 18].map((y) =>
        [4, 11, 18].map((x) => <rect key={`${x}-${y}`} x={x} y={y} width="4" height="4" rx="1" fill="currentColor" />),
      )}
    </svg>
  );
}

export function BackIcon({ size = 20 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden focusable="false">
      <path
        d="M15 5 8 12l7 7"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />
    </svg>
  );
}
