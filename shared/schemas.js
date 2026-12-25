/**
 * API contracts as zod schemas: the backend validates every inbound payload with
 * these, and the frontend derives its TypeScript types from the same objects
 * (type-only imports, so nothing of zod reaches the browser).
 *
 * Column naming follows the SQLite schema (snake_case) on purpose: a DTO is a
 * direct projection of a row, so there is exactly one mapping to keep in mind.
 */
import { z } from 'zod';
import {
  ARCHITECT_ARROW_HEADS,
  ARCHITECT_BASE_SHAPES,
  ARCHITECT_EDGE_STYLES,
  ARCHITECT_SIDES,
  ICEPANEL_DESCRIPTION_MAX,
  ICEPANEL_DIRECTIONS,
  ICEPANEL_ELEMENT_KINDS,
  ICEPANEL_ELEMENTS_MAX,
  ICEPANEL_GROUPING_KINDS,
  ICEPANEL_KIND_TIERS,
  ICEPANEL_INTERACTIONS,
  ICEPANEL_LEVELS,
  ICEPANEL_NAME_MAX,
  ICEPANEL_PERMISSIONS,
  ICEPANEL_RELATION_TYPES,
  ICEPANEL_RELATIONS_MAX,
  ICEPANEL_VIEWS_PER_PROJECT_MAX,
  DESKTOP_KINDS,
  WORKSPACE_ALIGNMENTS,
  WORKSPACE_BLOCK_STYLES,
  DESKTOP_NAME_MAX,
  FAVORITE_SLOTS,
  CONVERSATION_TITLE_MAX,
  GROUP_MEMBERS_MAX,
  NOTE_BODY_MAX,
  NOTE_TITLE_MAX,
  CHAT_ATTACHMENTS_PER_MESSAGE,
  FILE_NAME_MAX,
  FILE_DOWNLOAD_LINK_MAX_MINUTES,
  FILE_PERMISSIONS,
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  MESSAGE_MAX_LENGTH,
  RESOURCE_NAME_MAX,
  SORT_ORDERS,
  STICKY_BODY_MAX,
  STICKY_COLORS,
  TRANSLATOR_AUTO,
  TRANSLATOR_CONTEXT_MAX,
  WORKSPACE_BLOCK_HTML_MAX,
  WORKSPACE_BLOCKS_MAX,
  WORKSPACE_MEMBERS_MAX,
  WORKSPACE_PATCH_BATCH_MAX,
  WORKSPACE_PERMISSIONS,
  WORKSPACE_TITLE_MAX,
  TRANSLATOR_LANGUAGES,
  TRANSLATOR_TEXT_MAX,
  USERNAME_HINT,
  USERNAME_PATTERN,
  normalizeUsername,
  ARCHITECT_DESCRIPTION_MAX,
  ARCHITECT_DIAGRAMS_PER_PROJECT_MAX,
  ARCHITECT_EDGES_MAX,
  ARCHITECT_LAYERS_MAX,
  ARCHITECT_NAME_MAX,
  ARCHITECT_NODES_MAX,
  ARCHITECT_PERMISSIONS,
  CHESS_ANALYSIS_STATUS_DEFAULT,
  CHESS_NAME_MAX,
  CHESS_NICK_MAX,
  CHESS_NOTE_MAX,
  CHESS_PGN_MAX,
} from './manifest.js';

export const NoteSchema = z.object({
  id: z.number().int(),
  title: z.string(),
  body: z.string(),
  created_at: z.string(),
  updated_at: z.string(),
});

export const StickySchema = z.object({
  id: z.number().int(),
  body: z.string(),
  color: z.enum(STICKY_COLORS),
  pinned: z.boolean(),
  created_at: z.string(),
  updated_at: z.string(),
});

export const DesktopItemSchema = z.object({
  id: z.number().int(),
  kind: z.enum(DESKTOP_KINDS),
  name: z.string(),
  app_id: z.string().nullable(),
  parent_id: z.number().int().nullable(),
  x: z.number().int(),
  y: z.number().int(),
  created_at: z.string(),
});

/**
 * @param {z.ZodTypeAny} item
 * @returns {z.ZodObject<{items: z.ZodArray<z.ZodTypeAny>, total: z.ZodNumber}>}
 */
/** List envelopes. Written out per resource on purpose: a generic helper in a
 * plain .js file loses the item type, and these types are what the frontend
 * compiles against. */
export const NotePageSchema = z.object({
  items: z.array(NoteSchema),
  total: z.number().int(),
});

export const StickyPageSchema = z.object({
  items: z.array(StickySchema),
  total: z.number().int(),
});

export const DesktopItemsSchema = z.object({
  items: z.array(DesktopItemSchema),
});

/** Ordering values accepted by the list endpoints; the UI renders labels for these. */
export const SortOrderSchema = z.enum(SORT_ORDERS);

/** Payload for creating a note. Title falls back to the first line of the body. */
export const NoteCreateSchema = z.object({
  title: z.string().trim().min(1).max(NOTE_TITLE_MAX).optional(),
  body: z.string().max(NOTE_BODY_MAX).default(''),
});

/** Payload for patching a note; at least one field must be present. */
export const NotePatchSchema = z
  .object({
    title: z.string().trim().min(1).max(NOTE_TITLE_MAX).optional(),
    body: z.string().max(NOTE_BODY_MAX).optional(),
  })
  .refine((value) => value.title !== undefined || value.body !== undefined, {
    message: 'title or body is required',
  });

export const StickyCreateSchema = z.object({
  body: z.string().max(STICKY_BODY_MAX).default(''),
  color: z.enum(STICKY_COLORS).default('yellow'),
  pinned: z.boolean().default(false),
});

export const StickyPatchSchema = z.object({
  body: z.string().max(STICKY_BODY_MAX).optional(),
  color: z.enum(STICKY_COLORS).optional(),
  pinned: z.boolean().optional(),
});

export const DesktopItemCreateSchema = z
  .object({
    kind: z.enum(DESKTOP_KINDS),
    name: z.string().trim().min(1).max(DESKTOP_NAME_MAX),
    app_id: z.string().trim().min(1).max(60).nullable().optional(),
    parent_id: z.number().int().nonnegative().nullable().optional(),
    x: z.number().int().min(0).default(0),
    y: z.number().int().min(0).default(0),
  })
  .refine((value) => (value.kind === 'app' ? typeof value.app_id === 'string' : true), {
    message: 'app item requires app_id',
    path: ['app_id'],
  });

export const DesktopItemPatchSchema = z.object({
  name: z.string().trim().min(1).max(DESKTOP_NAME_MAX).optional(),
  x: z.number().int().min(0).optional(),
  y: z.number().int().min(0).optional(),
  parent_id: z.number().int().nonnegative().nullable().optional(),
});

export const FavoritesPutSchema = z.object({
  slot: z.enum(FAVORITE_SLOTS),
  app_ids: z.array(z.string().trim().min(1).max(60)).max(32),
});

export const FavoritesSlotSchema = z.object({
  slot: z.enum(FAVORITE_SLOTS),
  app_ids: z.array(z.string()),
});

export const FavoritesSchema = z.object({
  slots: z.array(FavoritesSlotSchema),
});

export const NotepadSessionSchema = z.object({
  tabs: z.array(z.number().int()).max(100),
  active_note_id: z.number().int().nullable().default(null),
});

// --- accounts ---------------------------------------------------------------

/** What the shell is told about the signed-in user. Never the hash, never the salt. */
export const UserSchema = z.object({
  id: z.number().int(),
  username: z.string(),
  created_at: z.string(),
  last_login_at: z.string().nullable(),
});

