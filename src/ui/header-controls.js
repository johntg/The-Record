import { showModalConfirm } from "./modal-manager.js";
import { t, getCurrentLang, LANGUAGES } from "../i18n/index.js";

let _headerObserver = null;

const APP_NAME_TRANSLATIONS = {
  sm: "O le Fa'amaumauga",
  to: "Ko e Lēkooti",
  mi: "Te Rekoata",
  tl: "Ang Talaan",
};

function updateFabDebugBadge(documentRef = document) {
  const badge = documentRef.getElementById("fab-debug-badge");
  if (badge) {
    badge.remove();
  }
}

function ensureResetCacheQuickAction(onResetCache, documentRef = document) {
  let button = documentRef.getElementById("reset-cache-quick-btn");
  if (!button) {
    button = documentRef.createElement("button");
    button.id = "reset-cache-quick-btn";
    button.type = "button";
    button.textContent = t("btn_reset_cache");
    button.onclick = () => onResetCache();
    Object.assign(button.style, {
      position: "fixed",
      right: "12px",
      bottom: "92px",
      zIndex: "2100",
      padding: "9px 12px",
      borderRadius: "8px",
      border: "1px solid #8b1e1e",
      background: "#c62828",
      color: "#fff",
      fontSize: "12px",
      fontWeight: "700",
      cursor: "pointer",
      boxShadow: "0 3px 10px rgba(0,0,0,0.25)",
    });
    documentRef.body.appendChild(button);
  }

  return button;
}

export function syncFabVisibility({
  hasAdminPasswordAccess,
  isLoggedInSession,
  onResetCache,
  hideFab = false,
  documentRef = document,
}) {
  const fab = documentRef.getElementById("add-calling-fab");
  const quickResetButton = ensureResetCacheQuickAction(
    onResetCache,
    documentRef,
  );
  const hasAuthenticatedShell = Boolean(
    documentRef.querySelector(".main-header"),
  );
  const isLoggedIn = isLoggedInSession();
  const shouldShowReset = hasAuthenticatedShell || isLoggedIn;

  quickResetButton.style.display = shouldShowReset ? "none" : "none";

  if (!fab) {
    updateFabDebugBadge(documentRef);
    return;
  }

  const shouldShow =
    !hideFab && hasAuthenticatedShell && hasAdminPasswordAccess();
  fab.style.display = shouldShow ? "flex" : "none";
  fab.style.visibility = shouldShow ? "visible" : "hidden";

  updateFabDebugBadge(documentRef);
}

