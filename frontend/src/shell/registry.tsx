import { lazy, Suspense } from 'react';
import type { ComponentType, LazyExoticComponent } from 'react';
import { appById } from '@note/shared/manifest';
import {
  ArchitectIcon,
  IcePanelIcon,
  Billiard2dIcon,
  Billiard3dIcon,
  BubblesIcon,
  BoulderDashIcon,
  CalculatorIcon,
  GalagaIcon,
  GraveyardIcon,
  HashiIcon,
  HexagonIcon,
  ChatIcon,
  FilesIcon,
  FolderIcon,
  MemoryIcon,
  MinesIcon,
  NotepadIcon,
  ArkanoidIcon,
  PinballIcon,
  PipeManiaIcon,
  SlitherlinkIcon,
  SzachalizatorIcon,
  MastermindIcon,
  UnblockMeIcon,
  FlappyBirdIcon,
  GomokuIcon,
  NeonDreamsIcon,
  SnakeIcon,
  StickiesIcon,
  TetrisIcon,
  TicTacToeIcon,
  TilesIcon,
  TranslatorIcon,
  UnknownAppIcon,
  WorkspaceIcon,
} from './icons';
import { Billiards2dApp } from '../apps/games/billiards2d/Billiards2dApp';
import { BubblesApp } from '../apps/games/bubbles/BubblesApp';
import { CalculatorApp } from '../apps/calculator/CalculatorApp';
import { ChatApp } from '../apps/chat/ChatApp';
import { MemoryApp } from '../apps/games/memory/MemoryApp';
import { MinesApp } from '../apps/games/mines/MinesApp';
import { FilesApp } from '../apps/files/FilesApp';
import { NotepadApp } from '../apps/notepad/NotepadApp';
import { PinballApp } from '../apps/games/pinball/PinballApp';
import { ArkanoidApp } from '../apps/games/arkanoid/ArkanoidApp';
import { StickiesApp } from '../apps/stickies/StickiesApp';
import { TranslatorApp } from '../apps/translator/TranslatorApp';
import { WorkspaceApp } from '../apps/workspace/WorkspaceApp';
import { SnakeApp } from '../apps/games/snake/SnakeApp';
import { TetrisApp } from '../apps/games/tetris/TetrisApp';
import { TicTacToeApp } from '../apps/games/tictactoe/TicTacToeApp';
import { TwentyFortyApp } from '../apps/games/twentyforty/TwentyFortyApp';
import { GalagaApp } from '../apps/games/galaga/GalagaApp';
import { GraveyardApp } from '../apps/games/graveyard/GraveyardApp';
import { BoulderDashApp } from '../apps/games/boulderdash/BoulderDashApp';
import { PipeManiaApp } from '../apps/games/pipemania/PipeManiaApp';
import { HashiApp } from '../apps/games/hashi/HashiApp';
import { SlitherlinkApp } from '../apps/games/slitherlink/SlitherlinkApp';
import { MastermindApp } from '../apps/games/mastermind/MastermindApp';
import { UnblockMeApp } from '../apps/games/unblockme/UnblockMeApp';
import { FlappyBirdApp } from '../apps/games/flappybird/FlappyBirdApp';
import { GomokuApp } from '../apps/games/gomoku/GomokuApp';
import { NeonDreamsApp } from '../apps/games/neondreams/NeonDreamsApp';
import { SzachalizatorApp } from '../apps/szachalizator/SzachalizatorApp';
import { HexagonApp } from '../apps/games/hexagon/HexagonApp';
import { FolderView } from './FolderView';

/**
 * three.js is by far the heaviest thing in this build, and most windows never
 * want it. The 3D table is therefore loaded when somebody opens it, and the
 * window shows a line of text while that happens.
 */
const Billiards3dLazy = lazy(() =>
  import('../apps/games/billiards3d/Billiards3dApp').then((module) => ({
    default: module.Billiards3dApp,
  })),
) as LazyExoticComponent<ComponentType<AppProps>>;

function Billiards3dView(props: AppProps) {
  return (
    <Suspense
      fallback={
        <div style={{ padding: 24, color: '#9fb0cc' }}>Wczytywanie silnika rysowania…</div>
      }
    >
      <Billiards3dLazy {...props} />
    </Suspense>
  );
}

/**
 * NOTE Architect jest drugim najcięższym oknem w pulpicie (pełny edytor
 * diagramów), a otwiera się go rzadziej niż kalkulator — ładuje się więc
 * przy pierwszym otwarciu, tak jak stół 3D.
 */
const ArchitectLazy = lazy(() =>
  import('../apps/architect/ArchitectApp').then((module) => ({
    default: module.ArchitectApp,
  })),
) as LazyExoticComponent<ComponentType<AppProps>>;

function ArchitectView(props: AppProps) {
  return (
    <Suspense fallback={<div style={{ padding: 24, color: '#9fb0cc' }}>Wczytywanie Architekta…</div>}>
      <ArchitectLazy {...props} />
    </Suspense>
  );
}

/**
 * NOTE IcePanel (modelowanie C4) waży tyle co Architekt — pełny edytor
 * modelu z płótnem — więc też ładuje się przy pierwszym otwarciu.
 */
const IcePanelLazy = lazy(() =>
  import('../apps/icepanel/IcePanelApp').then((module) => ({
    default: module.IcePanelApp,
  })),
) as LazyExoticComponent<ComponentType<AppProps>>;