/**
 * Registration: the password is typed twice, and the server checks the two agree.
 * Usernames are normalised (trim + lowercase) before the pattern is applied.
 */
export const RegisterSchema = z
  .object({
    username: z.string(),
    password: z.string().min(PASSWORD_MIN_LENGTH, `hasło musi mieć co najmniej ${PASSWORD_MIN_LENGTH} znaków`).max(PASSWORD_MAX_LENGTH, 'hasło jest za długie'),
    password_confirm: z.string(),
    remember: z.boolean().optional().default(false),
  })
  .transform((value) => ({ ...value, username: normalizeUsername(value.username) }))
  .refine((value) => USERNAME_PATTERN.test(value.username), {
    message: USERNAME_HINT,
    path: ['username'],
  })
  .refine((value) => value.password === value.password_confirm, {
    message: 'hasła różnią się',
    path: ['password_confirm'],
  });

/** Login. No minimum password length here: a short one must fail on the hash, not on the schema. */
export const LoginSchema = z
  .object({
    username: z.string(),
    password: z.string().min(1).max(PASSWORD_MAX_LENGTH),
    remember: z.boolean().optional().default(false),
  })
  .transform((value) => ({ ...value, username: normalizeUsername(value.username) }));

/**
 * Shared list query contract: `q` is a keyword search, `sort` maps to a fixed
 * ORDER BY in SQL, `limit`/`offset` paginate.
 */
export const ListQuerySchema = z.object({
  q: z.string().trim().max(200).optional(),
  sort: z.enum(SORT_ORDERS).default('updated_desc'),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});

/** `?pinned=true` filter of the stickies list. Explicit strings: z.coerce.boolean() would accept "false". */
export const PinnedOnlySchema = z.enum(['true', 'false']).default('false');

/** Uniform error body so the UI can render failures without special-casing routes. */
export const ApiErrorSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    details: z.array(z.object({ path: z.string(), message: z.string() })).optional(),
  }),
});

// --- pliki ------------------------------------------------------------------

/** A resource ("zasób"): a named folder of files, owned by one account. */
export const FileResourceSchema = z.object({
  id: z.number().int(),
  name: z.string(),
  /** What the *requesting* user may do here: owner is 'edit' plus sharing rights. */
  role: z.enum(['owner', 'edit', 'read']),
  file_count: z.number().int(),
  created_at: z.string(),
  updated_at: z.string(),
});

export const FileResourcePageSchema = z.object({ items: z.array(FileResourceSchema) });

export const FileResourceCreateSchema = z.object({
  name: z.string().trim().min(1).max(RESOURCE_NAME_MAX),
});

export const FileResourcePatchSchema = z.object({
  name: z.string().trim().min(1).max(RESOURCE_NAME_MAX),
});

export const FileSchema = z.object({
  id: z.number().int(),
  resource_id: z.number().int(),
  name: z.string(),
  size: z.number().int(),
  content_type: z.string(),
  /** null when the account that uploaded it is gone — the file itself stays. */
  created_by: z.number().int().nullable(),
  created_by_name: z.string(),
  created_at: z.string(),
});

export const FilePageSchema = z.object({ items: z.array(FileSchema) });

/** Rename only — the bytes never change identity, only their label. */
export const FilePatchSchema = z.object({
  name: z.string().trim().min(1).max(FILE_NAME_MAX),
});

/** A public link is valid for a bounded window, never for an indefinite time. */
export const FileDownloadLinkCreateSchema = z.object({
  expires_in_minutes: z.number().int().min(1).max(FILE_DOWNLOAD_LINK_MAX_MINUTES),
});

export const FileDownloadLinkSchema = z.object({
  id: z.number().int(),
  file_id: z.number().int(),
  url: z.string(),
  created_at: z.string(),
  expires_at: z.string(),
});

/**
 * Sharing one resource with one account. `permission: null` takes it away again.
 * The list of people who may be shared with comes from the users table.
 */
export const ResourceMemberPutSchema = z.object({
  user_id: z.number().int(),
  permission: z.enum(FILE_PERMISSIONS).nullable(),
});

export const ResourceMemberSchema = z.object({
  user_id: z.number().int(),
  username: z.string(),
  permission: z.enum(FILE_PERMISSIONS),
});

export const ResourceDetailSchema = z.object({
  resource: FileResourceSchema,
  members: z.array(ResourceMemberSchema),
});

/** Who can be picked in the sharing dialog (usernames only, no hashes). */
export const ShareableUsersSchema = z.object({
  items: z.array(z.object({ id: z.number().int(), username: z.string() })),
});

// --- czaty ------------------------------------------------------------------

/** The other person of a conversation; null when their account was removed. */
export const ChatPeerSchema = z.object({ id: z.number().int(), username: z.string() });

/**
 * One row of the conversation list: who, what was said last and how much of it
 * is still unread. Everything the sidebar needs in a single query.
 */
export const ConversationSchema = z.object({
  id: z.number().int(),
  /** The other person of a 1:1 thread; null in a group, where `title` speaks. */
  peer: ChatPeerSchema.nullable(),
  /** What the list and the window header show: the title, the peer or the names. */
  title: z.string(),
  is_group: z.boolean(),
  last_body: z.string().nullable(),
  last_at: z.string().nullable(),
  last_from_me: z.boolean(),
  /** The last message was deleted — the preview says so instead of quoting it. */
  last_deleted: z.boolean(),
  /** The last message was a picture: the preview says "zdjęcie" instead of nothing. */
  last_has_attachment: z.boolean(),
  unread: z.number().int(),
  created_at: z.string(),
  /**
   * The workspace document whose chat this conversation is, or null. Set only for
   * the people who can open that document (its owner or an invited member), which
   * is what lets the chat window offer „otwórz dokument" instead of guessing.
   */
  workspace_id: z.number().int().nullable(),
});

export const ConversationListSchema = z.object({ items: z.array(ConversationSchema) });

/** Opening the thread with one person — the pair keeps one thread, always. */
export const ConversationCreateSchema = z.object({ user_id: z.number().int() });

/**
 * A group: at least one person besides the author. Two people picked here is a
 * group, not a 1:1 thread — it keeps its own name and can grow later.
 */
export const ConversationGroupCreateSchema = z
  .object({
    title: z.string().trim().max(CONVERSATION_TITLE_MAX).optional().default(''),
    member_ids: z.array(z.number().int()).min(1).max(GROUP_MEMBERS_MAX),
  })
  .transform((value) => ({ ...value, member_ids: [...new Set(value.member_ids)] }));

/** Adding a person to a group that already exists. */
export const ConversationMemberSchema = z.object({ user_id: z.number().int() });

export const ConversationDetailSchema = ConversationSchema.extend({
  members: z.array(ChatPeerSchema),
});

/** What the desktop reads for the badge on the chat icon. */
export const UnreadSchema = z.object({ total: z.number().int() });

/** One picture inside a message. The bytes have their own address on disk. */
export const ChatAttachmentSchema = z.object({
  id: z.number().int(),
  file_name: z.string(),
  mime: z.string(),
  size: z.number().int(),
  created_at: z.string(),
});

