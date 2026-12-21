// Everything in this file is type-only: `import type` guarantees the schemas (and
// zod with them) never reach the browser bundle.
import type { z } from 'zod';
import type {
  ArchitectChangesSchema,
  ArchitectCustomShapeSchema,
  ArchitectDiagramCreateSchema,
  ArchitectDiagramDataSchema,
  ArchitectDiagramDetailSchema,
  ArchitectDiagramSchema,
  ArchitectDiagramSaveResultSchema,
  ArchitectEdgeSchema,
  ArchitectEventSchema,
  ArchitectLayerSchema,
  ArchitectMemberSchema,
  ArchitectNodeSchema,
  ArchitectPresenceSchema,
  ArchitectProjectDocSchema,
  ArchitectProjectSchema,
  ArchitectRevisionSchema,
  ArchitectShareableUsersSchema,
  ChatAttachmentSchema,
  IcePanelChangesSchema,
  IcePanelElementSchema,
  IcePanelEventSchema,
  IcePanelMemberSchema,
  IcePanelModelSchema,
  IcePanelProjectDocSchema,
  IcePanelProjectSchema,
  IcePanelRelationSchema,
  IcePanelRevisionSchema,
  IcePanelSaveResultSchema,
  IcePanelShareableUsersSchema,
  IcePanelViewCreateSchema,
  IcePanelViewDataSchema,
  IcePanelViewDetailSchema,
  IcePanelViewSchema,
  ChatPeerSchema,
  ConversationDetailSchema,
  ConversationListSchema,
  ConversationSchema,
  UnreadSchema,
  DesktopItemSchema,
  DesktopItemsSchema,
  FileDownloadLinkSchema,
  FilePageSchema,
  FileResourceSchema,
  FileSchema,
  FavoritesSchema,
  MessagePageSchema,
  MessageSchema,
  NotePageSchema,
  NotepadSessionSchema,
  NoteSchema,
  ResourceDetailSchema,
  ResourceMemberSchema,
  ShareableUsersSchema,
  SortOrderSchema,
  StickyPageSchema,
  StickySchema,
  TranslatorSettingsSchema,
  TranslatorStatusSchema,
  UserSchema,
  WorkspaceBlockSchema,
  WorkspaceChangesSchema,
  WorkspaceDocSchema,
  WorkspaceEventSchema,
  WorkspaceImageSchema,
  WorkspaceMemberSchema,
  WorkspacePageSchema,
  WorkspaceSchema,
} from '@note/shared/schemas';

/**
 * UI-facing types are inferred from the shared schemas, which are also what the
 * backend validates. A column rename therefore breaks `npm run lint` here instead
 * of failing at runtime in a browser.
 */
export type Note = z.infer<typeof NoteSchema>;
export type NotePage = z.infer<typeof NotePageSchema>;
export type Sticky = z.infer<typeof StickySchema>;
export type StickyPage = z.infer<typeof StickyPageSchema>;
export type DesktopItem = z.infer<typeof DesktopItemSchema>;
export type DesktopItems = z.infer<typeof DesktopItemsSchema>;
export type Favorites = z.infer<typeof FavoritesSchema>;
export type NotepadSession = z.infer<typeof NotepadSessionSchema>;
export type SortOrder = z.infer<typeof SortOrderSchema>;
export type AuthUser = z.infer<typeof UserSchema>;
export type FileResource = z.infer<typeof FileResourceSchema>;
export type FileEntry = z.infer<typeof FileSchema>;
export type FilePage = z.infer<typeof FilePageSchema>;
export type FileDownloadLink = z.infer<typeof FileDownloadLinkSchema>;
export type ResourceMember = z.infer<typeof ResourceMemberSchema>;
export type ResourceDetail = z.infer<typeof ResourceDetailSchema>;
export type ShareableUsers = z.infer<typeof ShareableUsersSchema>;

/** 'owner' — theirs; 'edit' — may upload/rename/delete; 'read' — may only take. */
export type ResourceRole = FileResource['role'];
export type ChatPeer = z.infer<typeof ChatPeerSchema>;
export type Conversation = z.infer<typeof ConversationSchema>;
export type ConversationDetail = z.infer<typeof ConversationDetailSchema>;
export type ConversationList = z.infer<typeof ConversationListSchema>;
export type Unread = z.infer<typeof UnreadSchema>;
export type ChatAttachment = z.infer<typeof ChatAttachmentSchema>;
export type Message = z.infer<typeof MessageSchema>;
export type MessagePage = z.infer<typeof MessagePageSchema>;
export type Workspace = z.infer<typeof WorkspaceSchema>;
export type WorkspacePage = z.infer<typeof WorkspacePageSchema>;
export type WorkspaceDoc = z.infer<typeof WorkspaceDocSchema>;
export type WorkspaceBlock = z.infer<typeof WorkspaceBlockSchema>;
export type WorkspaceImage = z.infer<typeof WorkspaceImageSchema>;
export type WorkspaceMember = z.infer<typeof WorkspaceMemberSchema>;
export type WorkspaceEvent = z.infer<typeof WorkspaceEventSchema>;
export type WorkspaceChanges = z.infer<typeof WorkspaceChangesSchema>;
/** 'owner' — theirs; 'edit' — also writes; 'read' — reads and watches only. */
export type WorkspaceRole = Workspace['role'];

