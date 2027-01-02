import { t } from "../i18n/index.js";
import { escapeHtml } from "../utils/app-utils.js";
import { showModalAlert } from "./modal-manager.js";
import { recordPresentedInUnits } from "../actions/record-presented.js";
import {
  getAlreadyPresentedInUnit,
  getOutstandingForUnit,
  getWardUnits,
  isReleaseRow,
} from "../reports/stake-business.js";

export function createReportBackPage({
  appState,
  supabase,
  getTableName,
  fetchCallings,
  showToast,
  documentRef = document,
}) {
  let selectedUnits = new Set();
  let untickedItems = new Set(); // "<unit>|<calling id>"
  let isSaving = false;

  const itemKey = (unit, row) => `${unit}|${row.id}`;
  const itemsFor = (unit) =>
    getOutstandingForUnit(appState.callings, unit, appState.units);

  const presentedFor = (unit) =>
    getAlreadyPresentedInUnit(appState.callings, unit, appState.units);

  function getTickedItems() {
    const byRow = new Map();
    selectedUnits.forEach((unit) => {
      itemsFor(unit).forEach((row) => {
        if (untickedItems.has(itemKey(unit, row))) return;
        if (!byRow.has(row.id)) byRow.set(row.id, { row, units: [] });
        byRow.get(row.id).units.push(unit);
      });
    });
    return [...byRow.values()];
  }

  function renderUnitOption(unit, index) {
    const count = itemsFor(unit).length;
    const presentedCount = presentedFor(unit).length;
    const isSelected = count > 0 && selectedUnits.has(unit);
    return `
      <label class="report-back-unit${isSelected ? " selected" : ""}${count ? "" : " done"}">
        <input type="checkbox" id="report-back-unit-${index}" data-unit="${escapeHtml(unit)}" ${isSelected ? "checked" : ""} ${count && !isSaving ? "" : "disabled"}>
        <span>${escapeHtml(unit)}</span>
        <small>${count ? t("report_back_outstanding", { count }) : t("report_back_none_outstanding")}${presentedCount ? `<br>${t("report_back_presented", { count: presentedCount })}` : ""}</small>
      </label>`;
  }

  const renderItemText = (row) => `
            <span>
              <strong>${escapeHtml(row.name || "(No name)")}</strong> — ${escapeHtml(row.position || "(No position)")}
              <small>${isReleaseRow(row) ? t("report_back_release") : t("report_back_sustaining")}</small>
            </span>`;

  function renderPresentedItems(unit) {
    const items = presentedFor(unit);
    if (!items.length) return "";
    return `
        <p class="report-back-presented-label">${t("report_back_presented_heading")}</p>
        ${items.map((row) => `<div class="report-back-item presented"><span aria-hidden="true">✓</span>${renderItemText(row)}</div>`).join("")}`;
  }

  function renderUnitItems(unit, index) {
    const items = itemsFor(unit);
    if (!items.length) return "";
    return `
      <fieldset class="report-back-items">
        <legend>${escapeHtml(unit)}</legend>
        ${items
          .map((row) => {
            const key = itemKey(unit, row);
            return `
          <label class="report-back-item">
            <input type="checkbox" id="report-back-item-${index}-${escapeHtml(row.id)}" data-item="${escapeHtml(key)}" ${untickedItems.has(key) ? "" : "checked"} ${isSaving ? "disabled" : ""}>${renderItemText(row)}
          </label>`;
          })
          .join("")}
        ${renderPresentedItems(unit)}
      </fieldset>`;
  }

  function render() {
    const page = documentRef.getElementById("report-back-page");
    if (!page) return;

    const focusedId = page.contains(documentRef.activeElement)
      ? documentRef.activeElement.id
      : "";
    const wards = getWardUnits(appState.units);
    const hasOutstanding = wards.some((unit) => itemsFor(unit).length);
    const chosen = wards.filter(
      (unit) => selectedUnits.has(unit) && itemsFor(unit).length,
    );

    page.innerHTML = `
      <section class="reports-header">
        <h2>${t("nav_report_back")}</h2>
        <p>${t(hasOutstanding ? "report_back_question" : "report_back_all_done")}</p>
      </section>
      <article class="card report-card report-back-card">
        <div class="report-back-units" role="group" aria-label="${escapeHtml(t("report_back_wards"))}">
          ${wards.map(renderUnitOption).join("")}
        </div>
        ${
          chosen.length
            ? `
        <p>${t("report_back_check_items")}</p>
        ${chosen.map((unit) => renderUnitItems(unit, wards.indexOf(unit))).join("")}
        <button type="button" id="report-back-save" class="btn btn-primary" ${isSaving || !getTickedItems().length ? "disabled" : ""}>
          ${t(isSaving ? "create_saving" : "report_back_save")}
        </button>`
            : ""
        }
      </article>
    `;

    page.onchange = ({ target }) => {
      const { unit, item } = target.dataset;
      if (unit) {
        if (target.checked) selectedUnits.add(unit);
        else selectedUnits.delete(unit);
      } else if (item) {
        if (target.checked) untickedItems.delete(item);
        else untickedItems.add(item);
      }
      render();
    };
    page.onclick = ({ target }) => {
      if (target.closest("#report-back-save")) save();
    };

    if (focusedId) documentRef.getElementById(focusedId)?.focus();
  }

  const renderIfOpen = () => {
    if (appState.currentPage === "report-back") render();
  };

  async function save() {
    const entries = getTickedItems();
    if (isSaving || !entries.length) return;

    isSaving = true;
    render();

    const table = getTableName("callings");
    const failures = [];
    await Promise.all(
      entries.map(async ({ row, units }) => {
        try {
          await recordPresentedInUnits({ supabase, table, row, units });
        } catch (error) {
          console.error("Failed to record stake business:", error);
          failures.push(
            `${escapeHtml(row.name || "(No name)")}: ${escapeHtml(error.message)}`,
          );
        }
      }),
    );

    await fetchCallings();
    isSaving = false;

    if (failures.length) {
      // Keep the selection: items that did save are no longer outstanding.
      renderIfOpen();
      await showModalAlert(
        `${t("report_back_failed")}<br><br>${failures.join("<br>")}`,
      );
      return;
    }

    selectedUnits = new Set();
    untickedItems = new Set();
    renderIfOpen();
    showToast(t("report_back_saved"));
  }

  // Start a new report using the latest records.
  async function open() {
    if (isSaving) return;
    selectedUnits = new Set();
    untickedItems = new Set();
    await fetchCallings();
    renderIfOpen();
  }

  return { render, open };
}