export const MessageSchema = z.object({
  id: z.number().int(),
  conversation_id: z.number().int(),
  /** null when the author's account is gone — the message itself stays. */
  author_id: z.number().int().nullable(),
  author_name: z.string(),
  body: z.string(),
  created_at: z.string(),
  edited_at: z.string().nullable(),
  /** Czy napisał to zalogowany użytkownik — decyduje serwer, nie przeglądarka. */
  from_me: z.boolean(),
  /** When editing stops being possible; null for somebody else's message. */
  editable_until: z.string().nullable(),
  /** Decided by the server — the client only draws what it is told. */
  can_edit: z.boolean(),
  /** A tombstone: the message is gone, the fact that it was here is not. */
  deleted: z.boolean(),
  attachments: z.array(ChatAttachmentSchema),
});

export const MessagePageSchema = z.object({
  items: z.array(MessageSchema),
  /** Send this back on the next poll: everything up to this moment is already seen. */
  watermark: z.string(),
});

/** Editing still needs text: what you correct is the words, not the picture. */
const MessageBodySchema = z.object({
  body: z.string().trim().min(1).max(MESSAGE_MAX_LENGTH),
});

/**
 * Sending: words, a picture, or both — but not nothing.
 *
 * `attachment_ids` are uploads this person made into this conversation a moment
 * ago; the server binds them to the message and refuses ids it did not hand out.
 */
export const MessageCreateSchema = z
  .object({
    body: z.string().trim().max(MESSAGE_MAX_LENGTH).default(''),
    attachment_ids: z.array(z.number().int()).max(CHAT_ATTACHMENTS_PER_MESSAGE).default([]),
  })
  .refine((value) => value.body.length > 0 || value.attachment_ids.length > 0, {
    message: 'wiadomość musi mieć tekst albo zdjęcie',
    path: ['body'],
  });

export const MessagePatchSchema = MessageBodySchema;

// --- workspace ---------------------------------------------------------------

/**
 * A picture inside a document.
 *
 * The client never invents an `url`: the server builds it from the row it just
 * handed out, which is what makes a stored `<img>` incapable of pointing
 * somewhere else. `v` in the address is the upload moment — the bytes are cached
 * for a day and an address must not mean two different pictures.
 */
export const WorkspaceImageSchema = z.object({
  id: z.number().int(),
  url: z.string(),
  file_name: z.string(),
  mime: z.string(),
  size: z.number().int(),
  created_at: z.string(),
});

/**
 * One paragraph of a document. `html` is the sanitized fragment of a `text`
 * block; an `image` block carries an empty `html` and its `image` instead, so
 * the browser never has to parse HTML to draw a picture.
 */
export const WorkspaceBlockSchema = z.object({
  id: z.number().int(),
  workspace_id: z.number().int(),
  kind: z.enum(['text', 'image']),
  html: z.string(),
  /** Shape of the paragraph — the window builds the element, HTML stays inline. */
  style: z.enum(WORKSPACE_BLOCK_STYLES),
  align: z.enum(WORKSPACE_ALIGNMENTS),
  position: z.number(),
  version: z.number().int(),
  image: WorkspaceImageSchema.nullable(),
  updated_at: z.string(),
  /** null when the account that wrote it is gone — the paragraph itself stays. */
  updated_by: z.number().int().nullable(),
  updated_by_name: z.string(),
});

/** A workspace as one person sees them: what they may do, and who else is in. */
export const WorkspaceSchema = z.object({
  id: z.number().int(),
  title: z.string(),
  role: z.enum(['owner', 'edit', 'read']),
  member_count: z.number().int(),
  /** Who is invited (the owner is not among them) — the list shows them. */
  member_names: z.array(z.string()),
  /** The conversation that belongs to this workspace; null until somebody is invited. */
  conversation_id: z.number().int().nullable(),
  created_at: z.string(),
  updated_at: z.string(),
});

export const WorkspacePageSchema = z.object({ items: z.array(WorkspaceSchema) });

export const WorkspaceCreateSchema = z.object({
  title: z.string().trim().max(WORKSPACE_TITLE_MAX).default(''),
});

export const WorkspacePatchSchema = z.object({
  title: z.string().trim().min(1).max(WORKSPACE_TITLE_MAX),
});

/** Inviting, re-granting (`permission` changed) or revoking (`permission: null`). */
export const WorkspaceMemberPutSchema = z.object({
  user_id: z.number().int(),
  permission: z.enum(WORKSPACE_PERMISSIONS).nullable(),
});

export const WorkspaceMemberSchema = z.object({
  user_id: z.number().int(),
  username: z.string(),
  permission: z.enum(WORKSPACE_PERMISSIONS),
});

/** The whole document in one answer — what opening a workspace costs. */
export const WorkspaceDocSchema = z.object({
  workspace: WorkspaceSchema,
  blocks: z.array(WorkspaceBlockSchema).max(WORKSPACE_BLOCKS_MAX),
  members: z.array(WorkspaceMemberSchema),
  /** Cursor into the change log; send it back to `changes` as `?since=`. */
  watermark: z.number().int(),
});

/**
 * A new paragraph. `after` is the neighbour it goes under (null = at the end),
 * so the client never sends a position: the server owns the ordering and can
 * renumber when the gaps between two neighbours run out.
 *
 * An `image` block is made from an upload the server handed to *this* person in
 * *this* workspace, so a request cannot point a paragraph at a foreign picture.
 */
export const WorkspaceBlockCreateSchema = z
  .object({
    kind: z.enum(['text', 'image']).default('text'),
    html: z.string().max(WORKSPACE_BLOCK_HTML_MAX).default(''),
    style: z.enum(WORKSPACE_BLOCK_STYLES).default('p'),
    align: z.enum(WORKSPACE_ALIGNMENTS).default('left'),
    attachment_id: z.number().int().optional(),
    after: z.number().int().nullable().default(null),
  })
  .refine((value) => (value.kind === 'image' ? Number.isInteger(value.attachment_id) : true), {
    message: 'blok obrazu potrzebuje attachment_id',
    path: ['attachment_id'],
  });

/**
 * What typing sends: paragraphs whose text changed, in one request per pause
 * rather than one per keystroke. Only text paragraphs — an image paragraph has
 * nothing to type.
 */
export const WorkspaceBlocksPatchSchema = z.object({
  items: z
    .array(
      z
        .object({
          id: z.number().int(),
          html: z.string().max(WORKSPACE_BLOCK_HTML_MAX).optional(),
          style: z.enum(WORKSPACE_BLOCK_STYLES).optional(),
          align: z.enum(WORKSPACE_ALIGNMENTS).optional(),
        })
        .refine(
          (value) =>
            value.html !== undefined || value.style !== undefined || value.align !== undefined,
          { message: 'blok musi zmienić tekst albo kształt' },
        ),
    )
    .min(1)
    .max(WORKSPACE_PATCH_BATCH_MAX),
});

/**
 * One row of the change log, carrying its own payload so the window applies it
 * without asking for anything else. `block` rides along for the paragraph kinds,
 * `workspace` for the ones that describe the workspace (title, members).
 */
export const WorkspaceEventSchema = z.object({
  seq: z.number().int(),
  kind: z.enum(['block', 'block_removed', 'title', 'member', 'member_removed']),
  /** Which paragraph the line is about — for a removal it is all the line can say. */
  block_id: z.number().int().nullable(),
  block: WorkspaceBlockSchema.nullable(),
  workspace: WorkspaceSchema.nullable(),
  /** Who caused it — the window says "Marek to poprawił" instead of guessing. */
  actor_name: z.string(),
  created_at: z.string(),
});

/**
 * `GET .../changes?since=`. `reset: true` says the cursor fell out of the kept
 * log (somebody left the window open for a week) and the document has to be
 * read again from the top.
 */
