/**
 * منظومة سوا يونايتد — عملية Electron الرئيسية
 * ------------------------------------------------
 * تشغّل خادم Next.js المستقل (standalone) محليًا ثم تفتحه في نافذة تطبيق أصلية.
 *  - قفل نسخة وحيدة (single instance)
 *  - حفظ أبعاد النافذة بين الجلسات
 *  - مجلد بيانات دائم للمستندات والنسخ الاحتياطية (SAWA_DATA_DIR)
 *  - قائمة عربية + اختصارات تنقّل + روابط خارجية تُفتح في المتصفح
 *  - عزل كامل: contextIsolation + sandbox وبدون nodeIntegration
 */
const { app, BrowserWindow, Menu, shell, dialog, ipcMain, Tray, nativeImage } = require("electron");
const path = require("node:path");
const fs = require("node:fs");
const { startServer, stopServer, serverInfo } = require("./server.cjs");

const DEV = process.argv.includes("--dev");
const SINGLE_LOCK_KEY = "sawa-united-erp";

/* --------------------------------- المسارات --------------------------------- */

const dataDir = () => path.join(app.getPath("userData"), "data");
const stateFile = () => path.join(app.getPath("userData"), "window-state.json");

/** مجلد تطبيق Next المستقل: في التطوير من الجذر، وفي الإنتاج من موارد الحزمة */
function resolveAppDir() {
  const candidates = DEV
    ? [path.join(__dirname, "..", "..", ".next", "standalone"), path.join(app.getAppPath(), "..", ".next", "standalone")]
    : [path.join(process.resourcesPath, "app"), path.join(__dirname, "..", "..", ".next", "standalone")];
  for (const c of candidates) if (fs.existsSync(path.join(c, "server.js"))) return c;
  return null;
}

function readWindowState() {
  try {
    const raw = fs.readFileSync(stateFile(), "utf8");
    const s = JSON.parse(raw);
    if (s && typeof s.width === "number" && typeof s.height === "number") return s;
  } catch {
    /* أول تشغيل */
  }
  return { width: 1440, height: 900, x: undefined, y: undefined, maximized: false };
}

function saveWindowState(win) {
  try {
    const maximized = win.isMaximized();
    const bounds = maximized ? win.getNormalBounds?.() ?? win.getBounds() : win.getBounds();
    fs.mkdirSync(path.dirname(stateFile()), { recursive: true });
    fs.writeFileSync(stateFile(), JSON.stringify({ ...bounds, maximized }, null, 2));
  } catch {
    /* غير حرج */
  }
}

/* ---------------------------------- النافذة ---------------------------------- */

let win = null;
let tray = null;

function iconPath() {
  const opts = DEV
    ? [path.join(__dirname, "..", "buildResources", "icon.png"), path.join(__dirname, "..", "..", "public", "icon.png")]
    : [path.join(process.resourcesPath, "app", "public", "icon.png"), path.join(__dirname, "..", "buildResources", "icon.png")];
  for (const p of opts) if (fs.existsSync(p)) return p;
  return null;
}

function createWindow(url) {
  const st = readWindowState();
  const icon = iconPath();

  win = new BrowserWindow({
    width: st.width,
    height: st.height,
    x: st.x,
    y: st.y,
    minWidth: 1024,
    minHeight: 680,
    show: false,
    backgroundColor: "#f5f3ed",
    title: "منظومة سوا يونايتد — إدارة النشاط والتعاقدات",
    autoHideMenuBar: process.platform === "win32",
    icon: icon ? nativeImage.createFromPath(icon) : undefined,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
      backgroundThrottling: false,
    },
  });

  if (st.maximized) win.maximize();

  win.once("ready-to-show", () => win.show());
  win.on("close", () => saveWindowState(win));
  win.on("closed", () => {
    win = null;
  });

  // أي رابط خارجي (واتساب/بريد/مواقع المجموعة) يُفتح في المتصفح لا داخل التطبيق
  win.webContents.setWindowOpenHandler(({ url: target }) => {
    if (/^https?:\/\//i.test(target) && !target.startsWith(url.origin)) {
      shell.openExternal(target);
      return { action: "deny" };
    }
    return { action: "allow" };
  });

  win.webContents.on("will-navigate", (event, target) => {
    if (!target.startsWith(url.origin)) {
      event.preventDefault();
      shell.openExternal(target);
    }
  });

  win.webContents.on("did-fail-load", (_e, code, desc, validatedURL) => {
    if (code === -3) return; // إلغاء تنقّل اعتيادي
    const offline = path.join(process.resourcesPath ?? __dirname, "app", "public", "offline.html");
    if (fs.existsSync(offline)) win?.loadFile(offline);
    else dialog.showErrorBox("تعذّر تحميل الصفحة", `${validatedURL}\n${code} — ${desc}`);
  });

  win.loadURL(url);
  if (DEV) win.webContents.openDevTools({ mode: "detach" });
  return win;
}

