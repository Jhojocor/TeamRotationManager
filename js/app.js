import {
  CONFIG
} from "./config.js";

import {
  addDays,
  clone,
  createId,
  dateToString,
  escapeHtml,
  formatDate,
  formatShortDate,
  getInitials,
  getTodayString,
  parseDate
} from "./utils.js";

import {
  clearHolidayCache
} from "./holidays.js";

import {
  createTaskState,
  getCurrentAssignments,
  getEligibilityDetails,
  getHistoricalAssignments,
  getPersonById,
  getTaskPeriod,
  hasCompleteVacation,
  hasIncompleteVacation,
  hasInvalidVacation,
  isPersonOnVacation,
  processRotationsUntil,
  recalculateStateUntil,
  synchronizeTaskState
} from "./rotation.js";

import {
  downloadFile,
  exportRepositoryBackup,
  generateReportText
} from "./reports.js";

import {
  isAdminMode,
  loadLocalFallback,
  loadRepositoryData,
  saveLocalFallback,
  saveStateToRepository
} from "./storage.js";

let state = null;

let reportRepository = {
  lastUpdated: null,
  versions: [],
  reports: []
};

let viewOffsetDays = 0;

let hasUnsavedChanges = false;

let lastSavedStateSnapshot = "";

let pendingChangeReasons = [];

let isSaving = false;

const dom = {};

function bindDom() {
  dom.peopleList =
    document.getElementById(
      "peopleList"
    );

  dom.assignments =
    document.getElementById(
      "assignments"
    );

  dom.assignmentDate =
    document.getElementById(
      "assignmentDate"
    );

  dom.viewBanner =
    document.getElementById(
      "viewBanner"
    );

  dom.reportPreview =
    document.getElementById(
      "reportPreview"
    );

  dom.reportRepositoryList =
    document.getElementById(
      "reportRepositoryList"
    );

  dom.personTemplate =
    document.getElementById(
      "personTemplate"
    );

  dom.statusMessage =
    document.getElementById(
      "statusMessage"
    );

  dom.customHolidayList =
    document.getElementById(
      "customHolidayList"
    );

  dom.adminStatus =
    document.getElementById(
      "adminStatus"
    );

  dom.saveChangesButton =
    document.getElementById(
      "saveChangesButton"
    );

  dom.unsavedBanner =
    document.getElementById(
      "unsavedBanner"
    );
}

function normalizeState() {
  if (!state) {
    state = {
      logicVersion:
        CONFIG.logicVersion,

      people: [],

      customHolidays: [],

      taskState: null,

      history: []
    };
  }

  if (!Array.isArray(state.people)) {
    state.people = [];
  }

  state.people.forEach(
    person => {
      person.id =
        person.id ||
        createId();

      person.name =
        person.name ||
        "";

      person.vacationStart =
        person.vacationStart ||
        "";

      person.vacationEnd =
        person.vacationEnd ||
        "";
    }
  );

  state.customHolidays =
    Array.isArray(
      state.customHolidays
    )
      ? [
          ...new Set(
            state.customHolidays
          )
        ].sort()
      : [];

  state.history =
    Array.isArray(
      state.history
    )
      ? state.history
      : [];

  if (
    state.logicVersion !==
      CONFIG.logicVersion ||
    !state.taskState
  ) {
    state.logicVersion =
      CONFIG.logicVersion;

    state.taskState =
      createTaskState(
        state.people
      );

    state.history = [];
  }

  reportRepository =
    reportRepository || {
      lastUpdated: null,
      versions: [],
      reports: []
    };

  reportRepository.versions =
    Array.isArray(
      reportRepository.versions
    )
      ? reportRepository.versions
      : [];

  reportRepository.reports =
    Array.isArray(
      reportRepository.reports
    )
      ? reportRepository.reports
      : [];

  synchronizeTaskState(state);
}

/*
  Genera una representación comparable
  del estado actual.
*/
function getComparableStateSnapshot() {
  return JSON.stringify(state);
}

/*
  Compara el estado actual con el último
  estado guardado en state.json.
*/
function refreshUnsavedChangesStatus() {
  hasUnsavedChanges =
    getComparableStateSnapshot() !==
    lastSavedStateSnapshot;

  updateSaveButton();
}