function IcePanelView(props: AppProps) {
  return (
    <Suspense fallback={<div style={{ padding: 24, color: '#9fb0cc' }}>Wczytywanie IcePanel…</div>}>
      <IcePanelLazy {...props} />
    </Suspense>
  );
}

/**
 * Application registry — the only coupling point between the desktop shell and
 * the apps it hosts.
 *
 * The shell imports this module, never an app directly. Adding an app means one
 * manifest entry in @note/shared plus one entry in APP_VIEWS; deleting one means
 * removing them again, and any leftover desktop icon degrades to MissingView
 * instead of blank-screening.
 */

export interface AppProps {
  windowKey: string;
  /** App id, so a view (or the fallback) can report what it was asked to show. */
  appId: string;
  payload: Record<string, unknown>;
}

const APP_VIEWS: Record<string, ComponentType<AppProps>> = {
  calculator: CalculatorApp,
  chat: ChatApp,
  files: FilesApp,
  notepad: NotepadApp,
  stickies: StickiesApp,
  translator: TranslatorApp,
  workspace: WorkspaceApp,
  architect: ArchitectView,
  icepanel: IcePanelView,
  szachalizator: SzachalizatorApp,
  // Games are ordinary windows: no store, no API, nothing to synchronise.
  snake: SnakeApp,
  tetris: TetrisApp,
  bubbles: BubblesApp,
  twentyforty: TwentyFortyApp,
  mines: MinesApp,
  memory: MemoryApp,
  tictactoe: TicTacToeApp,
  billiard2d: Billiards2dApp,
  pinball: PinballApp,
  arkanoid: ArkanoidApp,
  hexagon: HexagonApp,
  galaga: GalagaApp,
  graveyard: GraveyardApp,
  boulderdash: BoulderDashApp,
  pipemania: PipeManiaApp,
  hashi: HashiApp,
  slitherlink: SlitherlinkApp,
  mastermind: MastermindApp,
  unblockme: UnblockMeApp,
  flappybird: FlappyBirdApp,
  gomoku: GomokuApp,
  neondreams: NeonDreamsApp,
  billiard3d: Billiards3dView,
};

/** Shell-owned views that are not installable apps. */
const BUILT_IN_VIEWS: Record<string, ComponentType<AppProps>> = {
  folder: FolderView,
};

export function resolveView(appId: string): ComponentType<AppProps> {
  return APP_VIEWS[appId] ?? BUILT_IN_VIEWS[appId] ?? MissingView;
}

export function isRegistered(appId: string): boolean {
  return appById(appId) !== null;
}

export function appTitle(appId: string): string {
  return appById(appId)?.title ?? appId;
}

/** Icon for an app id, with a safe fallback for unknown ones. */
export function AppGlyph({ appId, size = 48 }: { appId: string; size?: number }) {
  switch (appId) {
    case 'calculator':
      return <CalculatorIcon size={size} />;
    case 'notepad':
      return <NotepadIcon size={size} />;
    case 'stickies':
      return <StickiesIcon size={size} />;
    case 'files':
      return <FilesIcon size={size} />;
    case 'chat':
      return <ChatIcon size={size} />;
    case 'translator':
      return <TranslatorIcon size={size} />;
    case 'workspace':
      return <WorkspaceIcon size={size} />;
    case 'architect':
      return <ArchitectIcon size={size} />;
    case 'icepanel':
      return <IcePanelIcon size={size} />;
    case 'snake':
      return <SnakeIcon size={size} />;
    case 'tetris':
      return <TetrisIcon size={size} />;
    case 'bubbles':
      return <BubblesIcon size={size} />;
    case 'twentyforty':
      return <TilesIcon size={size} />;
    case 'mines':
      return <MinesIcon size={size} />;
    case 'memory':
      return <MemoryIcon size={size} />;
    case 'tictactoe':
      return <TicTacToeIcon size={size} />;
    case 'pinball':
      return <PinballIcon size={size} />;
    case 'arkanoid':
      return <ArkanoidIcon size={size} />;
    case 'hexagon':
      return <HexagonIcon size={size} />;
    case 'galaga':
      return <GalagaIcon size={size} />;
    case 'graveyard':
      return <GraveyardIcon size={size} />;
    case 'boulderdash':
      return <BoulderDashIcon size={size} />;
    case 'pipemania':
      return <PipeManiaIcon size={size} />;
    case 'hashi':
      return <HashiIcon size={size} />;
    case 'slitherlink':
      return <SlitherlinkIcon size={size} />;
    case 'szachalizator':
      return <SzachalizatorIcon size={size} />;
    case 'mastermind':
      return <MastermindIcon size={size} />;
    case 'unblockme':
      return <UnblockMeIcon size={size} />;
    case 'flappybird':
      return <FlappyBirdIcon size={size} />;
    case 'gomoku':
      return <GomokuIcon size={size} />;
    case 'neondreams':
      return <NeonDreamsIcon size={size} />;
    case 'billiard2d':
      return <Billiard2dIcon size={size} />;
    case 'billiard3d':
      return <Billiard3dIcon size={size} />;
    case 'folder':
      return <FolderIcon size={size} />;
    default:
      return <UnknownAppIcon size={size} />;
  }
}

function MissingView({ appId }: AppProps) {
  return (
    <div style={{ padding: 24, color: '#c9d2e3' }}>
      <p>Ta aplikacja nie jest już zainstalowana.</p>
      <p>
        Ikona wskazuje na <code>{appId}</code> — usuń ją z pulpitu albo przywróć aplikację.
      </p>
    </div>
  );
}
