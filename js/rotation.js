
import { CONFIG } from "./config.js";

import {
  addDays,
  parseDate,
  positiveModulo,
  formatShortDate,
  clone
} from "./utils.js";

import {
  isBusinessDay,
  getNextBusinessDay,
  getPreviousBusinessDay,
  countBusinessDays
} from "./holidays.js";


/* =========================================
   1. ESTADO INICIAL DE LAS ROTACIONES
========================================= */

export function createTaskState(people = []) {
  const safePeople = Array.isArray(people)
    ? people
    : [];

  const taskState = {};

  CONFIG.tasks.forEach(task => {
    taskState[task.id] = {
      nextIndex:
        task.initialOffset %
        Math.max(safePeople.length, 1),

      pendingPersonIds: [],

      currentPersonId: null,

      lastProcessedDate: null,

      currentWasPending: false
    };
  });

  return taskState;
}


/* =========================================
   2. VALIDACIÓN DE VACACIONES
========================================= */

export function hasCompleteVacation(person) {
  return Boolean(
    person?.vacationStart &&
    person?.vacationEnd
  );
}

export function hasIncompleteVacation(person) {
  return Boolean(
    (
      person?.vacationStart &&
      !person?.vacationEnd
    ) ||
    (
      !person?.vacationStart &&
      person?.vacationEnd
    )
  );
}

export function hasInvalidVacation(person) {
  if (!hasCompleteVacation(person)) {
    return false;
  }

  const start = parseDate(person.vacationStart);
  const end = parseDate(person.vacationEnd);

  return (
    Number.isNaN(start.getTime()) ||
    Number.isNaN(end.getTime()) ||
    end < start
  );
}

export function isPersonOnVacation(
  person,
  dateString
) {
  if (
    !person ||
    !hasCompleteVacation(person) ||
    hasInvalidVacation(person)
  ) {
    return false;
  }

  const date = parseDate(dateString);

  const start = parseDate(
    person.vacationStart
  );

  const end = parseDate(
    person.vacationEnd
  );

  return date >= start && date <= end;
}


/* =========================================
   3. BUSCAR PERSONAS
========================================= */

export function getPersonById(
  state,
  personId
) {
  return state.people.find(
    person => person.id === personId
  );
}


/* =========================================
   4. PERIODOS DE ROTACIÓN
========================================= */

export function getTaskPeriod(
  task,
  rotationDate,
  state
) {
  const endDate = addDays(
    rotationDate,
    task.frequencyDays - 1
  );

  const totalBusinessDays =
    countBusinessDays(
      rotationDate,
      endDate,
      state
    );

  const deliveryDate =
    totalBusinessDays === 0
      ? null
      : task.id === "ba"
        ? getNextBusinessDay(
            rotationDate,
            state
          )
        : getPreviousBusinessDay(
            endDate,
            state
          );

  return {
    startDate: rotationDate,
    endDate,
    deliveryDate
  };
}


/* =========================================
   5. CONTAR DÍAS HÁBILES DISPONIBLES
========================================= */

export function countAvailableBusinessDays(
  person,
  startDate,
  endDate,
  state
) {
  let count = 0;
  let currentDate = startDate;

  while (
    parseDate(currentDate) <=
    parseDate(endDate)
  ) {
    const businessDay =
      isBusinessDay(
        currentDate,
        state
      );

    const onVacation =
      isPersonOnVacation(
        person,
        currentDate
      );

    if (businessDay && !onVacation) {
      count++;
    }

    currentDate = addDays(
      currentDate,
      1
    );
  }

  return count;
}


/* =========================================
   6. CALCULAR DISPONIBILIDAD

   BA: 100 % de días hábiles.

   Otras tareas: 50 % de días hábiles
   y disponibilidad el día de entrega.
========================================= */

