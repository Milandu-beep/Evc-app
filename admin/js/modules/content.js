import { h } from "../ui/dom.js";
import { badge } from "../ui/badge.js";
import { getLang } from "../core/i18n.js";
import * as fmt from "../core/format.js";
import * as api from "../core/api.js";

// Description déclarative des modules de contenu (docs/ADMIN_FRONTEND.md §2). Le moteur générique (pages/resourceList.js,
// pages/resourceEdit.js) en déduit la liste, la fiche, le formulaire et les actions. Les règles (états, transitions, champs)
// reprennent celles de l'API (docs/API.md) ; le serveur reste le seul juge.

// Titre affiché : langue de l'interface, sinon le français.
export const titleOf = (item, field = "title") => item?.translations?.[getLang()]?.[field] ?? item?.translations?.fr?.[field] ?? "—";

const thumb = (image) => (image?.thumbnailUrl || image?.url ? h("img", { src: image.thumbnailUrl ?? image.url, alt: "", class: "thumb", loading: "lazy" }) : h("span", { class: "thumb thumb--empty", "aria-hidden": "true" }));
const titleCell = (imageOf) => (item) => h("span", { class: "cell-title" }, thumb(imageOf(item)), h("span", {}, titleOf(item)));
const flags = (item) => (item.isFeatured ? h("span", { class: "badge badge--accent" }, "★") : null);

const PUBLISH_STATES = ["DRAFT", "SCHEDULED", "PUBLISHED", "ARCHIVED"];
const SIMPLE_STATES = ["DRAFT", "PUBLISHED", "ARCHIVED"];

// Transitions communes (API : POST /:id/<action>)
const T = {
  publish: (from) => ({ action: "publish", icon: "eye", from }),
  schedule: (from) => ({ action: "schedule", icon: "clock", from, body: { name: "publishAt", type: "datetime", label: "fields.publishAt", required: true } }),
  unpublish: (from) => ({ action: "unpublish", icon: "eyeOff", from }),
  archive: (from) => ({ action: "archive", icon: "archive", from, confirm: true }),
  unarchive: (from) => ({ action: "unarchive", icon: "restore", from: from ?? ["ARCHIVED"] }),
};
const scheduledLifecycle = [
  T.publish(["DRAFT", "SCHEDULED"]), T.schedule(["DRAFT", "SCHEDULED"]), T.unpublish(["PUBLISHED", "SCHEDULED"]),
  T.archive(["DRAFT", "SCHEDULED", "PUBLISHED"]), T.unarchive(),
];
const simpleLifecycle = [T.publish(["DRAFT"]), T.unpublish(["PUBLISHED"]), T.archive(["DRAFT", "PUBLISHED"]), T.unarchive()];

const featured = { name: "isFeatured", type: "checkbox", label: "fields.isFeatured" };
const sortOrder = { name: "sortOrder", type: "number", label: "fields.sortOrder", min: 0, max: 100000, help: "help.sortOrder" };
const opts = (values, group) => values.map((value) => ({ value, labelKey: `codes.${group}.${value}` }));

// Options chargées depuis l'API, libellé dans la langue de l'interface
const relation = (path, labelOf, query = {}) => async () => (await api.list(path, { limit: 100, ...query })).items.map((i) => ({ value: i.id, label: labelOf(i) }));

const translationsOf = (item, fields) =>
  Object.fromEntries(Object.entries(item.translations ?? {}).map(([lang, tr]) => [lang, Object.fromEntries(fields.map((f) => [f, tr?.[f] ?? null]))]));

const statusColumn = (key) => ({ key, label: "fields.state", render: (i) => h("span", { class: "cell-badges" }, badge(i[key], "state"), flags(i)) });
const updatedColumn = { key: "updatedAt", label: "fields.updatedAt", sort: "updatedAt", render: (i) => fmt.dateTime(i.updatedAt), class: "hide-sm" };