export const WorkspaceChangesSchema = z.object({
  events: z.array(WorkspaceEventSchema),
  watermark: z.number().int(),
  reset: z.boolean().default(false),
  /** The document as it stands now — the window keeps its own row honest. */
  workspace: WorkspaceSchema,
});

// --- architect (NOTE Architect) ------------------------------------------------

/**
 * Diagramy architektury systemów IT.
 *
 * Jedan diagram to jeden dokument JSON: węzły (elementy z biblioteki), konektory
 * (połączenia z końcówkami i opisami), warstwy i ustawienia widoku. Schemat
 * pilnuje kształtu i limitów, ale nie zna semantyki elementów — biblioteka
 * kształtów żyje we frontendzie, a tu liczy się to, żeby zapis był zawsze
 * kompletny, a odczyt zawsze tym samym kontraktem.
 *
 * `props` i `custom_fields` to wolne pola właściwości (silnik, wersja, port,
 * właściciel…): inspektor dodaje je pod wybranym typem elementu, a serwer
 * przechowuje je jako dane, których nie musi rozumieć.
 */

/** Jedno pole właściwości elementu (klucz → wartość z inspektora). */
export const ArchitectCustomFieldSchema = z.object({
  key: z.string().trim().min(1).max(40),
  label: z.string().trim().max(120),
  value: z.string().max(2_000),
});

/**
 * Węzeł diagramu. `shape` to identyfikator z biblioteki (np. `postgres`),
 * `base` — kształt podstawowy, z którego go rysujemy; `parent_id` mówi, że
 * węzeł leży w kontenerze (domenie, module, środowisku) i że przesuwanie
 * kontenera przenosi też jego.
 */
export const ArchitectNodeSchema = z.object({
  id: z.string().trim().min(1).max(64),
  shape: z.string().trim().min(1).max(64),
  base: z.enum(ARCHITECT_BASE_SHAPES),
  category: z.string().trim().max(64),
  x: z.number(),
  y: z.number(),
  w: z.number().positive().max(10_000),
  h: z.number().positive().max(10_000),
  rotation: z.number().min(-360).max(360).default(0),
  text: z.string().max(2_000).default(''),
  fill: z.string().max(32).default(''),
  stroke: z.string().max(32).default(''),
  stroke_width: z.number().min(0).max(24).default(1.5),
  opacity: z.number().min(0.05).max(1).default(1),
  font_size: z.number().min(6).max(96).default(13),
  font_color: z.string().max(32).default(''),
  bold: z.boolean().default(false),
  italic: z.boolean().default(false),
  underline: z.boolean().default(false),
  align: z.enum(['left', 'center', 'right']).default('center'),
  // Gdzie leży tekst: nad elementem, w nim (brak pola = dziś) albo pod nim.
  text_pos: z.enum(['top', 'center', 'bottom']).optional(),
  icon: z.string().max(16).default(''),
  container: z.boolean().default(false),
  auto_size: z.boolean().default(false),
  locked: z.boolean().default(false),
  hidden: z.boolean().default(false),
  layer_id: z.string().trim().max(64).default('default'),
  parent_id: z.string().trim().max(64).nullable().default(null),
  z: z.number().int().default(0),
  props: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])).default({}),
  custom_fields: z.array(ArchitectCustomFieldSchema).max(50).default([]),
});

/**
 * Konektor między węzłami. Końcówki (`start_head` / `end_head`) ustawiają się
 * niezależnie, `label` jest edytowalny i leży w `label_t` (0 = początek, 1 =
 * koniec linii), a `waypoints` to ręczne punkty przełamania linii łamanej.
 */
export const ArchitectEdgeSchema = z.object({
  id: z.string().trim().min(1).max(64),
  from: z.string().trim().min(1).max(64),
  to: z.string().trim().min(1).max(64),
  from_side: z.enum(ARCHITECT_SIDES).default('auto'),
  to_side: z.enum(ARCHITECT_SIDES).default('auto'),
  style: z.enum(ARCHITECT_EDGE_STYLES).default('orthogonal'),
  start_head: z.enum(ARCHITECT_ARROW_HEADS).default('none'),
  end_head: z.enum(ARCHITECT_ARROW_HEADS).default('arrow'),
  dashed: z.boolean().default(false),
  color: z.string().max(32).default(''),
  width: z.number().min(0).max(24).default(1.5),
  label: z.string().max(500).default(''),
  label_t: z.number().min(0).max(1).default(0.5),
  layer_id: z.string().trim().max(64).default('default'),
  waypoints: z.array(z.object({ x: z.number(), y: z.number() })).max(50).default([]),
  props: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])).default({}),
  custom_fields: z.array(ArchitectCustomFieldSchema).max(50).default([]),
});

/** Warstwa diagramu: nazwa, widoczność, blokada, kolejność (kolejność = pozycja w liście). */
export const ArchitectLayerSchema = z.object({
  id: z.string().trim().min(1).max(64),
  name: z.string().trim().min(1).max(120),
  visible: z.boolean().default(true),
  locked: z.boolean().default(false),
});

/** Ustawienia widoku: siatka, przyciąganie, rozmiar siatki. */
export const ArchitectViewSchema = z.object({
  grid: z.boolean().default(true),
  snap: z.boolean().default(true),
  grid_size: z.number().min(4).max(200).default(20),
});

/**
 * Cały diagram w jednym dokumencie. `format` wersjonuje kształt danych:
 * starsze wersje są podnoszone przez `normalize_data` (frontend), a format
 * nieznany jest odrzucany, zamiast po cichu parsować go na ślepo.
 */
export const ArchitectDiagramDataSchema = z.object({
  format: z.number().int().min(1).default(1),
  nodes: z.array(ArchitectNodeSchema).max(ARCHITECT_NODES_MAX).default([]),
  edges: z.array(ArchitectEdgeSchema).max(ARCHITECT_EDGES_MAX).default([]),
  layers: z.array(ArchitectLayerSchema).max(ARCHITECT_LAYERS_MAX).default([]),
  view: ArchitectViewSchema.default({}),
});

/** Projekt tak, jak widzi go jedna osoba: jej rola i kto jeszcze w nim jest. */
export const ArchitectProjectSchema = z.object({
  id: z.number().int(),
  name: z.string(),
  description: z.string(),
  role: z.enum(['owner', 'edit', 'read']),
  favorite: z.boolean(),
  archived: z.boolean(),
  member_count: z.number().int(),
  member_names: z.array(z.string()),
  diagram_count: z.number().int(),
  created_at: z.string(),
  updated_at: z.string(),
});

export const ArchitectProjectPageSchema = z.object({ items: z.array(ArchitectProjectSchema) });

export const ArchitectProjectCreateSchema = z.object({
  name: z.string().trim().max(ARCHITECT_NAME_MAX).default(''),
  description: z.string().trim().max(ARCHITECT_DESCRIPTION_MAX).default(''),
});

export const ArchitectProjectPatchSchema = z
  .object({
    name: z.string().trim().min(1).max(ARCHITECT_NAME_MAX).optional(),
    description: z.string().trim().max(ARCHITECT_DESCRIPTION_MAX).optional(),
    archived: z.boolean().optional(),
  })
  .refine((value) => Object.keys(value).length > 0, { message: 'nie ma czego zmienić' });

/** Ulubione są ustawieniem jednej osoby, nie projektu — ma własny endpoint. */
export const ArchitectFavoritePutSchema = z.object({ favorite: z.boolean() });

