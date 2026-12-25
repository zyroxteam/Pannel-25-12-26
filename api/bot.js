// ============================================================
//  KMJ TIPS - REMOTE CONTROL BOT  (single file: api/bot.js)
//  Host: Vercel (serverless)  |  Control: Telegram Bot buttons
//  App : kmj-remote1.dex reads  GET  /api/bot?config=1
//        and reports back via   POST /api/bot?ack=1
//
//  Environment Variables (Vercel > Settings > Environment Variables):
//    BOT_TOKEN                    Telegram bot token from @BotFather
//    OWNER_ID                     Your numeric Telegram ID (admin only)
//    SETUP_KEY                    Any secret text, used once for webhook setup
//    UPSTASH_REDIS_REST_URL       Free storage (recommended) - upstash.com
//    UPSTASH_REDIS_REST_TOKEN     Free storage token
//    -- OR instead of Upstash --
//    FIREBASE_DB_URL              e.g. https://your-db-default-rtdb.firebaseio.com
//
//  One-time setup after deploy:
//    Open: https://YOUR-APP.vercel.app/api/bot?setup=1&key=YOUR_SETUP_KEY
//    Then send /start to your bot.
//
//  Security: the bot token never reaches the app. The toast image is
//  proxied through /api/bot?image=1 so the token stays hidden.
// ============================================================

const BOT_TOKEN = process.env.BOT_TOKEN || "";
const OWNER_ID = String(process.env.OWNER_ID || "");
const SETUP_KEY = process.env.SETUP_KEY || "";
const UPSTASH_URL = process.env.UPSTASH_REDIS_REST_URL || "";
const UPSTASH_TOKEN = process.env.UPSTASH_REDIS_REST_TOKEN || "";
const FIREBASE_DB_URL = (process.env.FIREBASE_DB_URL || "").replace(/\/+$/, "");

const DEFAULT_CONFIG = {
  rev: 1,
  system_enabled: true,
  app_name: "KMJ TIPS",

  update_enabled: true,
  force_update: false,
  force_update_all: false,
  latest_version_code: 1,
  latest_version_name: "1.0",
  update_title: "🚀 New Update Available!",
  update_message: "A new version is available with bug fixes and new features.",
  download_link: "",
  total_downloads: 0,

  join_enabled: false,
  force_join: false,
  join_title: "📢 Join Our Channel",
  join_message: "Join our Telegram channel for updates and new features.",
  join_button_text: "📢 JOIN CHANNEL",
  telegram_link: "https://t.me/KMJTRICK",
  join_recheck_hours: 0,

  maintenance: false,
  maintenance_title: "🛠 Maintenance Mode",
  maintenance_message: "The app is under maintenance. Please try again later.",

  announcement_enabled: false,
  announcement_id: 0,
  announcement_title: "📢 Announcement",
  announcement_message: "",
  announcement_button_text: "OPEN",
  announcement_button_link: "",

  toast_enabled: true,
  toast_id: 1,
  toast_mode: "every_launch",
  toast_title: "KMJ TIPS",
  toast_text: "Welcome to KMJ TIPS ✨ Join our Telegram channel for daily updates",
  toast_image_url: "",
  toast_image_file_id: "",
  toast_link: "https://t.me/KMJTRICK",
  toast_duration_ms: 5000,

  poll_seconds: 60,
  updated_at: ""
};

const DEFAULT_META = {
  pending_action: "",
  pending_since: 0,
  notified_rev: 0,
  ack_rev: 0,
  ack_count: 0,
  last_ack: null
};

// Fields the admin can edit by sending a text message to the bot.
const EDITABLE_FIELDS = {
  latest_version_code: { label: "Latest Version Code", type: "int", example: "2" },
  latest_version_name: { label: "Latest Version Name", type: "text", example: "2.0" },
  update_title: { label: "Update Title", type: "text", example: "🚀 New Update Available!" },
  update_message: { label: "Update Message / Changelog", type: "text", example: "Bug fixes + new features added." },
  download_link: { label: "Download Link", type: "url", example: "https://example.com/app.apk" },
  total_downloads: { label: "Total Downloads", type: "int", example: "12500" },
  telegram_link: { label: "Telegram Channel Link", type: "url", example: "https://t.me/KMJTRICK" },
  join_title: { label: "Join Title", type: "text", example: "📢 Join Our Channel" },
  join_message: { label: "Join Message", type: "text", example: "Join our channel to continue." },
  join_button_text: { label: "Join Button Text", type: "text", example: "📢 JOIN CHANNEL" },
  join_recheck_hours: { label: "Join Recheck Hours (0 = ask once only)", type: "int", example: "24" },
  maintenance_title: { label: "Maintenance Title", type: "text", example: "🛠 Maintenance Mode" },
  maintenance_message: { label: "Maintenance Message", type: "text", example: "Back in 1 hour." },
  announcement_title: { label: "Announcement Title", type: "text", example: "📢 Announcement" },
  announcement_message: { label: "Announcement Message", type: "text", example: "New feature is live!" },
  announcement_button_text: { label: "Announcement Button Text", type: "text", example: "OPEN" },
  announcement_button_link: { label: "Announcement Button Link", type: "url", example: "https://t.me/KMJTRICK" },
  toast_title: { label: "Toast Title", type: "text", example: "KMJ TIPS" },
  toast_text: { label: "Toast Running Text", type: "text", example: "Welcome to KMJ TIPS ✨ New update is live" },
  toast_image_url: { label: "Toast Image URL", type: "url", example: "https://example.com/logo.png" },
  toast_link: { label: "Toast Tap Link", type: "url", example: "https://t.me/KMJTRICK" },
  toast_duration_ms: { label: "Toast Duration (ms)", type: "int", example: "5000" },
  poll_seconds: { label: "Live Poll Seconds (min 30)", type: "int", example: "60" },
  app_name: { label: "App Name", type: "text", example: "KMJ TIPS" }
};