function updateSaveButton() {
  if (!dom.saveChangesButton) {
    return;
  }

  dom.saveChangesButton.classList.toggle(
    "has-changes",
    hasUnsavedChanges &&
    !isSaving
  );

  dom.saveChangesButton.classList.toggle(
    "is-saving",
    isSaving
  );

  dom.saveChangesButton.disabled =
    !isAdminMode() ||
    !hasUnsavedChanges ||
    isSaving;

  if (isSaving) {
    dom.saveChangesButton.textContent =
      "Guardando...";
  } else if (hasUnsavedChanges) {
    dom.saveChangesButton.textContent =
      "Guardar cambios pendientes";
  } else {
    dom.saveChangesButton.textContent =
      "Cambios guardados";
  }

  if (dom.unsavedBanner) {
    dom.unsavedBanner.classList.toggle(
      "visible",
      hasUnsavedChanges
    );
  }
}

async function refreshRepository() {
  try {
    const repositoryData =
      await loadRepositoryData();

    reportRepository =
      repositoryData
        .reportRepository;

    reportRepository.versions =
      Array.isArray(
        reportRepository.versions
      )
        ? reportRepository.versions
        : [];

    reportRepository.reports =
      Array.isArray(
        reportRepository.reports
      )
        ? reportRepository.reports
        : [];
  } catch (error) {
    console.error(
      "No fue posible refrescar reports.json:",
      error
    );
  }
}

function addPendingReason(reason) {
  if (!reason) {
    return;
  }

  if (
    !pendingChangeReasons.includes(
      reason
    )
  ) {
    pendingChangeReasons.push(
      reason
    );
  }
}

/*
  Marca un cambio como pendiente.

  No escribe todavía en los JSON.
  Solo recalcula la aplicación,
  actualiza la interfaz y habilita
  el botón Guardar cambios.
*/
function markStateAsChanged(
  reason,
  {
    recalculate = true,
    render = true
  } = {}
) {
  if (!isAdminMode()) {
    showMessage(
      "La aplicación está en modo lectura."
    );

    return;
  }

  if (recalculate) {
    clearHolidayCache();

    recalculateStateUntil(
      state,
      getTodayString()
    );
  } else {
    synchronizeTaskState(
      state
    );
  }

  addPendingReason(reason);

  saveLocalFallback(state);

  hasUnsavedChanges =
    getComparableStateSnapshot() !==
    lastSavedStateSnapshot;

  if (render) {
    renderAll();
  } else {
    updateSaveButton();
  }

  if (hasUnsavedChanges) {
    showMessage(
      "Cambio pendiente. Pulsa Guardar cambios."
    );
  } else {
    pendingChangeReasons = [];

    showMessage(
      "El estado volvió a la versión guardada."
    );
  }
}

function buildSaveReason() {
  if (
    pendingChangeReasons.length === 0
  ) {
    return "Cambios manuales guardados";
  }

  if (
    pendingChangeReasons.length === 1
  ) {
    return pendingChangeReasons[0];
  }

  return (
    `Cambios guardados (${pendingChangeReasons.length}): ` +
    pendingChangeReasons.join(" | ")
  );
}

/*
  Guarda los cambios pendientes en:

  - data/state.json
  - data/reports.json > versions
*/
async function savePendingChanges() {
  if (!isAdminMode()) {
    showMessage(
      "La aplicación está en modo lectura."
    );

    return;
  }

  refreshUnsavedChangesStatus();

  if (!hasUnsavedChanges) {
    showMessage(
      "No hay cambios pendientes."
    );

    return;
  }

  const reason =
    buildSaveReason();

  isSaving = true;

  updateSaveButton();

  try {
    const result =
      await saveStateToRepository(
        state,
        reason
      );

    await refreshRepository();

    lastSavedStateSnapshot =
      getComparableStateSnapshot();

    hasUnsavedChanges =
      false;

    pendingChangeReasons =
      [];

    isSaving =
      false;

    saveLocalFallback(state);

    renderAll();

    if (result.versionCreated) {
      showMessage(
        "Cambios guardados y versión creada."
      );
    } else {
      showMessage(
        "El estado ya estaba actualizado."
      );
    }
  } catch (error) {
    console.error(error);

    isSaving =
      false;

    refreshUnsavedChangesStatus();

    showMessage(
      "No se pudieron guardar los cambios en los JSON."
    );
  }
}

function getViewDateString() {
  const date =
    new Date();

  date.setHours(
    12,
    0,
    0,
    0
  );

  date.setDate(
    date.getDate() +
    viewOffsetDays
  );

  return dateToString(date);
}