export function getEligibilityDetails(
  person,
  task,
  rotationDate,
  state
) {
  const period = getTaskPeriod(
    task,
    rotationDate,
    state
  );

  const totalBusinessDays =
    countBusinessDays(
      period.startDate,
      period.endDate,
      state
    );

  const requiredPercentage =
    task.id === "ba" ? 100 : 50;

  const minimumRequired =
    Math.ceil(
      totalBusinessDays *
      requiredPercentage / 100
    );

  if (
    !person ||
    !String(person.name || "").trim()
  ) {
    return {
      eligible: false,
      totalBusinessDays,
      availableBusinessDays: 0,
      minimumRequired,
      availabilityPercentage: 0,
      availableOnDelivery: false,
      text: "Persona no disponible."
    };
  }

  if (
    hasIncompleteVacation(person) ||
    hasInvalidVacation(person)
  ) {
    return {
      eligible: false,
      totalBusinessDays,
      availableBusinessDays: 0,
      minimumRequired,
      availabilityPercentage: 0,
      availableOnDelivery: false,
      text: "Las fechas de vacaciones son inválidas o incompletas."
    };
  }

  const availableBusinessDays =
    countAvailableBusinessDays(
      person,
      period.startDate,
      period.endDate,
      state
    );

  const unavailableBusinessDays =
    totalBusinessDays -
    availableBusinessDays;

  const availabilityPercentage =
    totalBusinessDays > 0
      ? Math.round(
          availableBusinessDays /
          totalBusinessDays * 100
        )
      : 0;

  const availableOnDelivery =
    Boolean(period.deliveryDate) &&
    !isPersonOnVacation(
      person,
      period.deliveryDate
    );

  /*
    Si todo el periodo es no laboral,
    no asignamos responsable.
  */

  if (totalBusinessDays === 0) {
    return {
      eligible: false,
      totalBusinessDays,
      availableBusinessDays,
      unavailableBusinessDays,
      minimumRequired,
      availabilityPercentage,
      availableOnDelivery,
      text: "El periodo no contiene días hábiles."
    };
  }

  /*
    REGLA ESPECIAL PARA BA.

    Debe estar disponible durante
    todos los días hábiles de la semana.
  */

  if (task.id === "ba") {
    const eligible =
      availableBusinessDays ===
      totalBusinessDays;

    const text = eligible
      ? `${availableBusinessDays} de ` +
        `${totalBusinessDays} días hábiles disponibles. ` +
        `Cumple el 100 % requerido para BA.`
      : `${availableBusinessDays} de ` +
        `${totalBusinessDays} días hábiles disponibles. ` +
        `BA requiere el 100 %. ` +
        `Días de ausencia: ${unavailableBusinessDays}.`;

    return {
      eligible,
      totalBusinessDays,
      availableBusinessDays,
      unavailableBusinessDays,
      minimumRequired,
      availabilityPercentage,
      availableOnDelivery,
      text
    };
  }

  /*
    REGLA PARA TAREAS QUINCENALES.
  */

  const meetsMinimumAvailability =
    availableBusinessDays >=
    minimumRequired;

  const eligible =
    meetsMinimumAvailability &&
    availableOnDelivery;

  let text =
    `${availableBusinessDays} de ` +
    `${totalBusinessDays} días hábiles disponibles ` +
    `(${availabilityPercentage} %). ` +
    `Mínimo requerido: ${minimumRequired}. `;

  if (!meetsMinimumAvailability) {
    text +=
      "No cumple la disponibilidad mínima. ";
  }

  if (availableOnDelivery) {
    text +=
      `Disponible para la entrega del ` +
      `${formatShortDate(period.deliveryDate)}.`;
  } else {
    text +=
      `No disponible para la entrega del ` +
      `${formatShortDate(period.deliveryDate)}.`;
  }

  return {
    eligible,
    totalBusinessDays,
    availableBusinessDays,
    unavailableBusinessDays,
    minimumRequired,
    availabilityPercentage,
    availableOnDelivery,
    text
  };
}


/* =========================================
   7. VALIDAR SI UNA PERSONA PUEDE
      REALIZAR UNA TAREA
========================================= */