/**
 * Shape and alignment of a paragraph, spelled out rather than read off the schema:
 * the manifest that lists them is a plain `.js` file, so zod can only infer
 * `string` from it, and a shape that cannot be mistaken for another string is the
 * whole point of having them as a fixed set. `documentModel.STYLE_LABELS` is keyed
 * by these, and the backend refuses anything outside `WORKSPACE_BLOCK_STYLES`.
 */
export type WorkspaceBlockStyle = 'p' | 'h1' | 'h2' | 'h3' | 'quote' | 'bullet' | 'number';
export type WorkspaceAlignment = 'left' | 'center' | 'right';

export type TranslatorSettings = z.infer<typeof TranslatorSettingsSchema>;
export type TranslatorStatus = z.infer<typeof TranslatorStatusSchema>;

/** One model the translation service offered, and whether it answered the probe. */
export type TranslatorProvider = TranslatorStatus['providers'][number];

// --- NOTE Architect -----------------------------------------------------------

export type ArchitectProject = z.infer<typeof ArchitectProjectSchema>;
export type ArchitectProjectDoc = z.infer<typeof ArchitectProjectDocSchema>;
export type ArchitectDiagram = z.infer<typeof ArchitectDiagramSchema>;
export type ArchitectDiagramDetail = z.infer<typeof ArchitectDiagramDetailSchema>;
export type ArchitectDiagramData = z.infer<typeof ArchitectDiagramDataSchema>;
export type ArchitectNode = z.infer<typeof ArchitectNodeSchema>;
export type ArchitectEdge = z.infer<typeof ArchitectEdgeSchema>;
export type ArchitectLayer = z.infer<typeof ArchitectLayerSchema>;
export type ArchitectMember = z.infer<typeof ArchitectMemberSchema>;
export type ArchitectRevision = z.infer<typeof ArchitectRevisionSchema>;
export type ArchitectCustomShape = z.infer<typeof ArchitectCustomShapeSchema>;
export type ArchitectPresence = z.infer<typeof ArchitectPresenceSchema>;
export type ArchitectEvent = z.infer<typeof ArchitectEventSchema>;
export type ArchitectChanges = z.infer<typeof ArchitectChangesSchema>;
export type ArchitectShareableUsers = z.infer<typeof ArchitectShareableUsersSchema>;
export type ArchitectSaveResult = z.infer<typeof ArchitectDiagramSaveResultSchema>;
export type ArchitectDiagramCreateInput = z.infer<typeof ArchitectDiagramCreateSchema>;

/** 'owner' — theirs; 'edit' — also draws; 'read' — views only. */
export type ArchitectRole = ArchitectProject['role'];

// --- NOTE IcePanel -------------------------------------------------------------

export type IcePanelProject = z.infer<typeof IcePanelProjectSchema>;
export type IcePanelProjectDoc = z.infer<typeof IcePanelProjectDocSchema>;
export type IcePanelView = z.infer<typeof IcePanelViewSchema>;
export type IcePanelViewDetail = z.infer<typeof IcePanelViewDetailSchema>;
export type IcePanelModel = z.infer<typeof IcePanelModelSchema>;
export type IcePanelViewData = z.infer<typeof IcePanelViewDataSchema>;
export type IcePanelElement = z.infer<typeof IcePanelElementSchema>;
export type IcePanelRelation = z.infer<typeof IcePanelRelationSchema>;
export type IcePanelMember = z.infer<typeof IcePanelMemberSchema>;
export type IcePanelRevision = z.infer<typeof IcePanelRevisionSchema>;
export type IcePanelEvent = z.infer<typeof IcePanelEventSchema>;
export type IcePanelChanges = z.infer<typeof IcePanelChangesSchema>;
export type IcePanelShareableUsers = z.infer<typeof IcePanelShareableUsersSchema>;
export type IcePanelSaveResult = z.infer<typeof IcePanelSaveResultSchema>;
export type IcePanelViewCreateInput = z.infer<typeof IcePanelViewCreateSchema>;

/** 'owner' — theirs; 'edit' — also models; 'read' — views only. */
export type IcePanelRole = IcePanelProject['role'];
/** Typ elementu z listy C4 (manifest ICEPANEL_ELEMENT_KINDS). */
export type IcePanelElementKind = IcePanelElement['kind'];
/** Poziom widoku (manifest ICEPANEL_LEVELS). */
export type IcePanelLevel = IcePanelView['level'];
/** Typ relacji (manifest ICEPANEL_RELATION_TYPES). */
export type IcePanelRelationType = IcePanelRelation['type'];
/** Tryb wymiany relacji: synchroniczna / asynchroniczna / czysta zależność. */
export type IcePanelInteraction = IcePanelRelation['interaction'];
/** Base shape a library item (built-in or custom) is drawn from. */
export type ArchitectBaseShape = ArchitectNode['base'];
export type ArchitectSide = ArchitectEdge['from_side'];
export type ArchitectEdgeStyle = ArchitectEdge['style'];
export type ArchitectArrowHead = ArchitectEdge['end_head'];