function isViewingPast() {
  return (
    parseDate(
      getViewDateString()
    ) <
    parseDate(
      getTodayString()
    )
  );
}

function isViewingFuture() {
  return (
    parseDate(
      getViewDateString()
    ) >
    parseDate(
      getTodayString()
    )
  );
}

function getViewData() {
  const viewDate =
    getViewDateString();

  if (isViewingPast()) {
    return {
      viewState:
        state,

      assignments:
        getHistoricalAssignments(
          state,
          viewDate
        )
    };
  }

  if (isViewingFuture()) {
    const simulatedState =
      clone(state);

    processRotationsUntil(
      simulatedState,
      viewDate,
      false
    );

    return {
      viewState:
        simulatedState,

      assignments:
        getCurrentAssignments(
          simulatedState
        )
    };
  }

  return {
    viewState:
      state,

    assignments:
      getCurrentAssignments(
        state
      )
  };
}

function getVacationStatus(
  person
) {
  const today =
    getTodayString();

  if (
    hasIncompleteVacation(person)
  ) {
    return {
      className:
        "status-invalid",

      label:
        "⚠️ Fechas incompletas",

      detail:
        "Completa ambas fechas."
    };
  }

  if (
    hasInvalidVacation(person)
  ) {
    return {
      className:
        "status-invalid",

      label:
        "⚠️ Fechas inválidas",

      detail:
        "La fecha final es anterior a la fecha inicial."
    };
  }

  if (
    !hasCompleteVacation(person)
  ) {
    return {
      className:
        "status-available",

      label:
        "✅ Disponible",

      detail:
        "Sin vacaciones programadas."
    };
  }

  if (
    isPersonOnVacation(
      person,
      today
    )
  ) {
    return {
      className:
        "status-vacation",

      label:
        "🏖️ De vacaciones",

      detail:
        `Regresa el ${
          formatShortDate(
            addDays(
              person.vacationEnd,
              1
            )
          )
        }.`
    };
  }

  if (
    parseDate(today) <
    parseDate(
      person.vacationStart
    )
  ) {
    return {
      className:
        "status-scheduled",

      label:
        "📅 Programadas",

      detail:
        `${formatShortDate(
          person.vacationStart
        )} al ${formatShortDate(
          person.vacationEnd
        )}`
    };
  }

  return {
    className:
      "status-available",

    label:
      "✅ Disponible",

    detail:
      "Vacaciones finalizadas."
  };
}

function getUpcomingAssignments(
  personId
) {
  const simulatedState =
    clone(state);

  const predictions = [];

  for (
    let week = 0;
    week <= 20;
    week++
  ) {
    const predictionDate =
      addDays(
        getTodayString(),
        week * 7
      );

    processRotationsUntil(
      simulatedState,
      predictionDate,
      false
    );

    CONFIG.tasks.forEach(
      task => {
        const taskData =
          simulatedState
            .taskState[
              task.id
            ];

        if (
          taskData.currentPersonId !==
            personId ||
          !taskData.lastProcessedDate
        ) {
          return;
        }

        const exists =
          predictions.some(
            prediction =>
              prediction.taskId ===
                task.id &&
              prediction.date ===
                taskData
                  .lastProcessedDate
          );

        if (!exists) {
          predictions.push({
            taskId:
              task.id,

            taskName:
              task.name,

            date:
              taskData
                .lastProcessedDate
          });
        }
      }
    );
  }

  return predictions
    .sort(
      (first, second) =>
        parseDate(first.date) -
        parseDate(second.date)
    )
    .slice(0, 5);
}