/** Diagram w liście: metadane bez danych (dane są ciężkie i bierze je tylko otwarcie). */
export const ArchitectDiagramSchema = z.object({
  id: z.number().int(),
  project_id: z.number().int(),
  name: z.string(),
  description: z.string(),
  rev: z.number().int(),
  created_at: z.string(),
  updated_at: z.string(),
  updated_by_name: z.string().nullable(),
});

export const ArchitectDiagramPageSchema = z.object({ items: z.array(ArchitectDiagramSchema) });

export const ArchitectDiagramCreateSchema = z.object({
  name: z.string().trim().max(ARCHITECT_NAME_MAX).default(''),
  description: z.string().trim().max(ARCHITECT_DESCRIPTION_MAX).default(''),
});

export const ArchitectDiagramPatchSchema = z
  .object({
    name: z.string().trim().min(1).max(ARCHITECT_NAME_MAX).optional(),
    description: z.string().trim().max(ARCHITECT_DESCRIPTION_MAX).optional(),
  })
  .refine((value) => Object.keys(value).length > 0, { message: 'nie ma czego zmienić' });

/**
 * Zapis diagramu: dane oraz numer wersji, na której osoba je widziała.
 * Serwer porównuje `base_rev` ze swoim licznikiem — gdy ktoś zdążył zapisać
 * wcześniej, odpowiedź to 409 `conflict`, a nie ciche nadpisanie cudzej pracy.
 */
export const ArchitectDiagramSaveSchema = z.object({
  data: ArchitectDiagramDataSchema,
  base_rev: z.number().int().min(0),
});

export const ArchitectDiagramSaveResultSchema = z.object({
  rev: z.number().int(),
  updated_at: z.string(),
});

/** Jedna wersja z historii: sama metadana + rozmiar, dane są do 30 wierszy wstecz. */
export const ArchitectRevisionSchema = z.object({
  id: z.number().int(),
  rev: z.number().int(),
  size: z.number().int(),
  saved_by_name: z.string().nullable(),
  created_at: z.string(),
});

export const ArchitectRevisionPageSchema = z.object({ items: z.array(ArchitectRevisionSchema) });

/** Członek projektu (właściciel liście nie trzeba dodawać — jest kolumną `owner_id`). */
export const ArchitectMemberSchema = z.object({
  user_id: z.number().int(),
  username: z.string(),
  permission: z.enum(ARCHITECT_PERMISSIONS),
});

/** Zaproszenie (`read`/`edit`), zmiana roli albo wycofanie dostępu (`null`). */
export const ArchitectMemberPutSchema = z.object({
  user_id: z.number().int(),
  permission: z.enum(ARCHITECT_PERMISSIONS).nullable(),
});

export const ArchitectMemberPageSchema = z.object({ items: z.array(ArchitectMemberSchema) });

/** Konta, które można zaprosić — wszystkie poza pytającym, jak w Workspace. */
export const ArchitectShareableUsersSchema = z.object({
  items: z.array(z.object({ id: z.number().int(), username: z.string() })),
});

/** Własny element biblioteki: podstawa geometryczna + kolory + ikona + rozmiar. */
export const ArchitectCustomShapeSchema = z.object({
  id: z.string().trim().min(1).max(64),
  name: z.string().trim().min(1).max(120),
  category: z.string().trim().min(1).max(64),
  base: z.enum(ARCHITECT_BASE_SHAPES),
  fill: z.string().max(32).default(''),
  stroke: z.string().max(32).default(''),
  icon: z.string().max(16).default(''),
  w: z.number().positive().max(2_000).default(140),
  h: z.number().positive().max(2_000).default(80),
});

export const ArchitectShapePageSchema = z.object({ items: z.array(ArchitectCustomShapeSchema) });
export const ArchitectShapesPutSchema = z.object({
  shapes: z.array(ArchitectCustomShapeSchema).max(200),
});

/**
 * Kto teraz pracuje nad diagramami projektu: puls obecności z kursorem w
 * układzie diagramu. Okno renderuje je jako obce kursorzyki i listę „edits".
 */
export const ArchitectPresenceSchema = z.object({
  user_id: z.number().int(),
  username: z.string(),
  diagram_id: z.number().int().nullable(),
  x: z.number().nullable(),
  y: z.number().nullable(),
  updated_at: z.string(),
});

export const ArchitectPresencePageSchema = z.object({ items: z.array(ArchitectPresenceSchema) });

/**
 * Wiersz logu zmian projektu. Zdarzenie `diagram` niesie gotowe dane diagramu
 * (tak jak Workspace niesie blok), więc okno stosuje zmianę bez dopraszenia;
 * `reset: true` znaczy, że kursor klienta spadł spod przyciętego logu i trzeba
 * przeczytać projekt od nowa.
 */
export const ArchitectEventSchema = z.object({
  seq: z.number().int(),
  kind: z.enum(['diagram', 'diagram_removed', 'project', 'member', 'member_removed', 'shapes']),
  diagram_id: z.number().int().nullable(),
  diagram: ArchitectDiagramSchema.nullable(),
  data: ArchitectDiagramDataSchema.nullable(),
  project: ArchitectProjectSchema.nullable(),
  member: ArchitectMemberSchema.nullable(),
  actor_name: z.string().nullable(),
  created_at: z.string(),
});

export const ArchitectChangesSchema = z.object({
  events: z.array(ArchitectEventSchema),
  watermark: z.number().int(),
  reset: z.boolean().default(false),
  project: ArchitectProjectSchema,
  presence: z.array(ArchitectPresenceSchema),
});

/** Projekt otwarty w oknie: metadane, lista diagramów, ludzie, własne kształty, watermark. */
export const ArchitectProjectDocSchema = z.object({
  project: ArchitectProjectSchema,
  diagrams: z.array(ArchitectDiagramSchema).max(ARCHITECT_DIAGRAMS_PER_PROJECT_MAX),
  members: z.array(ArchitectMemberSchema),
  shapes: z.array(ArchitectCustomShapeSchema),
  watermark: z.number().int(),
});

/** Diagram otwarty w edytorze: metadane + dane + numer wersji do zapisu. */
export const ArchitectDiagramDetailSchema = z.object({
  diagram: ArchitectDiagramSchema,
  data: ArchitectDiagramDataSchema,
});

// --- icepanel (NOTE IcePanel) ------------------------------------------------

/**
 * Modelowanie C4: JEDEN model architektury (elementy + relacje + hierarchia)
 * i wiele widoków, które są tylko sposobami patrzenia na ten model. dlatego
 * tu Expressem rozchodzą się na dwa dokumenty:
 *
 * - `IcePanelModelSchema` — definicja architektury: elementy trwałymi id,
 *   relacje jako pełnoprawne obiekty, hierarchia przez `parent_id`;
 * - `IcePanelViewDataSchema` — prezentacja: fokus widoku, poziom C4, układ
 *   (pozycje per element), przypięte/ukryte elementy i ustawienia płótna.
 *
 * Ten sam obiekt może być widoczny w wielu widokach; zmiana jego właściwości
 * jest globalna (model), a pozycja i widoczność są lokalne dla widoku.
 */

/** Jedno pole właściwości elementu lub relacji (klucz → wartość z inspektora). */
export const IcePanelCustomFieldSchema = z.object({
  key: z.string().trim().min(1).max(40),
  label: z.string().trim().max(120),
  value: z.string().max(2_000),
});

/**
 * Element architektury: trwały, unikalny id, typ z listy C4, właściwości
 * opisowe (nazwa, opis, technologia, odpowiedzialność, protokół, środowisko,
 * właściciel) i `parent_id` — hierarchia system → kontener → komponent → kod.
 */
