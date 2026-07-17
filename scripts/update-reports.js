import fs from "node:fs/promises";
import path from "node:path";

import {
  fileURLToPath
} from "node:url";

import {
  execFileSync
} from "node:child_process";

import {
  CONFIG
} from "../js/config.js";

import {
  addDays,
  getTodayString,
  parseDate
} from "../js/utils.js";

import {
  rebuildStateUntil,
  recalculateStateUntil
} from "../js/rotation.js";

import {
  createReportSnapshot
} from "../js/reports.js";

/*
  Obtener rutas absolutas del proyecto.
*/

const currentFile =
  fileURLToPath(
    import.meta.url
  );

const scriptsDirectory =
  path.dirname(
    currentFile
  );

const rootDirectory =
  path.resolve(
    scriptsDirectory,
    ".."
  );

const statePath =
  path.join(
    rootDirectory,
    "data",
    "state.json"
  );

const reportsPath =
  path.join(
    rootDirectory,
    "data",
    "reports.json"
  );

/*
  Helpers para leer y escribir JSON.
*/

async function readJson(
  filePath
) {
  const content =
    await fs.readFile(
      filePath,
      "utf8"
    );

  return JSON.parse(
    content
  );
}

async function readJsonOrDefault(
  filePath,
  defaultValue
) {
  try {
    return await readJson(
      filePath
    );
  } catch {
    return defaultValue;
  }
}

async function writeJson(
  filePath,
  value
) {
  await fs.writeFile(
    filePath,

    JSON.stringify(
      value,
      null,
      2
    ) + "\n",

    "utf8"
  );
}

/*
  Compatibilidad con dos estructuras:

  Opción correcta:
  {
    "people": []
  }

  Backup exportado:
  {
    "state": {
      "people": []
    }
  }
*/

function normalizeSourceState(
  rawState
) {
  const possibleState =
    rawState?.state &&
    typeof rawState.state ===
      "object"
      ? rawState.state
      : rawState;

  if (
    !possibleState ||
    typeof possibleState !==
      "object"
  ) {
    throw new Error(
      "data/state.json no contiene un objeto válido."
    );
  }

  if (
    !Array.isArray(
      possibleState.people
    )
  ) {
    throw new Error(
      "data/state.json no contiene una propiedad people válida."
    );
  }

  possibleState.customHolidays =
    Array.isArray(
      possibleState.customHolidays
    )
      ? possibleState.customHolidays
      : [];

  possibleState.history =
    Array.isArray(
      possibleState.history
    )
      ? possibleState.history
      : [];

  possibleState.people =
    possibleState.people.map(
      (
        person,
        index
      ) => ({
        id:
          person.id ||
          `person-${index + 1}`,

        name:
          person.name ||
          `Persona ${index + 1}`,

        vacationStart:
          person.vacationStart ||
          "",

        vacationEnd:
          person.vacationEnd ||
          ""
      })
    );

  return possibleState;
}

/*
  Normalizar reports.json.
*/

function normalizeRepository(
  repository
) {
  const safeRepository =
    repository &&
    typeof repository ===
      "object"
      ? repository
      : {};

  safeRepository.lastUpdated =
    safeRepository.lastUpdated ||
    null;

  safeRepository.versions =
    Array.isArray(
      safeRepository.versions
    )
      ? safeRepository.versions
      : [];

  safeRepository.reports =
    Array.isArray(
      safeRepository.reports
    )
      ? safeRepository.reports
      : [];

  return safeRepository;
}

/*
  Validar fecha inicial de reportes.
*/

function validateReportStartDate() {
  if (
    !CONFIG.reportStartDate
  ) {
    throw new Error(
      "CONFIG.reportStartDate no está configurado."
    );
  }

  const date =
    parseDate(
      CONFIG.reportStartDate
    );

  if (
    Number.isNaN(
      date.getTime()
    )
  ) {
    throw new Error(
      "CONFIG.reportStartDate no tiene un formato válido."
    );
  }
}

/*
  Procesamiento principal.
*/