// ============================================================ STORAGE
// Vercel functions are stateless, so the config lives in Upstash Redis
// (free) or Firebase Realtime Database. Without either, an in-memory
// fallback is used and the config resets when the function restarts.

let memoryStore = {};

async function storeGet(key) {
  try {
    if (UPSTASH_URL && UPSTASH_TOKEN) {
      const r = await fetch(UPSTASH_URL, {
        method: "POST",
        headers: {
          Authorization: "Bearer " + UPSTASH_TOKEN,
          "Content-Type": "application/json"
        },
        body: JSON.stringify(["GET", key])
      });
      const data = await r.json();
      return data && data.result ? JSON.parse(data.result) : null;
    }
    if (FIREBASE_DB_URL) {
      const r = await fetch(FIREBASE_DB_URL + "/kmj_remote/" + key + ".json");
      const data = await r.json();
      return data || null;
    }
    return memoryStore[key] || null;
  } catch (e) {
    return null;
  }
}

async function storeSet(key, value) {
  try {
    if (UPSTASH_URL && UPSTASH_TOKEN) {
      await fetch(UPSTASH_URL, {
        method: "POST",
        headers: {
          Authorization: "Bearer " + UPSTASH_TOKEN,
          "Content-Type": "application/json"
        },
        body: JSON.stringify(["SET", key, JSON.stringify(value)])
      });
      return true;
    }
    if (FIREBASE_DB_URL) {
      await fetch(FIREBASE_DB_URL + "/kmj_remote/" + key + ".json", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(value)
      });
      return true;
    }
    memoryStore[key] = value;
    return true;
  } catch (e) {
    return false;
  }
}

function storageName() {
  if (UPSTASH_URL && UPSTASH_TOKEN) return "Upstash Redis ✅";
  if (FIREBASE_DB_URL) return "Firebase Database ✅";
  return "Memory only ⚠️ (config resets - add Upstash or Firebase env)";
}

async function getConfig() {
  const saved = await storeGet("config");
  return Object.assign({}, DEFAULT_CONFIG, saved || {});
}

async function saveConfig(cfg) {
  cfg.rev = (parseInt(cfg.rev, 10) || 0) + 1;
  cfg.updated_at = new Date().toISOString();
  await storeSet("config", cfg);
  return cfg;
}

async function getMeta() {
  const saved = await storeGet("meta");
  return Object.assign({}, DEFAULT_META, saved || {});
}

async function saveMeta(meta) {
  await storeSet("meta", meta);
  return meta;
}

// ============================================================ TELEGRAM API

async function tg(method, payload) {
  try {
    const r = await fetch("https://api.telegram.org/bot" + BOT_TOKEN + "/" + method, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload || {})
    });
    return await r.json();
  } catch (e) {
    return { ok: false, description: String(e) };
  }
}