export const IcePanelElementSchema = z.object({
  id: z.string().trim().min(1).max(64),
  kind: z.enum(ICEPANEL_ELEMENT_KINDS),
  name: z.string().trim().max(200).default(''),
  description: z.string().max(4_000).default(''),
  technology: z.string().max(200).default(''),
  responsibility: z.string().max(2_000).default(''),
  protocol: z.string().max(120).default(''),
  environment: z.string().max(120).default(''),
  owner: z.string().max(200).default(''),
  parent_id: z.string().trim().max(64).nullable().default(null),
  props: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])).default({}),
  custom_fields: z.array(IcePanelCustomFieldSchema).max(50).default([]),
});

/**
 * Relacja między elementami: pełnoprawny obiekt modelu (nie attribute węzła).
 * `from`/`to` to id elementów, `type` mówi o czym relacja mówi (uses, calls,
 * implements…), `interaction` o trybie wymiany (sync, async albo czysta zależność),
 * a `direction` o tym, czy strzałka jedzie w obie strony.
 */
export const IcePanelRelationSchema = z.object({
  id: z.string().trim().min(1).max(64),
  from: z.string().trim().min(1).max(64),
  to: z.string().trim().min(1).max(64),
  type: z.enum(ICEPANEL_RELATION_TYPES).default('uses'),
  label: z.string().max(500).default(''),
  description: z.string().max(4_000).default(''),
  technology: z.string().max(200).default(''),
  protocol: z.string().max(120).default(''),
  interaction: z.enum(ICEPANEL_INTERACTIONS).default('sync'),
  direction: z.enum(ICEPANEL_DIRECTIONS).default('unidirectional'),
  dashed: z.boolean().default(false),
  props: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])).default({}),
  custom_fields: z.array(IcePanelCustomFieldSchema).max(50).default([]),
});

/**
 * Structural C4 checks shared by every API write. Descriptive warnings (for
 * example an empty description) stay in the frontend validator; duplicate ids,
 * broken parent links and dangling relations are not valid documents.
 */
function validIcePanelModelStructure(model) {
  const byId = new Map();
  for (const element of model.elements) {
    if (byId.has(element.id)) return false;
    byId.set(element.id, element);
  }

  const canHaveChildren = (element) => {
    const tier = ICEPANEL_KIND_TIERS[element.kind] ?? 0;
    return (tier >= 1 && tier <= 3) || ICEPANEL_GROUPING_KINDS.includes(element.kind);
  };

  const canBeChild = (child, parent) => {
    if (!canHaveChildren(parent)) return false;
    if (child.id === parent.id) return false;
    const childTier = ICEPANEL_KIND_TIERS[child.kind] ?? 0;
    const parentTier = ICEPANEL_KIND_TIERS[parent.kind] ?? 0;
    const seen = new Set([child.id]);
    let cursor = parent;
    while (cursor) {
      if (seen.has(cursor.id)) return false;
      seen.add(cursor.id);
      cursor = cursor.parent_id ? byId.get(cursor.parent_id) : undefined;
    }
    if (ICEPANEL_GROUPING_KINDS.includes(parent.kind)) return childTier >= parentTier;
    return childTier === parentTier + 1;
  };

  for (const element of model.elements) {
    if (element.parent_id === null) continue;
    const parent = byId.get(element.parent_id);
    if (!parent || !canBeChild(element, parent)) return false;
  }

  const relationIds = new Set();
  for (const relation of model.relations) {
    if (relationIds.has(relation.id) || !byId.has(relation.from) || !byId.has(relation.to)) return false;
    relationIds.add(relation.id);
  }
  return true;
}

/** Cały model architektury w jednym dokumencie; `format` wersjonuje kształt danych. */
export const IcePanelModelSchema = z
  .object({
    format: z.literal(1).default(1),
    elements: z.array(IcePanelElementSchema).max(ICEPANEL_ELEMENTS_MAX).default([]),
    relations: z.array(IcePanelRelationSchema).max(ICEPANEL_RELATIONS_MAX).default([]),
  })
  .refine(validIcePanelModelStructure, { message: 'model narusza reguły hierarchii C4' });

/**
 * Widok diagramu: fokus (element, w którego architekturę patrzy widok; null =
 * krajobraz wielu systemów), poziom C4, układ (pozycje elementów — osobno niż
 * definicje obiektów!), przypięte i ukryte elementy oraz ustawienia płótna.
 */
export const IcePanelViewDataSchema = z.object({
  format: z.literal(1).default(1),
  focus_id: z.string().trim().max(64).nullable().default(null),
  level: z.enum(ICEPANEL_LEVELS).default('c1'),
  pinned: z.array(z.string().trim().max(64)).max(500).default([]),
  hidden: z.array(z.string().trim().max(64)).max(500).default([]),
  layout: z.record(z.string().trim().max(64), z.object({ x: z.number(), y: z.number() })).default({}),
  view: z
    .object({
      grid: z.boolean().default(true),
      snap: z.boolean().default(true),
      grid_size: z.number().min(4).max(200).default(20),
    })
    .default({}),
});

/** Projekt tak, jak widzi go jedna osoba: jej rola i kto jeszcze w nim jest. */
export const IcePanelProjectSchema = z.object({
  id: z.number().int(),
  name: z.string(),
  description: z.string(),
  role: z.enum(['owner', 'edit', 'read']),
  favorite: z.boolean(),
  archived: z.boolean(),
  member_count: z.number().int(),
  member_names: z.array(z.string()),
  view_count: z.number().int(),
  created_at: z.string(),
  updated_at: z.string(),
});

export const IcePanelProjectPageSchema = z.object({ items: z.array(IcePanelProjectSchema) });

export const IcePanelProjectCreateSchema = z.object({
  name: z.string().trim().max(ICEPANEL_NAME_MAX).default(''),
  description: z.string().trim().max(ICEPANEL_DESCRIPTION_MAX).default(''),
});

export const IcePanelProjectPatchSchema = z
  .object({
    name: z.string().trim().min(1).max(ICEPANEL_NAME_MAX).optional(),
    description: z.string().trim().max(ICEPANEL_DESCRIPTION_MAX).optional(),
    archived: z.boolean().optional(),
  })
  .refine((value) => Object.keys(value).length > 0, { message: 'nie ma czego zmienić' });

/** Ulubione są ustawieniem jednej osoby, nie projektu — ma własny endpoint. */
export const IcePanelFavoritePutSchema = z.object({ favorite: z.boolean() });

/**
 * Widok w liście: metadane bez danych układu. `focus_id` i `level` są kolumnami,
 * bo nawigacja (okruszki, drzewo, „utwórz widok dla elementu") musi je widzieć
 * bez wczytywania treści widoku.
 */
export const IcePanelViewSchema = z.object({
  id: z.number().int(),
  project_id: z.number().int(),
  name: z.string(),
  description: z.string(),
  focus_id: z.string().nullable(),
  level: z.enum(ICEPANEL_LEVELS),
  rev: z.number().int(),
  created_at: z.string(),
  updated_at: z.string(),
  updated_by_name: z.string().nullable(),
});

export const IcePanelViewPageSchema = z.object({ items: z.array(IcePanelViewSchema) });

export const IcePanelViewCreateSchema = z.object({
  name: z.string().trim().max(ICEPANEL_NAME_MAX).default(''),
  description: z.string().trim().max(ICEPANEL_DESCRIPTION_MAX).default(''),
  focus_id: z.string().trim().max(64).nullable().default(null),
  level: z.enum(ICEPANEL_LEVELS).default('c1'),
  find_or_create: z.boolean().optional(),
});