async function updateReports() {
  console.log("");
  console.log(
    "========================================="
  );
  console.log(
    "Team Rotation Manager - Update Reports"
  );
  console.log(
    "========================================="
  );
  console.log("");

  validateReportStartDate();

  const rawState =
    await readJson(
      statePath
    );

  const sourceState =
    normalizeSourceState(
      rawState
    );

  const rawRepository =
    await readJsonOrDefault(
      reportsPath,
      {
        lastUpdated: null,
        versions: [],
        reports: []
      }
    );

  const repository =
    normalizeRepository(
      rawRepository
    );

  const today =
    getTodayString();

  const existingReportDates =
    new Set(
      repository.reports
        .map(
          report =>
            report.reportDate
        )
        .filter(Boolean)
    );

  let friday =
    CONFIG.reportStartDate;

  let newReports =
    0;

  /*
    Generar todos los viernes faltantes
    desde reportStartDate hasta hoy.
  */

  while (
    parseDate(friday) <=
    parseDate(today)
  ) {
    if (
      !existingReportDates.has(
        friday
      )
    ) {
      /*
        Se reconstruye el estado exactamente
        hasta ese viernes.
      */

      const fridayState =
        rebuildStateUntil(
          sourceState,
          friday
        );

      const report =
        createReportSnapshot(
          fridayState,
          friday
        );

      repository.reports.push(
        report
      );

      existingReportDates.add(
        friday
      );

      newReports++;

      console.log(
        `[REPORT] Creado: ${friday}`
      );
    } else {
      console.log(
        `[REPORT] Ya existe: ${friday}`
      );
    }

    friday =
      addDays(
        friday,
        7
      );
  }

  /*
    Ordenar reportes del más reciente
    al más antiguo.
  */

  repository.reports.sort(
    (
      first,
      second
    ) =>
      parseDate(
        second.reportDate
      ) -
      parseDate(
        first.reportDate
      )
  );

  /*
    Recalcular el estado actual hasta hoy.
  */

  recalculateStateUntil(
    sourceState,
    today
  );

  sourceState.logicVersion =
    CONFIG.logicVersion;

  repository.lastUpdated =
    new Date()
      .toISOString();

  /*
    Guardar ambos archivos.
  */

  await writeJson(
    statePath,
    sourceState
  );

  await writeJson(
    reportsPath,
    repository
  );

  console.log("");
  console.log(
    `Reportes nuevos: ${newReports}`
  );

  console.log(
    `Total de reportes: ${repository.reports.length}`
  );

  console.log(
    `Versiones internas: ${repository.versions.length}`
  );

  console.log(
    `Estado actualizado hasta: ${today}`
  );

  console.log("");
  console.log(
    "Archivos actualizados:"
  );

  console.log(
    "- data/state.json"
  );

  console.log(
    "- data/reports.json"
  );

  /*
    Sincronización opcional con Git.
  */

  if (
    process.argv.includes(
      "--git"
    )
  ) {
    synchronizeWithGit(
      today
    );
  }
}

/*
  Git add, commit y push.
*/

function synchronizeWithGit(
  today
) {
  console.log("");
  console.log(
    "Sincronizando con Git..."
  );

  try {
    execFileSync(
      "git",
      [
        "add",
        "data/state.json",
        "data/reports.json"
      ],
      {
        cwd:
          rootDirectory,

        stdio:
          "inherit"
      }
    );

    const status =
      execFileSync(
        "git",
        [
          "status",
          "--porcelain",
          "data"
        ],
        {
          cwd:
            rootDirectory,

          encoding:
            "utf8"
        }
      );

    if (
      !status.trim()
    ) {
      console.log(
        "No hay cambios nuevos para subir."
      );

      return;
    }

    execFileSync(
      "git",
      [
        "commit",
        "-m",
        `Update rotation data ${today}`
      ],
      {
        cwd:
          rootDirectory,

        stdio:
          "inherit"
      }
    );

    execFileSync(
      "git",
      [
        "push"
      ],
      {
        cwd:
          rootDirectory,

        stdio:
          "inherit"
      }
    );

    console.log(
      "Cambios subidos correctamente."
    );
  } catch (error) {
    console.error("");
    console.error(
      "No fue posible sincronizar con Git."
    );

    console.error(
      error.message
    );

    process.exitCode =
      1;
  }
}

/*
  Ejecutar y capturar errores.
*/

try {
  await updateReports();
} catch (error) {
  console.error("");
  console.error(
    "========================================="
  );

  console.error(
    "ERROR ACTUALIZANDO REPORTES"
  );

  console.error(
    "========================================="
  );

  console.error("");

  console.error(
    error.message
  );

  console.error("");

  console.error(
    error.stack
  );

  process.exitCode =
    1;
}