export function isPersonEligibleForTask(
  person,
  task,
  rotationDate,
  state
) {
  return getEligibilityDetails(
    person,
    task,
    rotationDate,
    state
  ).eligible;
}


/* =========================================
   8. SINCRONIZAR ESTADO DE LAS TAREAS
========================================= */

export function synchronizeTaskState(state) {
  if (
    !state ||
    !Array.isArray(state.people)
  ) {
    throw new Error(
      "El estado no contiene una lista válida de personas."
    );
  }

  if (!Array.isArray(state.customHolidays)) {
    state.customHolidays = [];
  }

  if (
    !state.taskState ||
    typeof state.taskState !== "object"
  ) {
    state.taskState =
      createTaskState(state.people);
  }

  const validIds = new Set(
    state.people.map(person => person.id)
  );

  CONFIG.tasks.forEach(task => {
    if (!state.taskState[task.id]) {
      state.taskState[task.id] = {
        nextIndex:
          task.initialOffset %
          Math.max(state.people.length, 1),

        pendingPersonIds: [],

        currentPersonId: null,

        lastProcessedDate: null,

        currentWasPending: false
      };
    }

    const taskData =
      state.taskState[task.id];

    taskData.pendingPersonIds =
      Array.isArray(taskData.pendingPersonIds)
        ? [...new Set(
            taskData.pendingPersonIds
          )].filter(
            personId => validIds.has(personId)
          )
        : [];

    if (
      taskData.currentPersonId &&
      !validIds.has(taskData.currentPersonId)
    ) {
      taskData.currentPersonId = null;
    }

    taskData.nextIndex =
      state.people.length > 0
        ? positiveModulo(
            Math.trunc(
              Number(taskData.nextIndex) || 0
            ),
            state.people.length
          )
        : 0;

    taskData.currentWasPending =
      Boolean(taskData.currentWasPending);

    taskData.lastProcessedDate =
      taskData.lastProcessedDate || null;
  });

  return state;
}


/* =========================================
   9. ADMINISTRAR TURNOS PENDIENTES
========================================= */

function addPendingPerson(
  taskData,
  personId
) {
  if (
    !taskData.pendingPersonIds.includes(
      personId
    )
  ) {
    taskData.pendingPersonIds.push(
      personId
    );
  }
}

function findAvailablePendingPerson(
  state,
  task,
  taskData,
  rotationDate
) {
  const pendingIndex =
    taskData.pendingPersonIds.findIndex(
      personId => {
        const person = getPersonById(
          state,
          personId
        );

        return isPersonEligibleForTask(
          person,
          task,
          rotationDate,
          state
        );
      }
    );

  if (pendingIndex === -1) {
    return null;
  }

  const personId =
    taskData.pendingPersonIds[
      pendingIndex
    ];

  taskData.pendingPersonIds.splice(
    pendingIndex,
    1
  );

  return personId;
}


/* =========================================
   10. ASIGNAR SIGUIENTE RESPONSABLE
========================================= */