export const IcePanelViewPatchSchema = z
  .object({
    name: z.string().trim().min(1).max(ICEPANEL_NAME_MAX).optional(),
    description: z.string().trim().max(ICEPANEL_DESCRIPTION_MAX).optional(),
    focus_id: z.string().trim().max(64).nullable().optional(),
    level: z.enum(ICEPANEL_LEVELS).optional(),
  })
  .refine((value) => Object.keys(value).length > 0, { message: 'nie ma czego zmienić' });

/**
 * Zapis modelu albo widoku: dane oraz numer wersji, na której osoba pracowała.
 * Serwer porównuje `base_rev` ze swoim licznikiem — 409 `conflict` zamiast
 * cichego nadpisania cudzej pracy.
 */
export const IcePanelSaveSchema = z.object({
  data: z.union([IcePanelModelSchema, IcePanelViewDataSchema]),
  base_rev: z.number().int().min(0),
});

export const IcePanelSaveResultSchema = z.object({
  rev: z.number().int(),
  updated_at: z.string(),
});

/**
 * Jedna wersja z historii: metadata + rozmiar. `target` mówi, czego wersja dotyczy
 * (`model` albo `view`), a `target_id` to id widoku (0 dla modelu).
 */
export const IcePanelRevisionSchema = z.object({
  id: z.number().int(),
  rev: z.number().int(),
  size: z.number().int(),
  saved_by_name: z.string().nullable(),
  created_at: z.string(),
});

export const IcePanelRevisionPageSchema = z.object({ items: z.array(IcePanelRevisionSchema) });

/** Członek projektu (właściciel liście nie trzeba dodawać — jest kolumną `owner_id`). */
export const IcePanelMemberSchema = z.object({
  user_id: z.number().int(),
  username: z.string(),
  permission: z.enum(ICEPANEL_PERMISSIONS),
});

/** Zaproszenie (`read`/`edit`), zmiana roli albo wycofanie dostępu (`null`). */
export const IcePanelMemberPutSchema = z.object({
  user_id: z.number().int(),
  permission: z.enum(ICEPANEL_PERMISSIONS).nullable(),
});

export const IcePanelMemberPageSchema = z.object({ items: z.array(IcePanelMemberSchema) });

/** Konta, które można zaprosić — wszystkie poza pytającym, jak w Workspace. */
export const IcePanelShareableUsersSchema = z.object({
  items: z.array(z.object({ id: z.number().int(), username: z.string() })),
});

/**
 * Wiersz logu zmian projektu. Zdarzenie `model` niesie gotowy model, `view`
 * metadane widoku (czasem z danymi), a `reset: true` znaczy, że kursor klienta
 * spadł spod przyciętego logu i trzeba przeczytać projekt od nowa.
 */
export const IcePanelEventSchema = z.object({
  seq: z.number().int(),
  kind: z.enum(['model', 'view', 'view_removed', 'project', 'member', 'member_removed']),
  view_id: z.number().int().nullable(),
  model: IcePanelModelSchema.nullable(),
  /** Numer wersji modelu, którego dotyczy zdarzenie (null dla pozostałych). */
  model_rev: z.number().int().nullable().default(null),
  view: IcePanelViewSchema.nullable(),
  data: IcePanelViewDataSchema.nullable(),
  project: IcePanelProjectSchema.nullable(),
  member: IcePanelMemberSchema.nullable(),
  actor_name: z.string().nullable(),
  created_at: z.string(),
});

export const IcePanelChangesSchema = z.object({
  events: z.array(IcePanelEventSchema),
  watermark: z.number().int(),
  reset: z.boolean().default(false),
  project: IcePanelProjectSchema,
});

/**
 * Projekt otwarty w oknie: metadane, lista widoków, ludzie, watermark i — bo to
 * serce aplikacji — cały model architektury z numerem wersji.
 */
export const IcePanelProjectDocSchema = z.object({
  project: IcePanelProjectSchema,
  views: z.array(IcePanelViewSchema).max(ICEPANEL_VIEWS_PER_PROJECT_MAX),
  members: z.array(IcePanelMemberSchema),
  model: z.object({
    data: IcePanelModelSchema,
    rev: z.number().int(),
  }),
  watermark: z.number().int(),
});

/** Widok otwarty w edytorze: metadane + dane układu + numer wersji do zapisu. */
export const IcePanelViewDetailSchema = z.object({
  view: IcePanelViewSchema,
  data: IcePanelViewDataSchema,
});

// --- szachalizator -----------------------------------------------------------

export const ChessPlayerSchema = z.object({
  id: z.number().int(),
  user_id: z.number().int(),
  name: z.string(),
  lichess_nick: z.string().nullable(),
  rating: z.number().int().nullable(),
  note: z.string(),
  game_count: z.number().int(),
  created_at: z.string(),
  updated_at: z.string(),
});

const chessPlayerFields = {
  name: z.string().trim().min(1, 'imię i nazwisko są wymagane').max(CHESS_NAME_MAX),
  lichess_nick: z.string().trim().max(CHESS_NICK_MAX).nullable().optional(),
  rating: z.number().int().min(0).max(4000).nullable().optional(),
  note: z.string().max(CHESS_NOTE_MAX).default(''),
};

export const ChessPlayerCreateSchema = z.object(chessPlayerFields);
export const ChessPlayerPatchSchema = z
  .object(chessPlayerFields)
  .partial()
  .refine((value) => Object.keys(value).length > 0, { message: 'nie ma czego zmienić' });

export const ChessGameSchema = z.object({
  id: z.number().int(),
  player_id: z.number().int(),
  white: z.string(),
  black: z.string(),
  result: z.string(),
  date: z.string(),
  event: z.string(),
  entry_type: z.enum(['partia', 'pozycja']),
  source: z.string(),
  external_id: z.string().nullable(),
  pgn: z.string(),
  start_fen: z.string().nullable(),
  start_at_end: z.number().int(),
  board_orientation: z.enum(['white', 'black']),
  note: z.string(),
  analysis_status: z.string(),
  external_job_id: z.string().nullable(),
  analysis_summary: z.string().nullable(),
  created_at: z.string(),
  updated_at: z.string(),
});

const chessGameFields = {
  white: z.string().trim().min(1).max(CHESS_NAME_MAX).default('?'),
  black: z.string().trim().min(1).max(CHESS_NAME_MAX).default('?'),
  result: z.enum(['1-0', '0-1', '1/2-1/2', '*']).default('*'),
  date: z.string().max(30).default(''),
  event: z.string().max(CHESS_NAME_MAX).default(''),
  entry_type: z.enum(['partia', 'pozycja']).default('partia'),
  source: z.string().trim().max(CHESS_NAME_MAX).default('reczne'),
  external_id: z.string().trim().max(200).nullable().optional(),
  pgn: z.string().max(CHESS_PGN_MAX).default(''),
  start_fen: z.string().max(200).nullable().optional(),
  start_at_end: z.boolean().default(false),
  board_orientation: z.enum(['white', 'black']).default('white'),
  note: z.string().max(CHESS_NOTE_MAX).default(''),
  analysis_status: z.string().max(100).default(CHESS_ANALYSIS_STATUS_DEFAULT),
  external_job_id: z.string().max(200).nullable().optional(),
  analysis_summary: z.string().max(CHESS_NOTE_MAX).nullable().optional(),
};

export const ChessGameCreateSchema = z
  .object(chessGameFields)
  .refine((value) => value.pgn.length > 0 || value.start_fen, {
    message: 'podaj PGN albo FEN',
    path: ['pgn'],
  });