function renderPeople() {
  dom.peopleList.innerHTML = "";

  state.people.forEach(
    person => {
      const fragment =
        dom.personTemplate.content
          .cloneNode(true);

      const avatar =
        fragment.querySelector(
          ".avatar"
        );

      const nameInput =
        fragment.querySelector(
          ".person-name"
        );

      const startInput =
        fragment.querySelector(
          ".vacation-start"
        );

      const endInput =
        fragment.querySelector(
          ".vacation-end"
        );

      const statusContainer =
        fragment.querySelector(
          ".status-container"
        );

      const personInfo =
        fragment.querySelector(
          ".person-info"
        );

      const nextTasks =
        fragment.querySelector(
          ".next-tasks"
        );

      const clearButton =
        fragment.querySelector(
          ".clear-vacation"
        );

      const removeButton =
        fragment.querySelector(
          ".remove-person"
        );

      nameInput.value =
        person.name;

      startInput.value =
        person.vacationStart;

      endInput.value =
        person.vacationEnd;

      avatar.textContent =
        getInitials(
          person.name
        );

      const status =
        getVacationStatus(
          person
        );

      statusContainer.innerHTML = `
        <span
          class="
            status-pill
            ${status.className}
          "
        >
          ${status.label}
        </span>
      `;

      personInfo.textContent =
        status.detail;

      const predictions =
        getUpcomingAssignments(
          person.id
        );

      nextTasks.innerHTML = `
        <strong>
          Próximas asignaciones
        </strong>

        ${
          predictions.length
            ? predictions
                .map(
                  prediction => `
                    <div class="next-task-item">

                      <span>
                        ${escapeHtml(
                          prediction.taskName
                        )}
                      </span>

                      <span>
                        ${escapeHtml(
                          formatShortDate(
                            prediction.date
                          )
                        )}
                      </span>

                    </div>
                  `
                )
                .join("")
            : `
              <span class="empty">
                Sin predicciones próximas.
              </span>
            `
        }
      `;

      const adminMode =
        isAdminMode();

      nameInput.disabled =
        !adminMode;

      startInput.disabled =
        !adminMode;

      endInput.disabled =
        !adminMode;

      clearButton.disabled =
        !adminMode;

      removeButton.disabled =
        !adminMode;

      /*
        Cambio de nombre.
      */
      nameInput.addEventListener(
        "change",
        event => {
          const previousName =
            person.name;

          const newName =
            event.target.value.trim();

          if (
            newName === previousName
          ) {
            return;
          }

          if (!newName) {
            event.target.value =
              previousName;

            showMessage(
              "El nombre no puede quedar vacío."
            );

            return;
          }

          person.name =
            newName;

          markStateAsChanged(
            `Nombre actualizado: ${previousName} → ${newName}`,
            {
              recalculate: false
            }
          );
        }
      );

      /*
        Cambio de fecha inicial.
      */
      startInput.addEventListener(
        "change",
        event => {
          const previousDate =
            person.vacationStart;

          const newDate =
            event.target.value;

          if (
            previousDate === newDate
          ) {
            return;
          }

          person.vacationStart =
            newDate;

          markStateAsChanged(
            `Inicio de vacaciones de ${person.name}: ` +
            `${previousDate || "sin fecha"} → ` +
            `${newDate || "sin fecha"}`
          );
        }
      );

      /*
        Cambio de fecha final.
      */
      endInput.addEventListener(
        "change",
        event => {
          const previousDate =
            person.vacationEnd;

          const newDate =
            event.target.value;

          if (
            previousDate === newDate
          ) {
            return;
          }

          person.vacationEnd =
            newDate;

          markStateAsChanged(
            `Fin de vacaciones de ${person.name}: ` +
            `${previousDate || "sin fecha"} → ` +
            `${newDate || "sin fecha"}`
          );
        }
      );

      /*
        Limpiar las dos fechas.
      */
      clearButton.addEventListener(
        "click",
        () => {
          const previousStart =
            person.vacationStart;

          const previousEnd =
            person.vacationEnd;

          if (
            !previousStart &&
            !previousEnd
          ) {
            showMessage(
              `${person.name} no tiene vacaciones configuradas.`
            );

            return;
          }

          person.vacationStart =
            "";

          person.vacationEnd =
            "";

          markStateAsChanged(
            `Vacaciones eliminadas para ${person.name}. ` +
            `Rango anterior: ` +
            `${previousStart || "sin inicio"} al ` +
            `${previousEnd || "sin final"}`
          );
        }
      );

      /*
        Eliminar una persona.
      */
      removeButton.addEventListener(
        "click",
        () => {
          if (
            !confirm(
              `¿Eliminar a ${person.name}?`
            )
          ) {
            return;
          }

          const removedName =
            person.name;

          state.people =
            state.people.filter(
              currentPerson =>
                currentPerson.id !==
                person.id
            );

          markStateAsChanged(
            `Persona eliminada: ${removedName}`
          );
        }
      );

      dom.peopleList.appendChild(
        fragment
      );
    }
  );
}