// ---------------------------------------------------------------------------
export const events = {
  key: "events",
  api: "/admin/events",
  permission: "EVENTS",
  icon: "calendar",
  folder: "events/covers",
  stateFilter: { param: "state", values: ["DRAFT", "SCHEDULED", "PUBLISHED", "ENDED", "CANCELLED", "ARCHIVED"] },
  statusKey: "status",
  stateKey: "state",
  defaultSort: { sort: "startsAt", order: "desc" },
  filters: [{ name: "type", type: "select", label: "fields.type", options: opts(["SERVICE", "CONFERENCE", "SEMINAR", "RETREAT", "YOUTH", "PRAYER", "EVANGELISM", "OTHER"], "eventType") }],
  columns: [
    { key: "title", label: "fields.title", render: titleCell((i) => i.coverImage) },
    { key: "startsAt", label: "fields.startsAt", sort: "startsAt", render: (i) => fmt.dateTime(i.startsAt) },
    { key: "type", label: "fields.type", render: (i) => badge(i.type, "eventType", "neutral"), class: "hide-sm" },
    statusColumn("state"),
    updatedColumn,
  ],
  form: {
    translations: { required: ["fr"], fields: [
      { name: "title", type: "text", label: "fields.title", required: true, max: 150, wide: true },
      { name: "location", type: "text", label: "fields.location", max: 200, nullable: true, wide: true },
      { name: "description", type: "textarea", label: "fields.description", max: 10000, rows: 5, nullable: true, wide: true, help: "help.optionalDescription" },
    ] },
    // L'essentiel d'abord (titre, date, lieu, affiche) ; le reste replié dans « Plus d'options ».
    sections: [
      { title: "sections.schedule", fields: [
        { name: "startsAt", type: "datetime", label: "fields.startsAt", required: true },
        { name: "type", type: "select", label: "fields.type", options: opts(["SERVICE", "CONFERENCE", "SEMINAR", "RETREAT", "YOUTH", "PRAYER", "EVANGELISM", "OTHER"], "eventType"), required: true, noEmpty: true },
      ] },
      { title: "sections.media", fields: [{ name: "coverImageId", type: "upload", kind: "image", folder: "events/covers", label: "fields.coverImage", nullable: true, wide: true }] },
      { title: "sections.sharing", fields: [{ name: "notifyOnPublish", type: "checkbox", label: "fields.notifyOnPublish" }, featured] },
      { collapsed: true, fields: [
        { name: "endsAt", type: "datetime", label: "fields.endsAt", nullable: true, help: "help.endsAt" },
        { name: "capacity", type: "number", label: "fields.capacity", min: 1, max: 1000000, nullable: true, help: "help.capacity" },
        { name: "registrationRequired", type: "checkbox", label: "fields.registrationRequired" },
        { name: "registrationUrl", type: "url", label: "fields.registrationUrl", nullable: true, max: 500 },
        { name: "color", type: "color", label: "fields.color", nullable: true },
        { name: "icon", type: "text", label: "fields.icon", nullable: true, max: 40, help: "help.icon" },
      ] },
    ],
  },
  defaults: { type: "OTHER" },
  toForm: (i) => ({ ...i, coverImageId: i.coverImage, translations: translationsOf(i, ["title", "description", "location"]) }),
  transitions: [
    T.publish(["DRAFT", "SCHEDULED", "CANCELLED"]), T.schedule(["DRAFT", "SCHEDULED"]), T.unpublish(["PUBLISHED", "SCHEDULED", "CANCELLED"]),
    { action: "cancel", icon: "ban", from: ["PUBLISHED"], danger: true, body: { name: "reason", type: "textarea", label: "fields.reason", max: 500 } },
    T.archive(["DRAFT", "SCHEDULED", "PUBLISHED", "CANCELLED"]), T.unarchive(),
  ],
  deletable: ["DRAFT", "SCHEDULED", "ARCHIVED"],
  readOnly: ["ARCHIVED"],
  summary: (i) => [["fields.startsAt", fmt.dateTime(i.startsAt)], ["fields.spots", i.capacity ? `${i.registeredCount} / ${i.capacity}` : null], ["fields.publishAt", i.status === "SCHEDULED" ? fmt.dateTime(i.publishAt) : null]],
};