export async function renderHeader({
  appState,
  isSuperAdminUser,
  ensureCreateCallingUi,
  documentRef = document,
}) {
  const app = documentRef.getElementById("app");
  const existingHeader = app.querySelector(".main-header");
  if (existingHeader) {
    existingHeader.remove();
  }

  const hasNotificationSubscription = appState.hasPushSubscription ?? false;
  const hasUnreadMessages = appState.hasUnreadMessages ?? false;

  const isShcMember =
    String(appState.currentRole || "")
      .toLowerCase()
      .trim() === "shc";

  const showScopeToggle =
    isShcMember ||
    appState.callings?.some((row) => {
      const currentUser = String(appState.currentMember?.name || "")
        .toLowerCase()
        .trim();

      if (!currentUser) return false;

      return ["sus_assigned", "interview_by", "set_apart_by"].some((field) => {
        return (
          String(row?.[field] || "")
            .toLowerCase()
            .trim() === currentUser
        );
      });
    });

  const showAdminButton = isSuperAdminUser
    ? isSuperAdminUser() === true
    : false;
  const scopeLabel = appState.showAllCallingsForStake
    ? t("nav_my_assignments")
    : t("nav_all_callings");
  const showCallingsButton = appState.currentPage !== "callings";
  const isTraining = appState.dbMode === "training";
  const header = documentRef.createElement("header");
  header.className = "main-header";
  const currentMode = appState.themeMode || "system";

  let activeClr;

  if (currentMode === "dark") {
    activeClr = "#5585aa";
  } else {
    activeClr = "#e55000";
  }

  const prodClr = "var(--sliderBgClr)";
  const trainingClr = "var(--sliderBgClr)";

  header.innerHTML = `

  <div class="header-left-controls">
    <div class="hamburger-menu">
      <button class="hamburger-btn" id="hamburger-btn" onclick="window.toggleLangMenu()" title="Language / Gagana / Lea / Reo" aria-label="Language selector">
        <svg width="18" height="14" viewBox="0 0 18 14" fill="currentColor">
          <rect width="18" height="2" rx="1"/>
          <rect y="6" width="18" height="2" rx="1"/>
          <rect y="12" width="18" height="2" rx="1"/>
        </svg>
      </button>
      <div id="settings-dropdown" class="settings-dropdown hidden">
        ${
          (import.meta.env.VITE_SUBTITLE || "").includes("STAGING")
            ? `
        <div class="dev-role-bar">
          <span class="dev-role-label">DEV ROLE</span>
          <div class="dev-role-pills">
            <button class="dev-role-pill" onclick="window.devSetRole('stake');window.closeLangMenu()">Stake</button>
            <button class="dev-role-pill" onclick="window.devSetRole('shc');window.closeLangMenu()">SHC</button>
            <button class="dev-role-pill" onclick="window.devSetRole('admin');window.closeLangMenu()">Admin</button>
            <button class="dev-role-pill" onclick="window.devSetRole('super');window.closeLangMenu()">Super</button>
          </div>
        </div>
        <div class="settings-dropdown-separator"></div>
        `
            : ""
        }
        <div class="settings-dropdown-group-label">${t("nav_language_heading")}</div>
        <div class="settings-dropdown-group">
          ${LANGUAGES.map(({ code, label }) => `<button class="settings-langBtn settings-dropdown-item${getCurrentLang() === code ? " settings-dropdown-item--active" : ""}" onclick="window.setLanguage('${code}');window.closeLangMenu()">${label}</button>`).join("")}
        </div>
        <div class="settings-dropdown-separator"></div>
        <button id="dbswitchBtn" class="settings-dropdown-item settings-dropdown-item--mode${isTraining ? " settings-dropdown-item--training" : ""}" onclick="window.toggleDatabaseMode();window.closeLangMenu()">${isTraining ? t("mode_live") : t("mode_training")}</button>
        <div class="settings-dropdown-separator"></div>
        <button id="logoutBtn" class="settings-dropdown-item settings-dropdown-item--logout" onclick="window.closeLangMenu();window.confirmLogout()">${t("nav_logout")}</button>
      </div>
    </div>
  </div>

  <div class='main-header-title'>
    <h1><span>The</span>Record</h1>
    ${APP_NAME_TRANSLATIONS[getCurrentLang()] ? `<p class="main-header-title-translation">${APP_NAME_TRANSLATIONS[getCurrentLang()]}</p>` : ""}
    <h3 class="main-header-subtitle">${import.meta.env.VITE_SUBTITLE ?? "Christchurch Stake"}</h3>
  </div>

  <div class="main-header-center">
    <div class="main-header-actions">
      ${
        showCallingsButton
          ? `<button onclick="window.openCallingsPage()">${t("nav_callings")}</button>`
          : ""
      }
      <div class="business-menu" id="business-menu">
        <button type="button" id="business-menu-btn" onclick="window.toggleBusinessMenu()" aria-expanded="false" aria-controls="business-dropdown">${t("nav_reports")} <span aria-hidden="true">▾</span></button>
        <div id="business-dropdown" class="business-dropdown hidden">
          <button type="button" onclick="window.openReportsPage()">${t("nav_get_business")}</button>
          <button type="button" onclick="window.openReportBackPage()">${t("nav_report_back")}</button>
        </div>
      </div>
      ${
        showScopeToggle
          ? `<button onclick="window.toggleCallingScope()">${scopeLabel}</button>`
          : ""
      }
      ${
        showAdminButton
          ? `<button onclick="window.showAdminModal()">${t("nav_admin")}</button>`
          : ""
      }
      ${
        !hasNotificationSubscription
          ? `<button onclick="window.subscribeToNotifications()">${t("nav_notifications")}</button>`
          : ""
      }
      <button id="messages-btn" class="${hasUnreadMessages ? "inbox-alert" : ""}" onclick="window.openInbox()">${t("nav_messages")}</button>
    </div>
  </div>

  <div class="themePicker">
  ${
    currentMode === "dark"
      ? `
    <div class="themeIcon" style="cursor: pointer;" onclick="window.setThemeMode('light')">
      <svg id="moon" xmlns="http://www.w3.org/2000/svg" fill="${activeClr}" viewBox="0 -960 960 960">
        <path d="M484-80q-84 0-157.5-32t-128-86.5Q144-253 112-326.5T80-484q0-146 93-257.5T410-880q-18 99 11 193.5T521-521q71 71 165.5 100T880-410q-26 144-138 237T484-80Zm0-80q88 0 163-44t118-121q-86-8-163-43.5T464-465q-61-61-97-138t-43-163q-77 43-120.5 118.5T160-484q0 135 94.5 229.5T484-160Zm-20-305Z"/>
      </svg>
    </div>
  `
      : `
    <div class="themeIcon" style="cursor: pointer;" onclick="window.setThemeMode('dark')">
      <svg id="sun" xmlns="http://www.w3.org/2000/svg" fill="${activeClr}" viewBox="0 -960 960 960">
        <path d="M440-760v-160h80v160h-80Zm266 110-55-55 112-115 56 57-113 113Zm54 210v-80h160v80H760ZM440-40v-160h80v160h-80ZM254-652 140-763l57-56 113 113-56 54Zm508 512L651-255l54-54 114 110-57 59ZM40-440v-80h160v80H40Zm157 300-56-57 112-112 29 27 29 28-114 114Zm113-170q-70-70-70-170t70-170q70-70 170-70t170 70q70 70 70 170t-70 170q-70 70-170 70t-170-70Zm283-57q47-47 47-113t-47-113q-47-47-113-47t-113 47q-47 47-47 113t47 113q47 47 113 47t113-47ZM480-480Z"/>
      </svg>
    </div>
  `
  }
  <div id="refreshicon"class="refreshIcon" style="cursor: pointer;" >
    <svg id="refreshicon" xmlns="http://www.w3.org/2000/svg" fill="${activeClr}" viewBox="0 0 236.51 260.28"><defs><style>.rsh-1{fill:none;stroke:${activeClr};stroke-linecap:round;stroke-linejoin:round;stroke-width:30px;}.rsh-2{fill:${activeClr};}</style></defs><g id="refresh"><path id="tail" class="rsh-1" d="M221.51,142.02c0,57.03-46.23,103.26-103.26,103.26S15,199.05,15,142.02,61.23,38.76,118.26,38.76c6.25,0,12.36.55,18.3,1.62"/><g id="head"><path class="rsh-2" d="M197.62,56.37l-83.48,17.87c-5.03,1.08-8.56-4.83-5.24-8.75l20.1-23.71c1.25-1.48,1.61-3.51.95-5.32l-10.63-29.2c-1.76-4.83,3.6-9.14,7.94-6.39l72.11,45.69c4.07,2.58,2.96,8.8-1.76,9.81Z"/></g></g></svg>
  </div>
</div>
 ${
   isTraining
     ? `
    <div class="alertBnr" ">
      ${t("banner_training")}
    </div>
  `
     : ""
 }
`;
  app.prepend(header);

  if (!documentRef.getElementById("data-list")) {
    const list = documentRef.createElement("div");
    list.id = "data-list";
    app.appendChild(list);
  }

  if (!documentRef.getElementById("reports-page")) {
    const reports = documentRef.createElement("div");
    reports.id = "reports-page";
    reports.className = "reports-page hidden";
    app.appendChild(reports);
  }

  if (!documentRef.getElementById("report-back-page")) {
    const reportBack = documentRef.createElement("div");
    reportBack.id = "report-back-page";
    reportBack.className = "reports-page hidden";
    app.appendChild(reportBack);
  }

  if (!documentRef.getElementById("admin-page")) {
    const admin = documentRef.createElement("div");
    admin.id = "admin-page";
    admin.className = "admin-page hidden";
    app.appendChild(admin);
  }

  if (!documentRef.getElementById("notifications-page")) {
    const notifs = documentRef.createElement("div");
    notifs.id = "notifications-page";
    notifs.className = "admin-page hidden";
    app.appendChild(notifs);
  }

  if (!documentRef.getElementById("inbox-page")) {
    const inbox = documentRef.createElement("div");
    inbox.id = "inbox-page";
    inbox.className = "admin-page hidden";
    app.appendChild(inbox);
  }

  if (!documentRef.getElementById("archive-page")) {
    const archive = documentRef.createElement("div");
    archive.id = "archive-page";
    archive.className = "archive-page hidden";
    app.appendChild(archive);
  }

  window._langMenuOutsideClick = (e) => {
    if (
      !e.target.closest("#hamburger-btn") &&
      !e.target.closest("#settings-dropdown")
    ) {
      window.closeLangMenu();
    }
  };

  window.toggleLangMenu = () => {
    const dropdown = documentRef.getElementById("settings-dropdown");
    if (!dropdown) return;
    if (dropdown.classList.contains("hidden")) {
      dropdown.classList.remove("hidden");
      setTimeout(() => {
        document.addEventListener("click", window._langMenuOutsideClick);
      }, 0);
    } else {
      window.closeLangMenu();
    }
  };

  window.closeLangMenu = () => {
    documentRef.getElementById("settings-dropdown")?.classList.add("hidden");
    document.removeEventListener("click", window._langMenuOutsideClick);
  };

  // Clear listeners left over if the header re-rendered while the menu was open
  window.closeBusinessMenu?.();

  const onBusinessMenuOutsideClick = (e) => {
    if (!e.target.closest("#business-menu")) window.closeBusinessMenu();
  };
  const onBusinessMenuKeydown = (e) => {
    if (e.key !== "Escape") return;
    window.closeBusinessMenu();
    documentRef.getElementById("business-menu-btn")?.focus();
  };

  window.closeBusinessMenu = () => {
    documentRef.getElementById("business-dropdown")?.classList.add("hidden");
    documentRef
      .getElementById("business-menu-btn")
      ?.setAttribute("aria-expanded", "false");
    documentRef.removeEventListener("click", onBusinessMenuOutsideClick);
    documentRef.removeEventListener("keydown", onBusinessMenuKeydown);
  };

  window.toggleBusinessMenu = () => {
    const dropdown = documentRef.getElementById("business-dropdown");
    if (!dropdown) return;
    if (!dropdown.classList.contains("hidden")) {
      window.closeBusinessMenu();
      return;
    }
    dropdown.classList.remove("hidden");
    documentRef
      .getElementById("business-menu-btn")
      ?.setAttribute("aria-expanded", "true");
    documentRef.addEventListener("click", onBusinessMenuOutsideClick);
    documentRef.addEventListener("keydown", onBusinessMenuKeydown);
  };

  const refreshIcon = documentRef.getElementById("refreshicon");

  refreshIcon.addEventListener("click", async () => {
    const confirmed = await showModalConfirm(t("confirm_refresh"));
    if (!confirmed) return;

    window.softRefreshApp?.();
  });

  ensureCreateCallingUi();

  if (_headerObserver) {
    _headerObserver.disconnect();
  }

  _headerObserver = new IntersectionObserver(
    ([entry]) => {
      const btn = documentRef.getElementById("hamburger-btn");
      if (btn)
        btn.style.visibility = entry.isIntersecting ? "visible" : "hidden";
    },
    { threshold: 0 },
  );

  _headerObserver.observe(header);
}