function assignNextPerson(
  state,
  task,
  rotationDate
) {
  const taskData =
    state.taskState[task.id];

  const peopleCount =
    state.people.length;

  taskData.currentWasPending = false;

  if (peopleCount === 0) {
    taskData.currentPersonId = null;
    return null;
  }

  const period = getTaskPeriod(
    task,
    rotationDate,
    state
  );

  /*
    Una semana o sprint sin días hábiles
    no consume ningún turno.
  */

  if (!period.deliveryDate) {
    taskData.currentPersonId = null;
    return null;
  }

  /*
    PRIORIDAD 1:

    Recuperar un turno pendiente.

    No avanzamos nextIndex porque
    la persona que cubrió anteriormente
    ya consumió su turno.
  */

  const pendingPersonId =
    findAvailablePendingPerson(
      state,
      task,
      taskData,
      rotationDate
    );

  if (pendingPersonId) {
    taskData.currentPersonId =
      pendingPersonId;

    taskData.currentWasPending = true;

    return pendingPersonId;
  }

  /*
    PRIORIDAD 2:

    Continuar el orden normal.
  */

  const startingIndex =
    positiveModulo(
      taskData.nextIndex,
      peopleCount
    );

  for (
    let offset = 0;
    offset < peopleCount;
    offset++
  ) {
    const currentIndex =
      positiveModulo(
        startingIndex + offset,
        peopleCount
      );

    const person =
      state.people[currentIndex];

    if (
      !person ||
      !String(person.name || "").trim()
    ) {
      continue;
    }

    const eligible =
      isPersonEligibleForTask(
        person,
        task,
        rotationDate,
        state
      );

    /*
      Si no está disponible,
      conserva un turno pendiente.
    */

    if (!eligible) {
      addPendingPerson(
        taskData,
        person.id
      );

      continue;
    }

    /*
      La persona que cubre consume
      su turno normalmente.

      La próxima rotación continuará
      después de esta persona.
    */

    taskData.currentPersonId =
      person.id;

    taskData.currentWasPending = false;

    taskData.nextIndex =
      positiveModulo(
        currentIndex + 1,
        peopleCount
      );

    return person.id;
  }

  /*
    Nadie cumple las condiciones.
  */

  taskData.currentPersonId = null;
  taskData.currentWasPending = false;

  return null;
}


/* =========================================
   11. HISTORIAL DE ROTACIONES
========================================= */

function addHistoryEntry(
  state,
  task,
  personId,
  rotationDate,
  wasPending
) {
  if (!Array.isArray(state.history)) {
    state.history = [];
  }

  const exists = state.history.some(
    item =>
      item.taskId === task.id &&
      item.rotationDate === rotationDate
  );

  if (exists) {
    return;
  }

  const person = getPersonById(
    state,
    personId
  );

  const personName =
    person?.name?.trim() ||
    "Sin responsable";

  const period = getTaskPeriod(
    task,
    rotationDate,
    state
  );

  const eligibility = person
    ? getEligibilityDetails(
        person,
        task,
        rotationDate,
        state
      )
    : null;

  state.history.unshift({
    /*
      ID determinista para evitar cambios
      artificiales al recalcular el estado.
    */

    id: `${task.id}-${rotationDate}`,

    taskId: task.id,

    taskName: task.name,

    assignedPersonId: personId,

    assignedPersonName: personName,

    rotationDate,

    periodEnd: period.endDate,

    deliveryDate: period.deliveryDate,

    wasPending,

    availabilityPercentage:
      eligibility?.availabilityPercentage ?? null,

    availableBusinessDays:
      eligibility?.availableBusinessDays ?? null,

    totalBusinessDays:
      eligibility?.totalBusinessDays ?? null,

    pendingPersonIds: [
      ...state.taskState[task.id].pendingPersonIds
    ],

    summary:
      `${task.name}: ${personName}` +
      (
        wasPending
          ? " · Turno pendiente recuperado"
          : ""
      )
  });

  state.history.sort(
    (first, second) =>
      second.rotationDate.localeCompare(
        first.rotationDate
      ) ||
      first.taskId.localeCompare(
        second.taskId
      )
  );
}


/* =========================================
   12. PROCESAR ROTACIONES HASTA UNA FECHA
========================================= */

export function processRotationsUntil(
  state,
  targetDateString,
  recordHistory = true
) {
  synchronizeTaskState(state);

  if (
    !targetDateString ||
    Number.isNaN(
      parseDate(targetDateString).getTime()
    )
  ) {
    throw new Error(
      "La fecha objetivo de rotación no es válida."
    );
  }

  CONFIG.tasks.forEach(task => {
    const taskData =
      state.taskState[task.id];

    let nextRotationDate =
      taskData.lastProcessedDate
        ? addDays(
            taskData.lastProcessedDate,
            task.frequencyDays
          )
        : task.baseDate;

    while (
      parseDate(nextRotationDate) <=
      parseDate(targetDateString)
    ) {
      const assignedPersonId =
        assignNextPerson(
          state,
          task,
          nextRotationDate
        );

      taskData.lastProcessedDate =
        nextRotationDate;

      if (recordHistory) {
        addHistoryEntry(
          state,
          task,
          assignedPersonId,
          nextRotationDate,
          taskData.currentWasPending
        );
      }

      nextRotationDate = addDays(
        nextRotationDate,
        task.frequencyDays
      );
    }
  });

  return state;
}