// ---------------------------------------------------------------------------
export const news = {
  key: "news",
  api: "/admin/news",
  permission: "NEWS",
  icon: "news",
  stateFilter: { param: "state", values: PUBLISH_STATES },
  statusKey: "status",
  stateKey: "state",
  defaultSort: { sort: "createdAt", order: "desc" },
  filters: [{ name: "featured", type: "bool", label: "fields.isFeatured" }],
  columns: [
    { key: "title", label: "fields.title", render: titleCell((i) => i.coverImage) },
    statusColumn("state"),
    { key: "publishedAt", label: "fields.publishedAt", sort: "publishedAt", render: (i) => fmt.dateTime(i.publishedAt ?? i.publishAt), class: "hide-sm" },
    updatedColumn,
  ],
  form: {
    translations: { required: ["fr"], fields: [
      { name: "title", type: "text", label: "fields.title", required: true, max: 200, wide: true },
      { name: "excerpt", type: "textarea", label: "fields.excerpt", max: 500, rows: 3, nullable: true, wide: true, help: "help.excerpt" },
      { name: "content", type: "textarea", label: "fields.content", required: true, max: 50000, rows: 12, wide: true },
    ] },
    sections: [
      { title: "sections.media", fields: [{ name: "coverImageId", type: "upload", kind: "image", folder: "news/covers", label: "fields.coverImage", nullable: true, wide: true }] },
      { title: "sections.sharing", fields: [{ name: "notifyOnPublish", type: "checkbox", label: "fields.notifyOnPublish" }, featured] },
    ],
  },
  toForm: (i) => ({ ...i, coverImageId: i.coverImage, translations: translationsOf(i, ["title", "excerpt", "content"]) }),
  transitions: scheduledLifecycle,
  deletable: ["DRAFT", "SCHEDULED", "ARCHIVED"],
  readOnly: ["ARCHIVED"],
  summary: (i) => [["fields.publishedAt", fmt.dateTime(i.publishedAt)], ["fields.publishAt", i.status === "SCHEDULED" ? fmt.dateTime(i.publishAt) : null]],
};

// ---------------------------------------------------------------------------
export const dailyMessages = {
  key: "dailyMessages",
  route: "daily-messages",
  api: "/admin/daily-messages",
  permission: "DAILY_MESSAGES",
  icon: "sun",
  stateFilter: { param: "state", values: PUBLISH_STATES },
  statusKey: "status",
  stateKey: "state",
  defaultSort: { sort: "date", order: "desc" },
  filters: [],
  columns: [
    { key: "date", label: "fields.date", sort: "date", render: (i) => h("span", { class: "cell-title" }, thumb(i.image), h("span", {}, h("strong", {}, fmt.day(i.date)), h("br"), titleOf(i))) },
    { key: "theme", label: "fields.theme", render: (i) => titleOf(i, "theme"), class: "hide-sm" },
    { key: "phase", label: "fields.phase", render: (i) => badge(i.phase, "phase"), class: "hide-sm" },
    statusColumn("state"),
  ],
  form: {
    translations: { required: ["fr"], fields: [
      { name: "title", type: "text", label: "fields.title", required: true, max: 150, wide: true },
      { name: "content", type: "textarea", label: "fields.content", required: true, max: 10000, rows: 10, wide: true },
      { name: "verseReference", type: "text", label: "fields.verseReference", max: 100, nullable: true, placeholder: "placeholders.verse" },
      { name: "theme", type: "text", label: "fields.theme", max: 60, nullable: true },
      { name: "verseText", type: "textarea", label: "fields.verseText", max: 1000, rows: 3, nullable: true, wide: true },
      { name: "notificationTitle", type: "text", label: "fields.notificationTitle", max: 80, nullable: true },
      { name: "notificationBody", type: "text", label: "fields.notificationBody", max: 240, nullable: true },
    ] },
    sections: [
      { title: "sections.schedule", fields: [{ name: "date", type: "date", label: "fields.date", required: true, help: "help.dailyDate" }] },
      { title: "sections.media", fields: [{ name: "imageId", type: "upload", kind: "image", folder: "daily-messages", label: "fields.image", nullable: true, wide: true }] },
      { title: "sections.options", fields: [{ name: "sendNotification", type: "checkbox", label: "fields.sendNotification" }] },
    ],
  },
  defaults: () => ({ date: fmt.todayYmd() }),
  toForm: (i) => ({ ...i, imageId: i.image, translations: translationsOf(i, ["title", "content", "verseReference", "verseText", "theme", "notificationTitle", "notificationBody"]) }),
  transitions: scheduledLifecycle,
  deletable: ["DRAFT", "SCHEDULED", "ARCHIVED"],
  readOnly: ["ARCHIVED"],
  summary: (i) => [["fields.date", fmt.day(i.date)], ["fields.readingTime", i.translations?.fr?.estimatedReadingTime ? `${i.translations.fr.estimatedReadingTime} min` : null]],
};