function esc(text) {
  return String(text == null ? "" : text)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// Animated "Processing" frames edited into the same message.
async function processingAnimation(chatId, messageId, label) {
  const frames = [
    "⏳ <b>Processing.</b>\n" + esc(label) + "\n▰▱▱▱▱▱▱▱",
    "⏳ <b>Processing..</b>\n" + esc(label) + "\n▰▰▰▱▱▱▱▱",
    "✨ <b>Processing...</b>\n" + esc(label) + "\n▰▰▰▰▰▰▱▱"
  ];
  for (const frame of frames) {
    await tg("editMessageText", {
      chat_id: chatId,
      message_id: messageId,
      text: frame,
      parse_mode: "HTML"
    });
    await sleep(320);
  }
}

async function sendMenu(chatId, text, keyboard) {
  return tg("sendMessage", {
    chat_id: chatId,
    text: text,
    parse_mode: "HTML",
    disable_web_page_preview: true,
    reply_markup: { inline_keyboard: keyboard }
  });
}

async function editMenu(chatId, messageId, text, keyboard) {
  const result = await tg("editMessageText", {
    chat_id: chatId,
    message_id: messageId,
    text: text,
    parse_mode: "HTML",
    disable_web_page_preview: true,
    reply_markup: { inline_keyboard: keyboard }
  });
  if (!result.ok) await sendMenu(chatId, text, keyboard);
  return result;
}

// ============================================================ KEYBOARDS

function onOff(value) {
  return value ? "✅ ON" : "❌ OFF";
}

function mainKeyboard(cfg) {
  return [
    [{ text: "📊 Dashboard / Status", callback_data: "menu:status" }],
    [
      { text: "🚀 Update Control", callback_data: "menu:update" },
      { text: "🔥 Force Update " + onOff(cfg.force_update), callback_data: "toggle:force_update" }
    ],
    [
      { text: "📢 Join Channel", callback_data: "menu:join" },
      { text: "🔒 Force Join " + onOff(cfg.force_join), callback_data: "toggle:force_join" }
    ],
    [
      { text: "🛠 Maintenance " + onOff(cfg.maintenance), callback_data: "toggle:maintenance" },
      { text: "📣 Announcement", callback_data: "menu:announce" }
    ],
    [
      { text: "🍞 Glowing Toast", callback_data: "menu:toast" },
      { text: "⬇️ Download Link", callback_data: "set:download_link" }
    ],
    [
      { text: "⚙️ System " + onOff(cfg.system_enabled), callback_data: "toggle:system_enabled" },
      { text: "🔄 Refresh", callback_data: "menu:main" }
    ],
    [{ text: "❓ Help / Setup Guide", callback_data: "menu:help" }]
  ];
}

function updateKeyboard(cfg) {
  return [
    [{ text: "🚀 Normal Update " + onOff(cfg.update_enabled), callback_data: "toggle:update_enabled" }],
    [{ text: "🔥 Force Update " + onOff(cfg.force_update), callback_data: "toggle:force_update" }],
    [{ text: "💥 Force Update ALL Devices " + onOff(cfg.force_update_all), callback_data: "toggle:force_update_all" }],
    [
      { text: "🏷 Version Code: " + cfg.latest_version_code, callback_data: "set:latest_version_code" },
      { text: "➕ Code +1", callback_data: "action:version_plus_one" }
    ],
    [{ text: "🏷 Version Name: " + cfg.latest_version_name, callback_data: "set:latest_version_name" }],
    [{ text: "✏️ Update Title", callback_data: "set:update_title" }],
    [{ text: "✏️ Update Message", callback_data: "set:update_message" }],
    [{ text: "⬇️ Download Link", callback_data: "set:download_link" }],
    [{ text: "👥 Total Downloads: " + cfg.total_downloads, callback_data: "set:total_downloads" }],
    [{ text: "⬅️ Back to Main Menu", callback_data: "menu:main" }]
  ];
}

function joinKeyboard(cfg) {
  return [
    [{ text: "📢 Soft Join Popup " + onOff(cfg.join_enabled), callback_data: "toggle:join_enabled" }],
    [{ text: "🔒 Force Join " + onOff(cfg.force_join), callback_data: "toggle:force_join" }],
    [{ text: "🔗 Channel Link", callback_data: "set:telegram_link" }],
    [{ text: "✏️ Join Title", callback_data: "set:join_title" }],
    [{ text: "✏️ Join Message", callback_data: "set:join_message" }],
    [{ text: "🔘 Join Button Text", callback_data: "set:join_button_text" }],
    [{ text: "⏰ Recheck Hours: " + cfg.join_recheck_hours, callback_data: "set:join_recheck_hours" }],
    [{ text: "⬅️ Back to Main Menu", callback_data: "menu:main" }]
  ];
}

function toastKeyboard(cfg) {
  return [
    [{ text: "🍞 Toast " + onOff(cfg.toast_enabled), callback_data: "toggle:toast_enabled" }],
    [
      {
        text: "🔁 Mode: " + (cfg.toast_mode === "once_per_id" ? "Once Per ID" : "Every Launch"),
        callback_data: "action:toast_mode"
      }
    ],
    [{ text: "✏️ Toast Title", callback_data: "set:toast_title" }],
    [{ text: "✨ Toast Running Text", callback_data: "set:toast_text" }],
    [{ text: "🖼 Change Toast Image (send photo)", callback_data: "set:toast_image_photo" }],
    [{ text: "🔗 Toast Image URL", callback_data: "set:toast_image_url" }],
    [{ text: "👆 Toast Tap Link", callback_data: "set:toast_link" }],
    [{ text: "⏱ Duration: " + cfg.toast_duration_ms + " ms", callback_data: "set:toast_duration_ms" }],
    [{ text: "🚀 Show Toast on App Now", callback_data: "action:toast_now" }],
    [{ text: "⬅️ Back to Main Menu", callback_data: "menu:main" }]
  ];
}

function announceKeyboard(cfg) {
  return [
    [{ text: "📣 Announcement " + onOff(cfg.announcement_enabled), callback_data: "toggle:announcement_enabled" }],
    [{ text: "✏️ Announcement Title", callback_data: "set:announcement_title" }],
    [{ text: "✏️ Announcement Message", callback_data: "set:announcement_message" }],
    [{ text: "🔘 Button Text", callback_data: "set:announcement_button_text" }],
    [{ text: "🔗 Button Link", callback_data: "set:announcement_button_link" }],
    [{ text: "🚀 Send Announcement Now", callback_data: "action:announce_now" }],
    [{ text: "⬅️ Back to Main Menu", callback_data: "menu:main" }]
  ];
}

function backKeyboard() {
  return [[{ text: "⬅️ Back to Main Menu", callback_data: "menu:main" }]];
}

// ============================================================ TEXT SCREENS

function mainText(cfg) {
  return (
    "😈 <b>KMJ TIPS - REMOTE CONTROL</b> 🔥\n" +
    "━━━━━━━━━━━━━━━━━━\n" +
    "Control your app live from this bot.\n" +
    "Every change reaches the app on next launch\n" +
    "or within the poll time while the app is open.\n\n" +
    "⚙️ System: <b>" + onOff(cfg.system_enabled) + "</b>\n" +
    "🚀 Update: <b>" + onOff(cfg.update_enabled) + "</b>  🔥 Force: <b>" + onOff(cfg.force_update) + "</b>\n" +
    "📢 Join: <b>" + onOff(cfg.join_enabled) + "</b>  🔒 Force Join: <b>" + onOff(cfg.force_join) + "</b>\n" +
    "🛠 Maintenance: <b>" + onOff(cfg.maintenance) + "</b>  🍞 Toast: <b>" + onOff(cfg.toast_enabled) + "</b>\n" +
    "🏷 Latest: <b>" + esc(cfg.latest_version_name) + " (" + cfg.latest_version_code + ")</b>\n" +
    "🧾 Config Revision: <b>#" + cfg.rev + "</b>\n\n" +
    "👇 Choose a button:"
  );
}

function statusText(cfg, meta) {
  const last = meta.last_ack;
  const lastText = last
    ? esc(last.device || "-") + " | Android " + esc(last.android || "-") +
      "\nApp v" + esc(last.version_name || "-") + " (" + (last.version_code || "-") + ")" +
      " | Applied: <b>" + esc(last.applied || "-") + "</b>" +
      "\n🕐 " + esc(last.time_ist || "-")
    : "No device has reported yet. Open the app once.";
  return (
    "📊 <b>DASHBOARD</b>\n━━━━━━━━━━━━━━━━━━\n" +
    "⚙️ System: <b>" + onOff(cfg.system_enabled) + "</b>\n" +
    "🚀 Normal Update: <b>" + onOff(cfg.update_enabled) + "</b>\n" +
    "🔥 Force Update: <b>" + onOff(cfg.force_update) + "</b> (ALL: " + onOff(cfg.force_update_all) + ")\n" +
    "📢 Soft Join: <b>" + onOff(cfg.join_enabled) + "</b>\n" +
    "🔒 Force Join: <b>" + onOff(cfg.force_join) + "</b>\n" +
    "🛠 Maintenance: <b>" + onOff(cfg.maintenance) + "</b>\n" +
    "📣 Announcement: <b>" + onOff(cfg.announcement_enabled) + "</b> (ID " + cfg.announcement_id + ")\n" +
    "🍞 Toast: <b>" + onOff(cfg.toast_enabled) + "</b> (ID " + cfg.toast_id + ", " + esc(cfg.toast_mode) + ")\n\n" +
    "🏷 Latest Version: <b>" + esc(cfg.latest_version_name) + " (" + cfg.latest_version_code + ")</b>\n" +
    "⬇️ Download: " + esc(cfg.download_link || "❌ not set") + "\n" +
    "🔗 Channel: " + esc(cfg.telegram_link || "❌ not set") + "\n" +
    "👥 Total Downloads: <b>" + cfg.total_downloads + "</b>\n" +
    "🖼 Toast Image: <b>" + (cfg.toast_image_file_id ? "Bot photo ✅" : cfg.toast_image_url ? "URL ✅" : "Default K logo") + "</b>\n" +
    "⏱ Poll: <b>" + cfg.poll_seconds + " sec</b>  🧾 Revision: <b>#" + cfg.rev + "</b>\n" +
    "💾 Storage: <b>" + storageName() + "</b>\n\n" +
    "📱 <b>Last device report</b> (revision #" + (meta.ack_rev || 0) +
    ", " + (meta.ack_count || 0) + " device report(s)):\n" + lastText
  );
}

function helpText() {
  return (
    "❓ <b>HELP / SETUP GUIDE</b>\n━━━━━━━━━━━━━━━━━━\n" +
    "1️⃣ Deploy this file on Vercel (api/bot.js).\n" +
    "2️⃣ Add env vars: BOT_TOKEN, OWNER_ID, SETUP_KEY,\n" +
    "    UPSTASH_REDIS_REST_URL, UPSTASH_REDIS_REST_TOKEN.\n" +
    "3️⃣ Open once in browser:\n" +
    "    <code>https://YOUR-APP.vercel.app/api/bot?setup=1&amp;key=YOUR_SETUP_KEY</code>\n" +
    "4️⃣ In your app assets/kmj_remote.txt write:\n" +
    "    <code>https://YOUR-APP.vercel.app/api/bot?config=1</code>\n" +
    "5️⃣ Merge kmj-remote1.dex and add the hook code.\n\n" +
    "🖼 <b>Toast image:</b> tap Change Toast Image, then\n" +
    "send any photo to this bot. It updates in the app.\n\n" +
    "✅ <b>Success message:</b> after you change anything,\n" +
    "the first phone that applies it sends a report and\n" +
    "this bot messages you: Remote Applied Successfully.\n\n" +
    "Commands: /start  /menu  /status  /help  /cancel"
  );
}

function successText(title, cfg, extra) {
  return (
    "✅ <b>Successfully Updated!</b>\n━━━━━━━━━━━━━━━━━━\n" +
    esc(title) + "\n" +
    (extra ? esc(extra) + "\n" : "") +
    "🧾 New Revision: <b>#" + cfg.rev + "</b>\n" +
    "📱 The app will apply this on next launch or\n" +
    "within " + cfg.poll_seconds + " seconds if it is open.\n" +
    "🔔 You will get a success message here when\n" +
    "the first device applies it."
  );
}

// ============================================================ BOT HANDLERS

async function handleCallback(query) {
  const chatId = query.message.chat.id;
  const messageId = query.message.message_id;
  const data = String(query.data || "");
  await tg("answerCallbackQuery", { callback_query_id: query.id });

  let cfg = await getConfig();
  const meta = await getMeta();

  if (data === "menu:main") {
    return editMenu(chatId, messageId, mainText(cfg), mainKeyboard(cfg));
  }
  if (data === "menu:status") {
    return editMenu(chatId, messageId, statusText(cfg, meta), [
      [{ text: "🔄 Refresh Status", callback_data: "menu:status" }],
      [{ text: "⬅️ Back to Main Menu", callback_data: "menu:main" }]
    ]);
  }
  if (data === "menu:update") {
    return editMenu(chatId, messageId,
      "🚀 <b>UPDATE CONTROL</b>\n━━━━━━━━━━━━━━━━━━\n" +
      "Normal Update = Update + Later buttons.\n" +
      "Force Update = blocking, only Download.\n" +
      "Force ALL = blocks every version, even latest.\n\n" +
      "🏷 Latest: <b>" + esc(cfg.latest_version_name) + " (" + cfg.latest_version_code + ")</b>\n" +
      "⬇️ Download: " + esc(cfg.download_link || "❌ not set"),
      updateKeyboard(cfg));
  }
  if (data === "menu:join") {
    return editMenu(chatId, messageId,
      "📢 <b>JOIN CHANNEL CONTROL</b>\n━━━━━━━━━━━━━━━━━━\n" +
      "Soft Join = popup once a day, Later allowed.\n" +
      "Force Join = blocking until I HAVE JOINED.\n" +
      "Note: the app cannot verify real Telegram\n" +
      "membership, so I HAVE JOINED unlocks it for\n" +
      "the recheck hours you set (0 = unlock forever).\n\n" +
      "🔗 Channel: " + esc(cfg.telegram_link || "❌ not set"),
      joinKeyboard(cfg));
  }
  if (data === "menu:toast") {
    return editMenu(chatId, messageId,
      "🍞 <b>GLOWING SPARKLE TOAST</b> ✨\n━━━━━━━━━━━━━━━━━━\n" +
      "Animated running text, glowing border pulse,\n" +
      "sparkle particles and your remote image.\n\n" +
      "🏷 Title: <b>" + esc(cfg.toast_title) + "</b>\n" +
      "✨ Text: " + esc(cfg.toast_text) + "\n" +
      "🖼 Image: <b>" + (cfg.toast_image_file_id ? "Bot photo ✅" : cfg.toast_image_url ? "URL ✅" : "Default K logo") + "</b>",
      toastKeyboard(cfg));
  }
  if (data === "menu:announce") {
    return editMenu(chatId, messageId,
      "📣 <b>ANNOUNCEMENT</b>\n━━━━━━━━━━━━━━━━━━\n" +
      "Shown once per announcement ID on every phone.\n" +
      "Set title + message, then Send Announcement Now.\n\n" +
      "Current ID: <b>" + cfg.announcement_id + "</b>  " + onOff(cfg.announcement_enabled),
      announceKeyboard(cfg));
  }
  if (data === "menu:help") {
    return editMenu(chatId, messageId, helpText(), backKeyboard());
  }

  // ---- Toggle buttons (with processing animation) ----
  if (data.startsWith("toggle:")) {
    const field = data.slice("toggle:".length);
    const labels = {
      system_enabled: "⚙️ System",
      update_enabled: "🚀 Normal Update",
      force_update: "🔥 Force Update",
      force_update_all: "💥 Force Update ALL",
      join_enabled: "📢 Soft Join",
      force_join: "🔒 Force Join",
      maintenance: "🛠 Maintenance",
      announcement_enabled: "📣 Announcement",
      toast_enabled: "🍞 Toast"
    };
    if (!(field in labels)) return;
    const label = labels[field];
    await processingAnimation(chatId, messageId, label + " update ho raha hai...");
    cfg[field] = !cfg[field];
    if (field === "force_join" && cfg.force_join) cfg.join_enabled = true;
    if (field === "maintenance" && cfg.maintenance) {
      // Maintenance is the highest priority mode in the app.
    }
    cfg = await saveConfig(cfg);
    return editMenu(chatId, messageId,
      successText(label + " is now " + onOff(cfg[field]), cfg),
      mainKeyboard(cfg));
  }

  // ---- Edit-by-text buttons ----
  if (data.startsWith("set:")) {
    const field = data.slice("set:".length);
    if (field === "toast_image_photo") {
      meta.pending_action = "toast_image_photo";
      meta.pending_since = Date.now();
      await saveMeta(meta);
      return editMenu(chatId, messageId,
        "🖼 <b>Change Toast Image</b>\n━━━━━━━━━━━━━━━━━━\n" +
        "Now send any <b>photo</b> to this bot.\n" +
        "Square logo photo looks best in the toast.\n\n" +
        "Send /cancel to cancel.",
        backKeyboard());
    }
    const info = EDITABLE_FIELDS[field];
    if (!info) return;
    meta.pending_action = "set:" + field;
    meta.pending_since = Date.now();
    await saveMeta(meta);
    return editMenu(chatId, messageId,
      "✏️ <b>" + esc(info.label) + "</b>\n━━━━━━━━━━━━━━━━━━\n" +
      "Current value:\n<code>" + esc(cfg[field]) + "</code>\n\n" +
      "Send the new value as a message.\n" +
      "Example: <code>" + esc(info.example) + "</code>\n\n" +
      "Send /cancel to cancel.",
      backKeyboard());
  }

  // ---- Special actions ----
  if (data === "action:version_plus_one") {
    await processingAnimation(chatId, messageId, "Version code badh raha hai...");
    cfg.latest_version_code = (parseInt(cfg.latest_version_code, 10) || 0) + 1;
    cfg = await saveConfig(cfg);
    return editMenu(chatId, messageId,
      successText("🏷 Latest Version Code is now " + cfg.latest_version_code, cfg),
      updateKeyboard(cfg));
  }
  if (data === "action:toast_mode") {
    await processingAnimation(chatId, messageId, "Toast mode change ho raha hai...");
    cfg.toast_mode = cfg.toast_mode === "once_per_id" ? "every_launch" : "once_per_id";
    cfg = await saveConfig(cfg);
    return editMenu(chatId, messageId,
      successText("🍞 Toast mode: " + cfg.toast_mode, cfg),
      toastKeyboard(cfg));
  }
  if (data === "action:toast_now") {
    await processingAnimation(chatId, messageId, "Toast app par bheja ja raha hai...");
    cfg.toast_enabled = true;
    cfg.toast_id = (parseInt(cfg.toast_id, 10) || 0) + 1;
    cfg = await saveConfig(cfg);
    return editMenu(chatId, messageId,
      successText("🍞 Glowing toast sent to the app (Toast ID " + cfg.toast_id + ")", cfg),
      toastKeyboard(cfg));
  }
  if (data === "action:announce_now") {
    if (!cfg.announcement_message) {
      return editMenu(chatId, messageId,
        "⚠️ <b>Announcement message is empty.</b>\n" +
        "Set the announcement message first, then send.",
        announceKeyboard(cfg));
    }
    await processingAnimation(chatId, messageId, "Announcement bheja ja raha hai...");
    cfg.announcement_enabled = true;
    cfg.announcement_id = (parseInt(cfg.announcement_id, 10) || 0) + 1;
    cfg = await saveConfig(cfg);
    return editMenu(chatId, messageId,
      successText("📣 Announcement sent (ID " + cfg.announcement_id + ")", cfg),
      announceKeyboard(cfg));
  }
}

async function handleMessage(message) {
  const chatId = message.chat.id;
  const text = String(message.text || "").trim();
  const cfg = await getConfig();
  const meta = await getMeta();

  if (text === "/start" || text === "/menu") {
    meta.pending_action = "";
    await saveMeta(meta);
    return sendMenu(chatId, mainText(cfg), mainKeyboard(cfg));
  }
  if (text === "/status") {
    return sendMenu(chatId, statusText(cfg, meta), backKeyboard());
  }
  if (text === "/help") {
    return sendMenu(chatId, helpText(), backKeyboard());
  }
  if (text === "/cancel") {
    meta.pending_action = "";
    await saveMeta(meta);
    return sendMenu(chatId, "❌ Cancelled.\n\n" + mainText(cfg), mainKeyboard(cfg));
  }

  // ---- Photo = new toast image ----
  const photos = message.photo;
  if (Array.isArray(photos) && photos.length > 0) {
    if (meta.pending_action !== "toast_image_photo") {
      return sendMenu(chatId,
        "🖼 Photo received.\nTap <b>Glowing Toast > Change Toast Image</b> first, then send the photo.",
        mainKeyboard(cfg));
    }
    const sent = await sendMenu(chatId, "⏳ <b>Processing.</b>\nToast image update ho rahi hai...", []);
    const sentId = sent && sent.result ? sent.result.message_id : null;
    if (sentId) await processingAnimation(chatId, sentId, "Toast image update ho rahi hai...");
    const largest = photos[photos.length - 1];
    cfg.toast_image_file_id = largest.file_id;
    cfg.toast_image_url = "";
    cfg.toast_enabled = true;
    cfg.toast_id = (parseInt(cfg.toast_id, 10) || 0) + 1;
    const saved = await saveConfig(cfg);
    meta.pending_action = "";
    await saveMeta(meta);
    const doneText = successText("🖼 Toast image changed successfully", saved,
      "Open the app to see the new glowing toast.");
    if (sentId) return editMenu(chatId, sentId, doneText, toastKeyboard(saved));
    return sendMenu(chatId, doneText, toastKeyboard(saved));
  }

  // ---- Text value for a pending edit ----
  if (meta.pending_action && meta.pending_action.startsWith("set:") && text) {
    const field = meta.pending_action.slice("set:".length);
    const info = EDITABLE_FIELDS[field];
    if (!info) return sendMenu(chatId, mainText(cfg), mainKeyboard(cfg));

    let value = text;
    if (info.type === "int") {
      value = parseInt(text.replace(/[^0-9-]/g, ""), 10);
      if (isNaN(value) || value < 0) {
        return sendMenu(chatId,
          "⚠️ Please send a valid number for <b>" + esc(info.label) + "</b>.\nExample: <code>" + esc(info.example) + "</code>",
          backKeyboard());
      }
      if (field === "poll_seconds" && value < 30) value = 30;
      if (field === "toast_duration_ms" && value < 2000) value = 2000;
    }
    if (info.type === "url" && value && !/^https?:\/\//i.test(value)) {
      return sendMenu(chatId,
        "⚠️ Please send a full link starting with https://\nExample: <code>" + esc(info.example) + "</code>",
        backKeyboard());
    }

    const sent = await sendMenu(chatId, "⏳ <b>Processing.</b>\n" + esc(info.label) + " update ho raha hai...", []);
    const sentId = sent && sent.result ? sent.result.message_id : null;
    if (sentId) await processingAnimation(chatId, sentId, info.label + " update ho raha hai...");

    cfg[field] = value;
    if (field === "toast_image_url" && value) cfg.toast_image_file_id = "";
    if (field === "toast_text" || field === "toast_title" || field === "toast_image_url") {
      cfg.toast_id = (parseInt(cfg.toast_id, 10) || 0) + 1;
    }
    const saved = await saveConfig(cfg);
    meta.pending_action = "";
    await saveMeta(meta);

    const doneText = successText(info.label + " updated", saved, "New value: " + value);
    if (sentId) return editMenu(chatId, sentId, doneText, mainKeyboard(saved));
    return sendMenu(chatId, doneText, mainKeyboard(saved));
  }

  return sendMenu(chatId, mainText(cfg), mainKeyboard(cfg));
}

// ============================================================ HTTP ROUTES

function publicConfig(cfg, host) {
  const copy = Object.assign({}, cfg);
  const hasBotPhoto = !!copy.toast_image_file_id;
  delete copy.toast_image_file_id;
  if (hasBotPhoto) {
    copy.toast_image_url = "https://" + host + "/api/bot?image=1&v=" + copy.rev;
  }
  return copy;
}

async function handleAck(req, res) {
  let body = req.body;
  if (typeof body === "string") {
    try { body = JSON.parse(body); } catch (e) { body = {}; }
  }
  body = body || {};
  const cfg = await getConfig();
  const meta = await getMeta();
  const rev = parseInt(body.rev, 10) || 0;

  const timeIst = new Date().toLocaleString("en-IN", { timeZone: "Asia/Kolkata" });
  meta.last_ack = {
    rev: rev,
    device: String(body.device || "-").slice(0, 80),
    android: String(body.android || "-").slice(0, 20),
    version_name: String(body.version_name || "-").slice(0, 30),
    version_code: body.version_code || "-",
    package: String(body.package || "-").slice(0, 80),
    applied: String(body.applied || "normal").slice(0, 40),
    time_ist: timeIst
  };
  if (meta.ack_rev !== rev) {
    meta.ack_rev = rev;
    meta.ack_count = 1;
  } else {
    meta.ack_count = (meta.ack_count || 0) + 1;
  }

  const isNewRevision = rev > (meta.notified_rev || 0);
  if (isNewRevision) meta.notified_rev = rev;
  await saveMeta(meta);

  // First device to apply a new revision -> success message to the owner.
  if (isNewRevision && BOT_TOKEN && OWNER_ID) {
    const modeLabels = {
      maintenance: "🛠 Maintenance Mode",
      force_update: "🔥 Force Update",
      force_join: "🔒 Force Join Channel",
      update: "🚀 Normal Update",
      join: "📢 Join Channel Popup",
      announcement: "📣 Announcement",
      toast: "🍞 Glowing Toast",
      system_off: "⚙️ System OFF",
      normal: "✅ Normal Mode"
    };
    await tg("sendMessage", {
      chat_id: OWNER_ID,
      parse_mode: "HTML",
      text:
        "✅ <b>Remote Applied Successfully!</b> 🎉\n" +
        "━━━━━━━━━━━━━━━━━━\n" +
        "Your latest remote setting is now live\n" +
        "on a real device.\n\n" +
        "🎛 Active Mode: <b>" + (modeLabels[meta.last_ack.applied] || esc(meta.last_ack.applied)) + "</b>\n" +
        "🧾 Config Revision: <b>#" + rev + "</b>\n" +
        "📱 Device: <b>" + esc(meta.last_ack.device) + "</b>\n" +
        "🤖 Android: <b>" + esc(meta.last_ack.android) + "</b>\n" +
        "🏷 App Version: <b>" + esc(meta.last_ack.version_name) +
        " (" + esc(meta.last_ack.version_code) + ")</b>\n" +
        "📦 Package: <code>" + esc(meta.last_ack.package) + "</code>\n" +
        "🕐 Time (IST): " + esc(timeIst) + "\n\n" +
        "😈 KMJ TIPS Remote Control is working!"
    });
  }

  return res.status(200).json({ ok: true, rev: cfg.rev, notified: isNewRevision });
}

async function handleImage(req, res) {
  const cfg = await getConfig();
  if (!cfg.toast_image_file_id || !BOT_TOKEN) {
    return res.status(404).send("No toast image set");
  }
  const fileInfo = await tg("getFile", { file_id: cfg.toast_image_file_id });
  if (!fileInfo.ok || !fileInfo.result || !fileInfo.result.file_path) {
    return res.status(404).send("Toast image not found");
  }
  const fileUrl = "https://api.telegram.org/file/bot" + BOT_TOKEN + "/" + fileInfo.result.file_path;
  const upstream = await fetch(fileUrl);
  if (!upstream.ok) return res.status(502).send("Could not load toast image");
  const buffer = Buffer.from(await upstream.arrayBuffer());
  res.setHeader("Content-Type", upstream.headers.get("content-type") || "image/jpeg");
  res.setHeader("Cache-Control", "public, max-age=300");
  return res.status(200).send(buffer);
}

async function handleSetup(req, res, host) {
  if (!SETUP_KEY || req.query.key !== SETUP_KEY) {
    return res.status(403).send("Wrong setup key. Add SETUP_KEY env var and use ?setup=1&key=YOUR_SETUP_KEY");
  }
  if (!BOT_TOKEN) return res.status(500).send("BOT_TOKEN env var is missing");
  const webhookUrl = "https://" + host + "/api/bot";
  const webhook = await tg("setWebhook", {
    url: webhookUrl,
    allowed_updates: ["message", "callback_query"],
    drop_pending_updates: true
  });
  await tg("setMyCommands", {
    commands: [
      { command: "start", description: "Open Remote Control menu" },
      { command: "menu", description: "Open Remote Control menu" },
      { command: "status", description: "Show dashboard status" },
      { command: "help", description: "Setup guide" },
      { command: "cancel", description: "Cancel current input" }
    ]
  });
  const me = await tg("getMe", {});
  return res.status(200).send(
    "KMJ TIPS Remote Bot setup complete!\n\n" +
    "Bot: @" + (me.result ? me.result.username : "?") + "\n" +
    "Webhook: " + webhookUrl + "\n" +
    "Webhook OK: " + webhook.ok + "\n" +
    "Storage: " + storageName() + "\n\n" +
    "Now open Telegram and send /start to your bot.\n" +
    "App assets/kmj_remote.txt value:\n" +
    "https://" + host + "/api/bot?config=1"
  );
}

module.exports = async (req, res) => {
  try {
    const host = req.headers["x-forwarded-host"] || req.headers.host || "your-app.vercel.app";
    const query = req.query || {};

    if (query.config !== undefined) {
      const cfg = await getConfig();
      res.setHeader("Access-Control-Allow-Origin", "*");
      res.setHeader("Cache-Control", "no-store");
      return res.status(200).json(publicConfig(cfg, host));
    }
    if (query.ack !== undefined) {
      return handleAck(req, res);
    }
    if (query.image !== undefined) {
      return handleImage(req, res);
    }
    if (query.setup !== undefined) {
      return handleSetup(req, res, host);
    }

    if (req.method === "GET") {
      const cfg = await getConfig();
      res.setHeader("Content-Type", "text/html; charset=utf-8");
      return res.status(200).send(
        "<!doctype html><html><head><meta name='viewport' content='width=device-width,initial-scale=1'>" +
        "<title>KMJ TIPS Remote Control</title></head>" +
        "<body style='margin:0;font-family:sans-serif;background:#12082b;color:#fff;" +
        "display:flex;min-height:100vh;align-items:center;justify-content:center;text-align:center'>" +
        "<div><h1>✨ KMJ TIPS ✨</h1><h2>Remote Control Panel Online ✅</h2>" +
        "<p>Config Revision #" + cfg.rev + " | System " + (cfg.system_enabled ? "ON" : "OFF") + "</p>" +
        "<p>Control everything from your Telegram bot.<br>Send /start to the bot.</p></div></body></html>"
      );
    }

    // Telegram webhook update
    let update = req.body;
    if (typeof update === "string") {
      try { update = JSON.parse(update); } catch (e) { update = {}; }
    }
    update = update || {};

    const fromId =
      (update.message && update.message.from && update.message.from.id) ||
      (update.callback_query && update.callback_query.from && update.callback_query.from.id) ||
      "";
    if (!OWNER_ID || String(fromId) !== OWNER_ID) {
      const chatId =
        (update.message && update.message.chat && update.message.chat.id) ||
        (update.callback_query && update.callback_query.message &&
          update.callback_query.message.chat.id);
      if (chatId) {
        await tg("sendMessage", {
          chat_id: chatId,
          text: "⛔ This is a private KMJ TIPS remote control bot."
        });
      }
      return res.status(200).json({ ok: true });
    }

    if (update.callback_query) await handleCallback(update.callback_query);
    else if (update.message) await handleMessage(update.message);

    return res.status(200).json({ ok: true });
  } catch (error) {
    return res.status(200).json({ ok: false, error: String(error) });
  }
};