/* =========================================
   13. RECONSTRUIR ESTADO PARA SIMULACIONES
       Y REPORTES HISTÓRICOS
========================================= */

export function rebuildStateUntil(
  sourceState,
  targetDateString
) {
  if (
    !sourceState ||
    typeof sourceState !== "object"
  ) {
    throw new Error(
      "No se recibió un estado fuente válido."
    );
  }

  const rebuiltState =
    clone(sourceState);

  if (!Array.isArray(rebuiltState.people)) {
    throw new Error(
      "El estado fuente no contiene personas válidas."
    );
  }

  if (
    !Array.isArray(
      rebuiltState.customHolidays
    )
  ) {
    rebuiltState.customHolidays = [];
  }

  rebuiltState.taskState =
    createTaskState(
      rebuiltState.people
    );

  rebuiltState.history = [];

  processRotationsUntil(
    rebuiltState,
    targetDateString,
    true
  );

  return rebuiltState;
}


/* =========================================
   14. RECALCULAR ESTADO ACTUAL
========================================= */

export function recalculateStateUntil(
  state,
  targetDateString
) {
  if (
    !state ||
    typeof state !== "object"
  ) {
    throw new Error(
      "No se recibió un estado válido."
    );
  }

  if (!Array.isArray(state.people)) {
    throw new Error(
      "El estado no contiene una lista válida de personas."
    );
  }

  if (!Array.isArray(state.customHolidays)) {
    state.customHolidays = [];
  }

  state.taskState =
    createTaskState(
      state.people
    );

  state.history = [];

  processRotationsUntil(
    state,
    targetDateString,
    true
  );

  return state;
}


/* =========================================
   15. OBTENER ASIGNACIONES ACTUALES
========================================= */

export function getCurrentAssignments(state) {
  synchronizeTaskState(state);

  return CONFIG.tasks.map(task => {
    const taskData =
      state.taskState[task.id];

    const person = getPersonById(
      state,
      taskData.currentPersonId
    );

    const pendingPeople =
      taskData.pendingPersonIds
        .map(
          personId => getPersonById(
            state,
            personId
          )
        )
        .filter(Boolean);

    return {
      ...task,

      personId:
        person?.id || null,

      person:
        person?.name?.trim() ||
        "Sin responsable",

      lastProcessedDate:
        taskData.lastProcessedDate,

      currentWasPending:
        taskData.currentWasPending,

      pendingPeople
    };
  });
}


/* =========================================
   16. OBTENER ASIGNACIONES HISTÓRICAS
========================================= */

export function getHistoricalAssignments(
  state,
  targetDateString
) {
  const history =
    Array.isArray(state.history)
      ? state.history
      : [];

  return CONFIG.tasks.map(task => {
    const latest = history
      .filter(
        item =>
          item.taskId === task.id &&
          item.rotationDate &&
          parseDate(item.rotationDate) <=
          parseDate(targetDateString)
      )
      .sort(
        (first, second) =>
          parseDate(second.rotationDate) -
          parseDate(first.rotationDate)
      )[0];

    const pendingPeople =
      (latest?.pendingPersonIds || [])
        .map(
          personId => getPersonById(
            state,
            personId
          )
        )
        .filter(Boolean);

    return {
      ...task,

      personId:
        latest?.assignedPersonId || null,

      person:
        latest?.assignedPersonName ||
        "Sin registro histórico",

      lastProcessedDate:
        latest?.rotationDate || null,

      currentWasPending:
        latest?.wasPending || false,

      pendingPeople
    };
  });
}