// ---------------------------------------------------------------------------
const SPEAKER_ROLES = ["PREACHER", "GUEST_PREACHER", "TRANSLATOR", "WORSHIP_LEADER", "MODERATOR", "PRAYER", "OTHER"];
export const sermons = {
  key: "sermons",
  api: "/admin/sermons",
  permission: "SERMONS",
  icon: "mic",
  stateFilter: { param: "state", values: PUBLISH_STATES },
  statusKey: "status",
  stateKey: "state",
  defaultSort: { sort: "date", order: "desc" },
  filters: [{ name: "seriesId", type: "select", label: "fields.series", load: relation("/admin/sermon-series", (s) => titleOf(s)) }],
  columns: [
    { key: "title", label: "fields.title", render: titleCell((i) => i.cover) },
    { key: "date", label: "fields.date", sort: "date", render: (i) => fmt.day(i.date) },
    { key: "preacher", label: "fields.preacher", render: (i) => i.speakers?.find((s) => s.role === "PREACHER")?.person?.name ?? "—", class: "hide-sm" },
    statusColumn("state"),
    { key: "views", label: "fields.views", sort: "viewCount", render: (i) => fmt.number(i.stats?.views), class: "hide-sm num" },
  ],
  form: {
    translations: { required: ["fr"], fields: [
      { name: "title", type: "text", label: "fields.title", required: true, max: 150, wide: true },
      { name: "description", type: "textarea", label: "fields.description", max: 3000, rows: 6, nullable: true, wide: true },
      { name: "theme", type: "text", label: "fields.theme", max: 60, nullable: true },
      { name: "verseReferences", type: "lines", label: "fields.verseReferences", rows: 3, help: "help.lines" },
    ] },
    sections: [
      { title: "sections.general", fields: [
        { name: "date", type: "date", label: "fields.date", required: true },
        { name: "preacherId", type: "select", label: "fields.preacher", load: relation("/admin/people", (p) => p.name), nullable: true, help: "help.preacher" },
      ] },
      { title: "sections.media", fields: [
        { name: "audioFileId", type: "upload", kind: "audio", folder: "sermons/audio", label: "fields.audio", nullable: true },
        { name: "videoFileId", type: "upload", kind: "video", folder: "sermons/video", label: "fields.video", nullable: true, help: "help.videoOrYoutube" },
        { name: "youtubeUrl", type: "url", label: "fields.youtubeUrl", nullable: true, max: 300, wide: true },
        { name: "coverImageId", type: "upload", kind: "image", folder: "sermons/thumbnails", label: "fields.coverImage", nullable: true, help: "help.sermonCover" },
      ] },
      { title: "sections.sharing", fields: [{ name: "notifyOnPublish", type: "checkbox", label: "fields.notifyOnPublish" }, featured] },
      { collapsed: true, fields: [
        { name: "seriesId", type: "select", label: "fields.series", load: relation("/admin/sermon-series", (s) => titleOf(s)), nullable: true },
        { name: "seriesPosition", type: "number", label: "fields.seriesPosition", min: 1, max: 1000, nullable: true },
        { name: "tags", type: "tags", label: "fields.tags", wide: true },
      ] },
    ],
  },
  defaults: () => ({ date: fmt.todayYmd() }),
  toForm: (i) => ({
    ...i,
    coverImageId: i.coverImage,
    audioFileId: i.audio ? { ...i.audio, originalFilename: i.audio.originalFilename ?? "MP3" } : null,
    videoFileId: i.video ? { ...i.video, originalFilename: i.video.originalFilename ?? "Vidéo" } : null,
    youtubeUrl: i.youtube?.watchUrl ?? null,
    seriesId: i.series?.id ?? null,
    preacherId: i.speakers?.find((s) => s.role === "PREACHER")?.person?.id ?? null,
    translations: translationsOf(i, ["title", "description", "theme", "verseReferences"]),
  }),
  transitions: scheduledLifecycle,
  deletable: ["DRAFT", "SCHEDULED", "ARCHIVED"],
  readOnly: ["ARCHIVED"],
  summary: (i) => [["fields.duration", i.durationSeconds ? fmt.duration(i.durationSeconds) : null], ["fields.views", fmt.number(i.stats?.views)], ["fields.plays", fmt.number(i.stats?.plays)], ["fields.downloads", fmt.number(i.stats?.downloads)]],
  extensions: ["sermonDocuments"],
  speakerRoles: SPEAKER_ROLES,
};