function renderCustomHolidays() {
  if (
    !state.customHolidays.length
  ) {
    dom.customHolidayList.innerHTML = `
      <span class="empty">
        No hay días adicionales.
      </span>
    `;

    return;
  }

  dom.customHolidayList.innerHTML =
    state.customHolidays
      .map(
        dateString => `
          <div class="custom-holiday-item">

            <span>
              ${escapeHtml(
                formatDate(
                  dateString
                )
              )}
            </span>

            ${
              isAdminMode()
                ? `
                  <button
                    class="
                      small-button
                      small-button-danger
                    "
                    data-remove-holiday="${dateString}"
                    type="button"
                  >
                    Eliminar
                  </button>
                `
                : ""
            }

          </div>
        `
      )
      .join("");

  dom.customHolidayList
    .querySelectorAll(
      "[data-remove-holiday]"
    )
    .forEach(
      button => {
        button.addEventListener(
          "click",
          () => {
            const removedDate =
              button.dataset
                .removeHoliday;

            state.customHolidays =
              state.customHolidays
                .filter(
                  date =>
                    date !==
                    removedDate
                );

            markStateAsChanged(
              `Día no laboral eliminado: ${removedDate}`
            );
          }
        );
      }
    );
}

function renderAssignments() {
  const {
    viewState,
    assignments
  } =
    getViewData();

  const viewDate =
    getViewDateString();

  let label =
    "Vigente";

  let labelClass =
    "";

  if (isViewingPast()) {
    label =
      "Histórico";

    labelClass =
      "past";
  }

  if (isViewingFuture()) {
    label =
      "Simulación";

    labelClass =
      "future";
  }

  dom.assignmentDate.textContent =
    formatDate(
      viewDate
    );

  if (isViewingFuture()) {
    dom.viewBanner.textContent =
      "Estás viendo una simulación futura.";

    dom.viewBanner.classList.add(
      "visible"
    );
  } else if (isViewingPast()) {
    dom.viewBanner.textContent =
      "Estás viendo una fecha histórica.";

    dom.viewBanner.classList.add(
      "visible"
    );
  } else {
    dom.viewBanner.textContent =
      "";

    dom.viewBanner.classList.remove(
      "visible"
    );
  }

  dom.assignments.innerHTML =
    assignments
      .map(
        assignment => {
          const period =
            assignment
              .lastProcessedDate
              ? getTaskPeriod(
                  assignment,
                  assignment
                    .lastProcessedDate,
                  viewState
                )
              : null;

          const person =
            assignment.personId
              ? getPersonById(
                  viewState,
                  assignment.personId
                )
              : null;

          const eligibility =
            person &&
            assignment
              .lastProcessedDate
              ? getEligibilityDetails(
                  person,
                  assignment,
                  assignment
                    .lastProcessedDate,
                  viewState
                )
              : null;

          const pendingNames =
            assignment
              .pendingPeople
              .map(
                pendingPerson =>
                  pendingPerson.name
              )
              .join(", ");

          return `
            <article
              class="assignment-card"
              data-task="${assignment.id}"
            >

              <div class="assignment-top">

                <div class="task-icon">
                  ${assignment.icon}
                </div>

                <span
                  class="
                    assignment-status
                    ${labelClass}
                  "
                >
                  ${label}
                </span>

              </div>

              <small>
                ${
                  assignment.frequencyDays ===
                    7
                    ? "Cada lunes"
                    : "Cada 14 días"
                }
              </small>

              <h3>
                ${escapeHtml(
                  assignment.name
                )}
              </h3>

              <span class="assigned-person">
                ${escapeHtml(
                  assignment.person
                )}
              </span>

              ${
                period
                  ? `
                    <div class="period-box">

                      <span class="period-label">
                        Periodo asignado
                      </span>

                      <span class="period-dates">
                        Del
                        ${escapeHtml(
                          formatShortDate(
                            period.startDate
                          )
                        )}
                        <br>
                        al
                        ${escapeHtml(
                          formatShortDate(
                            period.endDate
                          )
                        )}
                      </span>

                    </div>

                    <p class="next-change">
                      Entrega hábil:
                      <strong>
                        ${escapeHtml(
                          formatShortDate(
                            period.deliveryDate
                          )
                        )}
                      </strong>
                    </p>

                    <p class="next-change">
                      Próximo cambio:
                      <strong>
                        ${escapeHtml(
                          formatShortDate(
                            addDays(
                              assignment
                                .lastProcessedDate,
                              assignment
                                .frequencyDays
                            )
                          )
                        )}
                      </strong>
                    </p>
                  `
                  : ""
              }

              ${
                eligibility
                  ? `
                    <div class="eligibility-note">
                      ${escapeHtml(
                        eligibility.text
                      )}
                    </div>
                  `
                  : ""
              }

              ${
                assignment
                  .currentWasPending
                  ? `
                    <p class="assignment-recovered">
                      Turno pendiente recuperado.
                    </p>
                  `
                  : ""
              }

              ${
                pendingNames
                  ? `
                    <p class="assignment-pending">
                      Pendientes:
                      ${escapeHtml(
                        pendingNames
                      )}
                    </p>
                  `
                  : ""
              }

            </article>
          `;
        }
      )
      .join("");

  dom.reportPreview.textContent =
    generateReportText(
      viewState,
      viewDate,
      assignments
    );
}