/* ---------------------------------- القائمة ---------------------------------- */

function buildMenu(baseUrl) {
  const nav = (label, route, accelerator) => ({
    label,
    accelerator,
    click: () => win?.loadURL(`${baseUrl}${route}`),
  });

  const template = [
    ...(process.platform === "darwin"
      ? [
          {
            label: "منظومة سوا يونايتد",
            submenu: [
              { role: "about", label: "عن المنظومة" },
              { type: "separator" },
              { role: "hide", label: "إخفاء" },
              { role: "hideOthers", label: "إخفاء البقية" },
              { role: "unhide", label: "إظهار الكل" },
              { type: "separator" },
              { role: "quit", label: "خروج" },
            ],
          },
        ]
      : []),
    {
      label: "ملف",
      submenu: [
        {
          label: "نسخة احتياطية الآن",
          accelerator: "CmdOrCtrl+Shift+B",
          click: async () => {
            const res = await shell.openExternal(`${baseUrl}/system`);
            if (res === undefined) win?.loadURL(`${baseUrl}/system`);
          },
        },
        {
          label: "فتح مجلد البيانات (المستندات والنسخ)",
          click: () => {
            fs.mkdirSync(dataDir(), { recursive: true });
            shell.openPath(dataDir());
          },
        },
        { type: "separator" },
        { label: "طباعة", role: "print" },
        { type: "separator" },
        process.platform === "darwin" ? { role: "close", label: "إغلاق النافذة" } : { role: "quit", label: "خروج" },
      ],
    },
    {
      label: "التنقل",
      submenu: [
        nav("لوحة التحكم", "/dashboard", "CmdOrCtrl+1"),
        nav("العملاء والشركاء", "/clients", "CmdOrCtrl+2"),
        nav("التعاقدات", "/contracts", "CmdOrCtrl+3"),
        nav("الدفعات والتحصيل", "/payments", "CmdOrCtrl+4"),
        nav("الفواتير والضرائب", "/invoices", "CmdOrCtrl+5"),
        nav("الإشعارات والمراسلات", "/notifications", "CmdOrCtrl+6"),
        nav("الطلبات والفرص", "/leads", "CmdOrCtrl+7"),
        nav("المنتجات والأصول", "/catalog", "CmdOrCtrl+8"),
        nav("التقارير والتحليلات", "/reports", "CmdOrCtrl+9"),
        nav("حالة النظام", "/system", "CmdOrCtrl+0"),
        { type: "separator" },
        { role: "back", label: "السابق" },
        { role: "forward", label: "التالي" },
        { role: "reload", label: "إعادة تحميل" },
      ],
    },
    {
      label: "تحرير",
      submenu: [
        { role: "undo", label: "تراجع" },
        { role: "redo", label: "إعادة" },
        { type: "separator" },
        { role: "cut", label: "قص" },
        { role: "copy", label: "نسخ" },
        { role: "paste", label: "لصق" },
        { role: "selectAll", label: "تحديد الكل" },
      ],
    },
    {
      label: "عرض",
      submenu: [
        { role: "resetZoom", label: "الحجم الافتراضي" },
        { role: "zoomIn", label: "تكبير" },
        { role: "zoomOut", label: "تصغير" },
        { type: "separator" },
        { role: "togglefullscreen", label: "ملء الشاشة" },
        { role: "toggleDevTools", label: "أدوات المطوّر" },
      ],
    },
    {
      label: "مساعدة",
      submenu: [
        { label: "دليل سطح المكتب", click: () => shell.openExternal("https://sawaunited.net") },
        { label: "موقع المجموعة", click: () => shell.openExternal("https://sawa-united.net") },
        { label: "سوا فود", click: () => shell.openExternal("https://sawafood.net") },
        { label: "مشاري كار", click: () => shell.openExternal("https://masharycar.net") },
        {
          label: "معلومات الخادم المحلي",
          click: () => {
            const info = serverInfo();
            dialog.showMessageBox(win, {
              type: "info",
              title: "الخادم المحلي",
              message: info.running ? `يعمل على ${info.url}` : "غير مشغّل",
              detail: [
                `المنفذ: ${info.port ?? "—"}`,
                `مجلد التطبيق: ${info.appDir ?? "—"}`,
                `مجلد البيانات: ${dataDir()}`,
                `قاعدة البيانات: ${process.env.DATABASE_URL ? "مضبوطة" : "غير مضبوطة (DATABASE_URL)"}`,
                `الإصدار: ${app.getVersion()}`,
              ].join("\n"),
            });
          },
        },
        { type: "separator" },
        { role: "about", label: "عن المنظومة" },
      ],
    },
  ];

  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

/* ----------------------------------- الدرج ----------------------------------- */

function createTray() {
  const icon = iconPath();
  if (!icon) return;
  try {
    tray = new Tray(nativeImage.createFromPath(icon).resize({ width: 18, height: 18 }));
    tray.setToolTip("منظومة سوا يونايتد");
    tray.setContextMenu(
      Menu.buildFromTemplate([
        { label: "فتح المنظومة", click: () => (win ? win.show() : undefined) },
        { label: "حالة النظام", click: () => win?.webContents.send("navigate", "/system") },
        { type: "separator" },
        { label: "خروج", click: () => app.quit() },
      ]),
    );
    tray.on("click", () => win && (win.isVisible() ? win.focus() : win.show()));
  } catch {
    tray = null;
  }
}

/* ----------------------------------- IPC ----------------------------------- */

ipcMain.handle("desktop:info", () => ({
  version: app.getVersion(),
  platform: process.platform,
  arch: process.arch,
  electron: process.versions.electron,
  chrome: process.versions.chrome,
  node: process.versions.node,
  dataDir: dataDir(),
  server: serverInfo(),
  locale: app.getLocale(),
}));

ipcMain.handle("desktop:openDataDir", () => {
  fs.mkdirSync(dataDir(), { recursive: true });
  return shell.openPath(dataDir());
});

ipcMain.handle("desktop:openExternal", (_e, url) => {
  if (typeof url !== "string" || !/^https?:\/\//i.test(url)) return false;
  return shell.openExternal(url);
});

/* --------------------------------- الإقلاع --------------------------------- */

const gotLock = app.requestSingleInstanceLock({ key: SINGLE_LOCK_KEY });
if (!gotLock) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (win) {
      if (win.isMinimized()) win.restore();
      win.focus();
    }
  });

  app.whenReady().then(async () => {
    fs.mkdirSync(dataDir(), { recursive: true });

    // مجلد بيانات دائم حتى لا تضيع المستندات والنسخ عند تحديث التطبيق
    process.env.SAWA_DATA_DIR = dataDir();
    process.env.HOSTNAME = process.env.SAWA_DESKTOP_HOST || "127.0.0.1";

    const appDir = resolveAppDir();
    if (!appDir) {
      dialog.showErrorBox(
        "تعذّر العثور على تطبيق الويب",
        [
          "لم يُعثر على .next/standalone/server.js",
          "",
          "شغّل من جذر المشروع:",
          "   npm run build",
          "ثم من مجلد desktop:",
          "   npm start",
          "",
          "وللتعبئة: npm run dist",
        ].join("\n"),
      );
      app.quit();
      return;
    }

    let info;
    try {
      info = await startServer({ appDir, dev: DEV });
    } catch (e) {
      dialog.showErrorBox("تعذّر تشغيل الخادم المحلي", e instanceof Error ? e.message : String(e));
      app.quit();
      return;
    }

    createWindow(new URL(info.url));
    buildMenu(info.url);
    createTray();

    app.on("activate", () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow(new URL(info.url));
      else win?.show();
    });
  });

  app.on("window-all-closed", () => {
    if (process.platform !== "darwin") app.quit();
  });

  app.on("before-quit", async (event) => {
    if (win) saveWindowState(win);
    event.preventDefault();
    try {
      await stopServer();
    } finally {
      app.exit(0);
    }
  });
}
