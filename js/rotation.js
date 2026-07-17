import {
  CONFIG
} from "./config.js";

import {
  addDays,
  parseDate,
  positiveModulo,
  createId,
  formatShortDate,
  clone
} from "./utils.js";

import {
  isBusinessDay,
  getNextBusinessDay,
  getPreviousBusinessDay,
  countBusinessDays
} from "./holidays.js";

export function createTaskState(
  people = []
) {
  /*
    Protección por si se envía undefined,
    null u otro valor que no sea un arreglo.
  */
  const safePeople =
    Array.isArray(people)
      ? people
      : [];

  const taskState = {};

  CONFIG.tasks.forEach(
    task => {
      taskState[task.id] = {
        nextIndex:
          task.initialOffset %
          Math.max(
            safePeople.length,
            1
          ),

        pendingPersonIds:
          [],

        currentPersonId:
          null,

        lastProcessedDate:
          null,

        currentWasPending:
          false
      };
    }
  );

  return taskState;
}

export function hasCompleteVacation(
  person
) {
  return Boolean(
    person.vacationStart &&
    person.vacationEnd
  );
}

export function hasIncompleteVacation(
  person
) {
  return Boolean(
    (
      person.vacationStart &&
      !person.vacationEnd
    ) ||
    (
      !person.vacationStart &&
      person.vacationEnd
    )
  );
}