function renderReportRepository() {
  const reports =
    [
      ...reportRepository.reports
    ].sort(
      (first, second) =>
        parseDate(
          second.reportDate
        ) -
        parseDate(
          first.reportDate
        )
    );

  if (!reports.length) {
    dom.reportRepositoryList.innerHTML = `
      <p class="empty">
        Todavía no hay reportes de viernes.
      </p>
    `;

    return;
  }

  dom.reportRepositoryList.innerHTML =
    reports
      .map(
        report => `
          <article class="repository-item">

            <strong>
              ${escapeHtml(
                formatDate(
                  report.reportDate
                )
              )}
            </strong>

            <div class="repository-assignments">

              ${report.assignments
                .map(
                  assignment => `
                    <span>

                      <b>
                        ${escapeHtml(
                          assignment.taskName
                        )}:
                      </b>

                      ${escapeHtml(
                        assignment.personName
                      )}

                    </span>
                  `
                )
                .join("")}

            </div>

            ${
              report.absentPeople.length
                ? `
                  <p>
                    Ausentes:
                    ${escapeHtml(
                      report.absentPeople
                        .map(
                          person =>
                            person.name
                        )
                        .join(", ")
                    )}
                  </p>
                `
                : ""
            }

            <div class="repository-actions">

              <button
                class="small-button"
                data-view-report="${report.id}"
                type="button"
              >
                Ver
              </button>

              <button
                class="small-button"
                data-download-report="${report.id}"
                type="button"
              >
                Descargar
              </button>

            </div>

          </article>
        `
      )
      .join("");

  dom.reportRepositoryList
    .querySelectorAll(
      "[data-view-report]"
    )
    .forEach(
      button => {
        button.addEventListener(
          "click",
          () => {
            const report =
              reports.find(
                item =>
                  item.id ===
                  button.dataset
                    .viewReport
              );

            if (!report) {
              return;
            }

            dom.reportPreview.textContent =
              report.reportText;

            showMessage(
              "Reporte histórico cargado."
            );
          }
        );
      }
    );

  dom.reportRepositoryList
    .querySelectorAll(
      "[data-download-report]"
    )
    .forEach(
      button => {
        button.addEventListener(
          "click",
          () => {
            const report =
              reports.find(
                item =>
                  item.id ===
                  button.dataset
                    .downloadReport
              );

            if (!report) {
              return;
            }

            downloadFile(
              `team-report-${report.reportDate}.txt`,
              report.reportText
            );
          }
        );
      }
    );
}

function renderAdminStatus() {
  const versionCount =
    reportRepository
      .versions
      .length;

  if (isAdminMode()) {
    dom.adminStatus.textContent =
      `Modo administrador · ${versionCount} versiones guardadas`;

    dom.adminStatus.className =
      "admin-status admin";
  } else {
    dom.adminStatus.textContent =
      `Modo lectura · ${versionCount} versiones disponibles`;

    dom.adminStatus.className =
      "admin-status viewer";
  }

  document
    .getElementById(
      "addPersonButton"
    )
    .disabled =
      !isAdminMode();

  document
    .getElementById(
      "addCustomHolidayButton"
    )
    .disabled =
      !isAdminMode();

  document
    .getElementById(
      "customHolidayInput"
    )
    .disabled =
      !isAdminMode();
}

function renderAll() {
  renderAdminStatus();
  renderPeople();
  renderCustomHolidays();
  renderAssignments();
  renderReportRepository();
  updateSaveButton();
}

