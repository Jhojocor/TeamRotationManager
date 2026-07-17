import {
  formatDate,
  formatShortDate,
  addDays
} from "./utils.js";

import {
  getCurrentAssignments,
  getTaskPeriod,
  isPersonOnVacation
} from "./rotation.js";

export function generateReportText(
  state,
  reportDate,
  assignments =
    getCurrentAssignments(state)
) {
  const lines = [
    "📋 Reporte semanal del equipo",
    `📅 ${formatDate(reportDate)}`,
    ""
  ];

  assignments.forEach(
    assignment => {
      let line =
        `• ${assignment.name}: ` +
        assignment.person;

      if (
        assignment.currentWasPending
      ) {
        line +=
          " (turno pendiente recuperado)";
      }

      lines.push(line);

      if (
        assignment.lastProcessedDate
      ) {
        const period =
          getTaskPeriod(
            assignment,
            assignment.lastProcessedDate,
            state
          );

        lines.push(
          `  Periodo: ${formatShortDate(
            period.startDate
          )} al ${formatShortDate(
            period.endDate
          )}`
        );

        lines.push(
          `  Entrega hábil: ${formatShortDate(
            period.deliveryDate
          )}`
        );
      }
    }
  );

  const absentPeople =
    state.people.filter(
      person =>
        person.name.trim() &&
        isPersonOnVacation(
          person,
          reportDate
        )
    );

  if (absentPeople.length) {
    lines.push(
      "",
      "🏖️ Ausentes por vacaciones:"
    );

    absentPeople.forEach(
      person => {
        lines.push(
          `• ${person.name} — regresa el ` +
          formatShortDate(
            addDays(
              person.vacationEnd,
              1
            )
          )
        );
      }
    );
  }

  const pendingAssignments =
    assignments.filter(
      assignment =>
        assignment.pendingPeople.length
    );

  if (pendingAssignments.length) {
    lines.push(
      "",
      "⏳ Turnos pendientes:"
    );

    pendingAssignments.forEach(
      assignment => {
        lines.push(
          `• ${assignment.name}: ` +
          assignment.pendingPeople
            .map(
              person =>
                person.name
            )
            .join(", ")
        );
      }
    );
  }

  return lines.join("\n");
}

export function createReportSnapshot(
  state,
  reportDate
) {
  const assignments =
    getCurrentAssignments(state);

  return {
    id:
      `weekly-report-${reportDate}`,

    reportDate,

    createdAt:
      new Date().toISOString(),

    assignments:
      assignments.map(
        assignment => {
          const period =
            assignment.lastProcessedDate
              ? getTaskPeriod(
                  assignment,
                  assignment.lastProcessedDate,
                  state
                )
              : null;

          return {
            taskId:
              assignment.id,

            taskName:
              assignment.name,

            personId:
              assignment.personId,

            personName:
              assignment.person,

            rotationDate:
              assignment.lastProcessedDate,

            periodStart:
              period?.startDate ||
              null,

            periodEnd:
              period?.endDate ||
              null,

            deliveryDate:
              period?.deliveryDate ||
              null,

            wasPending:
              assignment
                .currentWasPending,

            pendingPeople:
              assignment.pendingPeople
                .map(
                  person => ({
                    id:
                      person.id,

                    name:
                      person.name
                  })
                )
          };
        }
      ),

    absentPeople:
      state.people
        .filter(
          person =>
            person.name.trim() &&
            isPersonOnVacation(
              person,
              reportDate
            )
        )
        .map(
          person => ({
            id:
              person.id,

            name:
              person.name,

            vacationStart:
              person.vacationStart,

            vacationEnd:
              person.vacationEnd
          })
        ),

    reportText:
      generateReportText(
        state,
        reportDate,
        assignments
      )
  };
}

export function downloadFile(
  filename,
  content,
  mimeType =
    "text/plain;charset=utf-8"
) {
  const blob = new Blob(
    [content],
    {
      type: mimeType
    }
  );

  const url =
    URL.createObjectURL(blob);

  const link =
    document.createElement("a");

  link.href = url;
  link.download = filename;

  document.body.appendChild(link);

  link.click();
  link.remove();

  URL.revokeObjectURL(url);
}

export function exportRepositoryBackup(
  state,
  reportRepository
) {
  const payload = {
    application:
      "Team Rotation Manager",

    exportedAt:
      new Date().toISOString(),

    state,

    reportRepository
  };

  downloadFile(
    `team-rotation-backup-${new Date()
      .toISOString()
      .slice(0, 10)}.json`,

    JSON.stringify(
      payload,
      null,
      2
    ),

    "application/json;charset=utf-8"
  );
}