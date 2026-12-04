// Everything in this file is type-only: `import type` guarantees the schemas (and
// zod with them) never reach the browser bundle.
import type { z } from 'zod';
import type {
  ChatAttachmentSchema,
  ChatPeerSchema,
  ConversationDetailSchema,
  ConversationListSchema,
  ConversationSchema,
  UnreadSchema,
  DesktopItemSchema,
  DesktopItemsSchema,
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