function showMessage(message) {
  dom.statusMessage.textContent =
    message;

  dom.statusMessage.classList.add(
    "visible"
  );

  clearTimeout(
    showMessage.timeout
  );

  showMessage.timeout =
    setTimeout(
      () => {
        dom.statusMessage
          .classList
          .remove(
            "visible"
          );
      },
      3000
    );
}

function bindEvents() {
  dom.saveChangesButton.addEventListener(
    "click",
    async () => {
      await savePendingChanges();
    }
  );

  document
    .getElementById(
      "previousButton"
    )
    .addEventListener(
      "click",
      () => {
        viewOffsetDays -= 7;

        renderAssignments();
      }
    );

  document
    .getElementById(
      "todayButton"
    )
    .addEventListener(
      "click",
      () => {
        viewOffsetDays = 0;

        renderAssignments();
      }
    );

  document
    .getElementById(
      "nextButton"
    )
    .addEventListener(
      "click",
      () => {
        viewOffsetDays += 7;

        renderAssignments();
      }
    );

  document
    .getElementById(
      "addPersonButton"
    )
    .addEventListener(
      "click",
      () => {
        if (!isAdminMode()) {
          return;
        }

        const newPerson = {
          id:
            createId(),

          name:
            "Nueva persona",

          vacationStart:
            "",

          vacationEnd:
            ""
        };

        state.people.push(
          newPerson
        );

        markStateAsChanged(
          "Nueva persona agregada al equipo"
        );
      }
    );

  document
    .getElementById(
      "addCustomHolidayButton"
    )
    .addEventListener(
      "click",
      () => {
        if (!isAdminMode()) {
          return;
        }

        const input =
          document.getElementById(
            "customHolidayInput"
          );

        const dateString =
          input.value;

        if (!dateString) {
          showMessage(
            "Selecciona una fecha."
          );

          return;
        }

        if (
          state.customHolidays.includes(
            dateString
          )
        ) {
          showMessage(
            "La fecha ya está agregada."
          );

          return;
        }

        state.customHolidays.push(
          dateString
        );

        state.customHolidays.sort();

        input.value = "";

        markStateAsChanged(
          `Día no laboral agregado: ${dateString}`
        );
      }
    );

  document
    .getElementById(
      "copyButton"
    )
    .addEventListener(
      "click",
      async () => {
        try {
          await navigator
            .clipboard
            .writeText(
              dom.reportPreview
                .textContent
            );
        } catch {
          const textarea =
            document.createElement(
              "textarea"
            );

          textarea.value =
            dom.reportPreview
              .textContent;

          document.body.appendChild(
            textarea
          );

          textarea.select();

          document.execCommand(
            "copy"
          );

          textarea.remove();
        }

        showMessage(
          "Reporte copiado."
        );
      }
    );

  document
    .getElementById(
      "downloadReportButton"
    )
    .addEventListener(
      "click",
      () => {
        downloadFile(
          `team-report-${getViewDateString()}.txt`,
          dom.reportPreview
            .textContent
        );
      }
    );

  document
    .getElementById(
      "exportDataButton"
    )
    .addEventListener(
      "click",
      () => {
        exportRepositoryBackup(
          state,
          reportRepository
        );
      }
    );

  window.addEventListener(
    "beforeunload",
    event => {
      if (!hasUnsavedChanges) {
        return;
      }

      event.preventDefault();

      event.returnValue =
        "";
    }
  );
}

async function initialize() {
  bindDom();

  try {
    const repositoryData =
      await loadRepositoryData();

    state =
      repositoryData.state;

    reportRepository =
      repositoryData
        .reportRepository;
  } catch (error) {
    console.error(error);

    const fallback =
      loadLocalFallback();

    if (!fallback) {
      alert(
        "No se pudieron cargar los JSON. Abre el proyecto usando start-admin.bat."
      );

      return;
    }

    state =
      fallback;

    reportRepository = {
      lastUpdated:
        null,

      versions:
        [],

      reports:
        []
    };
  }

  normalizeState();

  processRotationsUntil(
    state,
    getTodayString(),
    true
  );

  /*
    Este snapshot representa el estado
    realmente guardado al iniciar.
  */
  lastSavedStateSnapshot =
    getComparableStateSnapshot();

  hasUnsavedChanges =
    false;

  pendingChangeReasons =
    [];

  saveLocalFallback(
    state
  );

  bindEvents();

  renderAll();
}

document.addEventListener(
  "DOMContentLoaded",
  initialize
);