export function hasInvalidVacation(
  person
) {
  if (
    !hasCompleteVacation(person)
  ) {
    return false;
  }

  return (
    parseDate(
      person.vacationEnd
    ) <
    parseDate(
      person.vacationStart
    )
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

  const date =
    parseDate(dateString);

  return (
    date >=
      parseDate(
        person.vacationStart
      ) &&
    date <=
      parseDate(
        person.vacationEnd
      )
  );
}

export function getPersonById(
  state,
  personId
) {
  return state.people.find(
    person =>
      person.id === personId
  );
}

export function getTaskPeriod(
  task,
  rotationDate,
  state
) {
  const endDate =
    addDays(
      rotationDate,
      task.frequencyDays - 1
    );

  return {
    startDate:
      rotationDate,

    endDate,

    deliveryDate:
      task.id === "ba"
        ? getNextBusinessDay(
            rotationDate,
            state
          )
        : getPreviousBusinessDay(
            endDate,
            state
          )
  };
}

export function countAvailableBusinessDays(
  person,
  startDate,
  endDate,
  state
) {
  let count = 0;
  let currentDate =
    startDate;

  while (
    parseDate(currentDate) <=
    parseDate(endDate)
  ) {
    if (
      isBusinessDay(
        currentDate,
        state
      ) &&
      !isPersonOnVacation(
        person,
        currentDate
      )
    ) {
      count++;
    }

    currentDate =
      addDays(
        currentDate,
        1
      );
  }

  return count;
}

export function isPersonEligibleForTask(
  person,
  task,
  rotationDate,
  state
) {
  if (
    !person ||
    !person.name.trim()
  ) {
    return false;
  }

  if (
    hasIncompleteVacation(person) ||
    hasInvalidVacation(person)
  ) {
    return false;
  }

  const period =
    getTaskPeriod(
      task,
      rotationDate,
      state
    );

  if (task.id === "ba") {
    return !isPersonOnVacation(
      person,
      period.deliveryDate
    );
  }

  const totalBusinessDays =
    countBusinessDays(
      period.startDate,
      period.endDate,
      state
    );

  const availableBusinessDays =
    countAvailableBusinessDays(
      person,
      period.startDate,
      period.endDate,
      state
    );

  const minimumRequired =
    Math.ceil(
      totalBusinessDays * 0.5
    );

  const availableOnDelivery =
    !isPersonOnVacation(
      person,
      period.deliveryDate
    );

  return (
    availableBusinessDays >=
      minimumRequired &&
    availableOnDelivery
  );
}

export function getEligibilityDetails(
  person,
  task,
  rotationDate,
  state
) {
  const period =
    getTaskPeriod(
      task,
      rotationDate,
      state
    );

  if (task.id === "ba") {
    const available =
      !isPersonOnVacation(
        person,
        period.deliveryDate
      );

    return {
      eligible:
        available,

      text:
        available
          ? `Disponible el primer día hábil: ${
              formatShortDate(
                period.deliveryDate
              )
            }.`
          : `No disponible el primer día hábil: ${
              formatShortDate(
                period.deliveryDate
              )
            }.`
    };
  }

  const totalBusinessDays =
    countBusinessDays(
      period.startDate,
      period.endDate,
      state
    );

  const availableBusinessDays =
    countAvailableBusinessDays(
      person,
      period.startDate,
      period.endDate,
      state
    );

  const minimumRequired =
    Math.ceil(
      totalBusinessDays * 0.5
    );

  const availableOnDelivery =
    !isPersonOnVacation(
      person,
      period.deliveryDate
    );

  return {
    eligible:
      availableBusinessDays >=
        minimumRequired &&
      availableOnDelivery,

    text:
      `${availableBusinessDays} de ` +
      `${totalBusinessDays} días hábiles disponibles. ` +
      `Mínimo: ${minimumRequired}. ` +
      (
        availableOnDelivery
          ? `Disponible para la entrega del ${
              formatShortDate(
                period.deliveryDate
              )
            }.`
          : `No disponible para la entrega del ${
              formatShortDate(
                period.deliveryDate
              )
            }.`
      )
  };
}

export function synchronizeTaskState(
  state
) {
  if (
    !Array.isArray(state.people)
  ) {
    state.people = [];
  }

  if (!state.taskState) {
    state.taskState =
      createTaskState(
        state.people
      );
  }

  const validIds =
    state.people.map(
      person => person.id
    );

  CONFIG.tasks.forEach(
    task => {
      if (
        !state.taskState[
          task.id
        ]
      ) {
        state.taskState[
          task.id
        ] = {
          nextIndex:
            task.initialOffset %
            Math.max(
              state.people.length,
              1
            ),

          pendingPersonIds: [],

          currentPersonId: null,

          lastProcessedDate: null,

          currentWasPending: false
        };
      }

      const taskData =
        state.taskState[
          task.id
        ];

      taskData.pendingPersonIds =
        Array.isArray(
          taskData.pendingPersonIds
        )
          ? [
              ...new Set(
                taskData.pendingPersonIds
              )
            ].filter(
              personId =>
                validIds.includes(
                  personId
                )
            )
          : [];

      if (
        taskData.currentPersonId &&
        !validIds.includes(
          taskData.currentPersonId
        )
      ) {
        taskData.currentPersonId =
          null;
      }

      taskData.nextIndex =
        state.people.length
          ? positiveModulo(
              Number(
                taskData.nextIndex
              ) || 0,

              state.people.length
            )
          : 0;

      taskData.currentWasPending =
        Boolean(
          taskData.currentWasPending
        );
    }
  );
}

function findAvailablePendingPerson(
  state,
  task,
  taskData,
  rotationDate
) {
  const pendingIndex =
    taskData.pendingPersonIds
      .findIndex(
        personId => {
          const person =
            getPersonById(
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

function assignNextPerson(
  state,
  task,
  rotationDate
) {
  const taskData =
    state.taskState[
      task.id
    ];

  if (!state.people.length) {
    taskData.currentPersonId =
      null;

    taskData.currentWasPending =
      false;

    return null;
  }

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

    taskData.currentWasPending =
      true;

    return pendingPersonId;
  }

  const peopleCount =
    state.people.length;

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
      !person.name.trim()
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

    if (!eligible) {
      if (
        !taskData
          .pendingPersonIds
          .includes(person.id)
      ) {
        taskData
          .pendingPersonIds
          .push(person.id);
      }

      continue;
    }

    taskData.currentPersonId =
      person.id;

    taskData.currentWasPending =
      false;

    taskData.nextIndex =
      positiveModulo(
        currentIndex + 1,
        peopleCount
      );

    return person.id;
  }

  taskData.currentPersonId =
    null;

  taskData.currentWasPending =
    false;

  return null;
}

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

  const exists =
    state.history.some(
      item =>
        item.taskId === task.id &&
        item.rotationDate ===
          rotationDate
    );

  if (exists) {
    return;
  }

  const person =
    getPersonById(
      state,
      personId
    );

  const personName =
    person?.name.trim() ||
    "Sin responsable";

  const period =
    getTaskPeriod(
      task,
      rotationDate,
      state
    );

  state.history.unshift({
    id:
      createId(),

    taskId:
      task.id,

    taskName:
      task.name,

    assignedPersonId:
      personId,

    assignedPersonName:
      personName,

    rotationDate,

    periodEnd:
      period.endDate,

    deliveryDate:
      period.deliveryDate,

    wasPending,

    summary:
      `${task.name}: ${personName}` +
      (
        wasPending
          ? " · Turno pendiente recuperado"
          : ""
      )
  });

  state.history =
    state.history.slice(
      0,
      250
    );
}

export function processRotationsUntil(
  state,
  targetDateString,
  recordHistory = true
) {
  synchronizeTaskState(state);

  CONFIG.tasks.forEach(
    task => {
      const taskData =
        state.taskState[
          task.id
        ];

      let nextRotationDate =
        taskData.lastProcessedDate
          ? addDays(
              taskData.lastProcessedDate,
              task.frequencyDays
            )
          : task.baseDate;

      while (
        parseDate(
          nextRotationDate
        ) <=
        parseDate(
          targetDateString
        )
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
            taskData
              .currentWasPending
          );
        }

        nextRotationDate =
          addDays(
            nextRotationDate,
            task.frequencyDays
          );
      }
    }
  );

  return state;
}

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

  if (
    !Array.isArray(
      rebuiltState.people
    )
  ) {
    rebuiltState.people = [];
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

export function recalculateStateUntil(
  state,
  targetDateString
) {
  if (
    !state ||
    typeof state !== "object"
  ) {
    throw new Error(
      "No se recibió un estado válido para recalcular."
    );
  }

  /*
    Garantiza que people siempre sea una lista.
  */
  if (
    !Array.isArray(state.people)
  ) {
    state.people = [];
  }

  if (
    !Array.isArray(
      state.customHolidays
    )
  ) {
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

export function getCurrentAssignments(
  state
) {
  synchronizeTaskState(state);

  return CONFIG.tasks.map(
    task => {
      const taskData =
        state.taskState[
          task.id
        ];

      const person =
        getPersonById(
          state,
          taskData.currentPersonId
        );

      const pendingPeople =
        taskData.pendingPersonIds
          .map(
            personId =>
              getPersonById(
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
          person?.name.trim() ||
          "Sin responsable",

        lastProcessedDate:
          taskData.lastProcessedDate,

        currentWasPending:
          taskData.currentWasPending,

        pendingPeople
      };
    }
  );
}

export function getHistoricalAssignments(
  state,
  targetDateString
) {
  return CONFIG.tasks.map(
    task => {
      const latest =
        state.history
          .filter(
            item =>
              item.taskId === task.id &&
              item.rotationDate &&
              parseDate(
                item.rotationDate
              ) <=
              parseDate(
                targetDateString
              )
          )
          .sort(
            (first, second) =>
              parseDate(
                second.rotationDate
              ) -
              parseDate(
                first.rotationDate
              )
          )[0];

      return {
        ...task,

        personId:
          latest
            ?.assignedPersonId ||
          null,

        person:
          latest
            ?.assignedPersonName ||
          "Sin registro histórico",

        lastProcessedDate:
          latest
            ?.rotationDate ||
          null,

        currentWasPending:
          latest
            ?.wasPending ||
          false,

        pendingPeople: []
      };
    }
  );
}