export const ChessGamePatchSchema = z
  .object(chessGameFields)
  .partial()
  .refine((value) => Object.keys(value).length > 0, { message: 'nie ma czego zmienić' });

export const ChessSettingsSchema = z
  .object({
    current_password: z.string().min(1).max(PASSWORD_MAX_LENGTH),
    login: z.string(),
    new_password: z.string().min(PASSWORD_MIN_LENGTH).max(PASSWORD_MAX_LENGTH),
    new_password_confirm: z.string(),
  })
  .transform((value) => ({ ...value, login: normalizeUsername(value.login) }))
  .refine((value) => USERNAME_PATTERN.test(value.login), {
    message: USERNAME_HINT,
    path: ['login'],
  })
  .refine((value) => value.new_password === value.new_password_confirm, {
    message: 'nowe hasła różnią się',
    path: ['new_password_confirm'],
  });

export const LichessGamesQuerySchema = z.object({
  nick: z.string().trim().min(1).max(CHESS_NICK_MAX),
  limit: z.coerce.number().int().min(1).max(50).default(10),
});

const AnalysisThresholdsSchema = z.object({
  wdl_drop_threshold: z.number().min(0).max(1).optional(),
  inaccuracy_threshold: z.number().min(0).max(1).optional(),
  min_cp_loss: z.number().min(0).max(100000).optional(),
  min_win_pct_drop: z.number().min(0).max(1).optional(),
  mistake_min_cp_loss: z.number().min(0).max(100000).optional(),
  mistake_min_win_pct_drop: z.number().min(0).max(1).optional(),
  blunder_min_cp_loss: z.number().min(0).max(100000).optional(),
  blunder_min_win_pct_drop: z.number().min(0).max(1).optional(),
  blunder_high_confidence_cp_loss: z.number().min(0).max(100000).optional(),
  blunder_maia_refutation_min_prob: z.number().min(0).max(1).optional(),
  winning_position_cp_margin: z.number().min(0).max(100000).optional(),
  winning_position_max_cp_loss: z.number().min(0).max(100000).optional(),
  lc0_consensus_max_cp_loss: z.number().min(0).max(100000).optional(),
  lc0_consensus_rank: z.number().int().min(1).max(10).optional(),
  lc0_consensus_min_prob: z.number().min(0).max(1).optional(),
  maia_obvious_threshold: z.number().min(0).max(1).optional(),
  trap_maia_max_prob: z.number().min(0).max(1).optional(),
  multipv_spread_tolerance: z.number().min(0).max(1).optional(),
}).strict();

const AnalysisLimitsSchema = z.object({
  stockfish: z.number().int().min(1).max(10_000_000).optional(),
  lc0: z.number().int().min(1).max(10_000_000).optional(),
}).strict();

const AnalysisEngineOptionsSchema = z.object({
  multi_pv: z.number().int().min(1).max(10).optional(),
  stockfish_threads: z.number().int().min(1).max(16).optional(),
  stockfish_hash: z.number().int().min(16).max(1024).optional(),
}).strict();

export const ChessAnalysisStartSchema = z.object({
  preset: z.enum(['quick', 'deep']).default('quick'),
  white_elo: z.number().int().min(100).max(3500).nullable().optional(),
  black_elo: z.number().int().min(100).max(3500).nullable().optional(),
  thresholds: AnalysisThresholdsSchema.optional(),
  limits: AnalysisLimitsSchema.optional(),
  engine_options: AnalysisEngineOptionsSchema.optional(),
});

export const MistakeListQuerySchema = z.object({
  player_id: z.coerce.number().int().positive().optional(),
  game_id: z.coerce.number().int().positive().optional(),
  error_class: z.enum(['out_of_control', 'risky_trap', 'unclear_mistake']).optional(),
  tag: z.string().trim().max(100).optional(),
  phase: z.enum(['opening', 'middlegame', 'endgame']).optional(),
  min_wdl_drop: z.coerce.number().min(0).max(1).optional(),
  sort: z.enum(['wdl_drop_desc', 'wdl_drop_asc', 'ply_asc', 'ply_desc', 'created_desc']).default('wdl_drop_desc'),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});

// --- tłumacz ----------------------------------------------------------------

/**
 * A language a client may ask for.
 *
 * The empty string means „detect it for me" — the translation backend takes no
 * source code at all in that case, so it is the wire value for `auto`, not a
 * placeholder some route has to remember to strip.
 */
const languageCodes = TRANSLATOR_LANGUAGES.map((language) => language.code);
const sourceCodeSchema = z.enum(['', TRANSLATOR_AUTO, ...languageCodes]);
const targetCodeSchema = z.enum(languageCodes);

/** One translation request. `llm` is an alias of the model, never its address. */
export const TranslatorRequestSchema = z.object({
  text: z.string().min(1, 'wpisz tekst do przetłumaczenia').max(TRANSLATOR_TEXT_MAX, 'tekst jest za długi'),
  source: sourceCodeSchema.default(''),
  target: targetCodeSchema,
  context: z.string().trim().max(TRANSLATOR_CONTEXT_MAX, 'kontekst jest za długi').default(''),
  llm: z.string().trim().max(24).optional(),
  stream: z.boolean().default(false),
});

/** Asking which language a piece of text is. Short by design: a sample is enough. */
export const TranslatorDetectSchema = z.object({
  text: z.string().trim().min(1, 'brak tekstu').max(2000, 'do wykrycia wystarczy krótki fragment'),
  llm: z.string().trim().max(24).optional(),
});

/** What the translation backend answers on `status`. */
export const TranslatorStatusSchema = z.object({
  default: z.string(),
  providers: z.array(
    z.object({ alias: z.string(), name: z.string(), online: z.boolean() }),
  ),
});

/**
 * Translator settings of one account: which pair of languages to open with and
 * what hint to send along. The model is deliberately absent — which machine is
 * awake changes through the day, so the app takes it from `status` instead of
 * remembering a choice that stopped being true.
 */
export const TranslatorSettingsSchema = z
  .object({
    source: sourceCodeSchema.default(TRANSLATOR_AUTO),
    target: targetCodeSchema.default('en'),
    default_source: z.enum(languageCodes).default('pl'),
    default_target: targetCodeSchema.default('en'),
    context: z.string().trim().max(TRANSLATOR_CONTEXT_MAX, 'kontekst jest za długi').default(''),
    ocr_auto: z.boolean().default(true),
  })
  .refine((value) => value.default_source !== value.default_target, {
    message: 'para domyślna nie może tłumaczyć języka na ten sam język',
    path: ['default_target'],
  })
  .refine((value) => value.source === TRANSLATOR_AUTO || value.source !== value.target, {
    message: 'tłumaczenie z języka na ten sam język nie ma sensu',
    path: ['source'],
  });

/**
 * Validate inbound data or throw an error the middleware turns into the uniform
 * error body. Keeps route handlers free of branching.
 *
 * @param {z.ZodTypeAny} schema
 * @param {unknown} data
 * @param {string} code - error code reported to the client
 * @returns {any} parsed data
 */
export function parseOrThrow(schema, data, code = 'validation_error') {
  const result = schema.safeParse(data);
  if (result.success) return result.data;

  const details = result.error.issues.map((issue) => ({
    path: issue.path.join('.'),
    message: issue.message,
  }));
  const error = new Error(details[0]?.message ?? 'invalid payload');
  error.code = code;
  error.status = 400;
  error.details = details;
  throw error;
}
