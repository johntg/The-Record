import {
  isCompletedValue,
  resolveReleaseAnnouncedUnitsField,
} from "../utils/app-utils.js";

const STAKE = "Stake";

const normalizeUnit = (unit) =>
  String(unit || "")
    .toLowerCase()
    .trim();

export const isReleaseRow = (row) =>
  String(row.type || "").toUpperCase() === "RELEASE";

export const getWardUnits = (allUnits) =>
  allUnits.filter((unit) => unit && unit !== STAKE);

// The column listing the units where this item has already been presented.
export const getConductedUnitsField = (row) =>
  isReleaseRow(row) ? resolveReleaseAnnouncedUnitsField(row) : "units_sustained";

// Stake business is conducted in every ward; ward business only in its own ward.
function getRequiredUnits(row, allUnits) {
  return row.unit === STAKE
    ? getWardUnits(allUnits)
    : [row.unit].filter(Boolean);
}

function getPendingUnits(row, allUnits) {
  const field = getConductedUnitsField(row);
  const conducted = new Set(
    (Array.isArray(row[field]) ? row[field] : [])
      .map(normalizeUnit)
      .filter(Boolean),
  );
  // Ticking "Stake" (e.g. conducted at stake conference) completes a Stake item.
  if (row.unit === STAKE && conducted.has(normalizeUnit(STAKE))) return [];
  return getRequiredUnits(row, allUnits).filter(
    (unit) => !conducted.has(normalizeUnit(unit)),
  );
}

// Interviewed and, for callings, approved: ready to be read out in units.
function isReadyToPresent(row) {
  if (String(row.status || "").trim() !== "In Progress") return false;
  if (!isCompletedValue(row.interviewed)) return false;
  return (
    isReleaseRow(row) ||
    isCompletedValue(row.sp_approved) ||
    isCompletedValue(row.hc_sustained)
  );
}

export function getOutstandingStakeBusiness(rows, allUnits) {
  return rows.filter((row) => {
    if (!isReadyToPresent(row)) return false;
    // With no unit to conduct it in, an item can never be completed.
    if (!getRequiredUnits(row, allUnits).length) return true;
    return getPendingUnits(row, allUnits).length > 0;
  });
}

export function getOutstandingForUnit(rows, unit, allUnits) {
  return getOutstandingStakeBusiness(rows, allUnits).filter((row) =>
    getPendingUnits(row, allUnits).some(
      (pending) => normalizeUnit(pending) === normalizeUnit(unit),
    ),
  );
}

// Items still on the stake business list for other wards, but done in this one.
export function getAlreadyPresentedInUnit(rows, unit, allUnits) {
  const pendingHere = new Set(getOutstandingForUnit(rows, unit, allUnits));
  return getOutstandingStakeBusiness(rows, allUnits).filter(
    (row) =>
      !pendingHere.has(row) &&
      getRequiredUnits(row, allUnits).some(
        (required) => normalizeUnit(required) === normalizeUnit(unit),
      ),
  );
}