// ---------------------------------------------------------------------------
export const series = {
  key: "series",
  route: "sermon-series",
  api: "/admin/sermon-series",
  permission: "SERMONS",
  icon: "layers",
  stateFilter: { param: "status", values: SIMPLE_STATES },
  statusKey: "status",
  stateKey: "status",
  defaultSort: { sort: "sortOrder", order: "asc" },
  filters: [],
  columns: [
    { key: "title", label: "fields.title", render: titleCell((i) => i.coverImage) },
    { key: "sermonCount", label: "fields.sermonCount", render: (i) => fmt.number(i.sermonCount), class: "num" },
    statusColumn("status"),
    updatedColumn,
  ],
  form: {
    translations: { required: ["fr"], fields: [
      { name: "title", type: "text", label: "fields.title", required: true, max: 150, wide: true },
      { name: "description", type: "textarea", label: "fields.description", max: 2000, rows: 5, nullable: true, wide: true },
    ] },
    sections: [
      { title: "sections.media", fields: [{ name: "coverImageId", type: "upload", kind: "image", folder: "sermons/thumbnails", label: "fields.coverImage", nullable: true, wide: true }] },
      { title: "sections.options", fields: [featured, sortOrder] },
    ],
  },
  toForm: (i) => ({ ...i, coverImageId: i.coverImage, translations: translationsOf(i, ["title", "description"]) }),
  transitions: simpleLifecycle,
  deletable: ["DRAFT", "ARCHIVED"],
  readOnly: [],
};

// ---------------------------------------------------------------------------
const PERSON_CATEGORIES = ["PASTOR", "TEAM", "SPEAKER", "LEADER", "OTHER"];
export const people = {
  key: "people",
  api: "/admin/people",
  permission: "PEOPLE",
  icon: "users",
  stateFilter: { param: "status", values: SIMPLE_STATES },
  statusKey: "status",
  stateKey: "status",
  defaultSort: { sort: "sortOrder", order: "asc" },
  filters: [{ name: "category", type: "select", label: "fields.category", options: opts(PERSON_CATEGORIES, "category") }],
  title: (i) => i.name ?? `${i.firstName} ${i.lastName}`,
  columns: [
    { key: "name", label: "fields.name", sort: "lastName", render: (i) => h("span", { class: "cell-title" }, thumb(i.photo), h("span", {}, i.name, h("br"), h("small", { class: "muted" }, titleOf(i) === "—" ? "" : titleOf(i)))) },
    { key: "categories", label: "fields.categories", render: (i) => h("span", { class: "cell-badges" }, (i.categories ?? []).map((c) => badge(c, "category", "neutral"))), class: "hide-sm" },
    statusColumn("status"),
  ],
  form: {
    translations: { required: [], title: "sections.profile", fields: [
      { name: "title", type: "text", label: "fields.personTitle", max: 120, nullable: true, placeholder: "placeholders.personTitle", wide: true },
      { name: "bio", type: "textarea", label: "fields.bio", max: 5000, rows: 8, nullable: true, wide: true },
    ] },
    sections: [
      { title: "sections.general", fields: [
        { name: "firstName", type: "text", label: "fields.firstName", required: true, max: 80 },
        { name: "lastName", type: "text", label: "fields.lastName", required: true, max: 80 },
        { name: "categories", type: "checks", label: "fields.categories", options: opts(PERSON_CATEGORIES, "category"), wide: true },
        sortOrder,
      ] },
      { title: "sections.media", fields: [{ name: "photoId", type: "upload", kind: "image", folder: "people", label: "fields.photo", nullable: true, wide: true }] },
    ],
  },
  toForm: (i) => ({ ...i, photoId: i.photo, translations: translationsOf(i, ["title", "bio"]) }),
  transitions: simpleLifecycle,
  deletable: ["DRAFT", "ARCHIVED"],
  readOnly: [],
};

// ---------------------------------------------------------------------------
export const gallery = {
  key: "gallery",
  api: "/admin/gallery/albums",
  permission: "GALLERY",
  icon: "image",
  stateFilter: { param: "status", values: SIMPLE_STATES },
  statusKey: "status",
  stateKey: "status",
  defaultSort: { sort: "date", order: "desc" },
  filters: [{ name: "featured", type: "bool", label: "fields.isFeatured" }],
  columns: [
    { key: "title", label: "fields.title", render: titleCell((i) => i.cover ?? i.coverImage) },
    { key: "date", label: "fields.date", sort: "date", render: (i) => fmt.day(i.date) },
    { key: "itemCount", label: "fields.itemCount", render: (i) => fmt.number(i.itemCount), class: "num hide-sm" },
    statusColumn("status"),
  ],
  form: {
    translations: { required: ["fr"], fields: [
      { name: "title", type: "text", label: "fields.title", required: true, max: 150, wide: true },
      { name: "description", type: "textarea", label: "fields.description", max: 2000, rows: 4, nullable: true, wide: true },
    ] },
    sections: [
      { title: "sections.general", fields: [
        { name: "date", type: "date", label: "fields.date" },
        { name: "linkedEventId", type: "select", label: "fields.linkedEvent", load: relation("/admin/events", (e) => `${titleOf(e)} (${fmt.day(e.startsAt?.slice(0, 10))})`, { sort: "startsAt", order: "desc" }), nullable: true },
      ] },
      { collapsed: true, fields: [featured, sortOrder] },
      { title: "sections.media", fields: [{ name: "coverImageId", type: "upload", kind: "image", folder: "gallery", label: "fields.coverImage", nullable: true, wide: true, help: "help.albumCover" }] },
    ],
  },
  toForm: (i) => ({ ...i, coverImageId: i.coverImage, translations: translationsOf(i, ["title", "description"]) }),
  transitions: simpleLifecycle,
  deletable: ["DRAFT", "ARCHIVED"],
  readOnly: ["ARCHIVED"],
  summary: (i) => [["fields.itemCount", fmt.number(i.itemCount)]],
  extensions: ["galleryItems"],
};

export const CONTENT_MODULES = [events, news, dailyMessages, sermons, series, people, gallery];
for (const m of CONTENT_MODULES) m.route ??= m.key;
