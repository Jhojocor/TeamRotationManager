import http from "node:http";
import fs from "node:fs/promises";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const currentFile = fileURLToPath(import.meta.url);
const scriptsDirectory = path.dirname(currentFile);
const rootDirectory = path.resolve(scriptsDirectory, "..");

const port = 5500;

const mimeTypes = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg"
};

function sendJson(response, statusCode, value) {
  response.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store"
  });

  response.end(JSON.stringify(value));
}

async function readJsonOrDefault(filePath, defaultValue) {
  try {
    const content = await fs.readFile(filePath, "utf8");
    return JSON.parse(content);
  } catch {
    return defaultValue;
  }
}

async function writeJson(filePath, value) {
  await fs.writeFile(
    filePath,
    JSON.stringify(value, null, 2) + "\n",
    "utf8"
  );
}

function createComparableState(state) {
  const copy = JSON.parse(JSON.stringify(state));

  delete copy.needsRecalculation;

  return copy;
}

function statesAreEqual(firstState, secondState) {
  if (!firstState || !secondState) {
    return false;
  }

  return (
    JSON.stringify(createComparableState(firstState)) ===
    JSON.stringify(createComparableState(secondState))
  );
}

async function handleSaveState(request, response) {
  let body = "";

  for await (const chunk of request) {
    body += chunk;
  }

  let payload;

  try {
    payload = JSON.parse(body);
  } catch {
    sendJson(response, 400, {
      ok: false,
      message: "El contenido enviado no es un JSON válido."
    });

    return;
  }

  const newState = payload.state;

  const reason = String(
    payload.reason || "Cambio manual"
  ).trim();

  if (!newState || !Array.isArray(newState.people)) {
    sendJson(response, 400, {
      ok: false,
      message: "El estado recibido no es válido."
    });

    return;
  }

  const statePath = path.join(
    rootDirectory,
    "data",
    "state.json"
  );

  const reportsPath = path.join(
    rootDirectory,
    "data",
    "reports.json"
  );

  const previousState = await readJsonOrDefault(
    statePath,
    null
  );

  const stateChanged = !statesAreEqual(
    newState,
    previousState
  );

  if (!stateChanged) {
    sendJson(response, 200, {
      ok: true,
      stateChanged: false,
      versionCreated: false,
      reason,
      message: "No hubo cambios reales."
    });

    console.log("[STATE] No hubo cambios reales.");

    return;
  }

  await writeJson(
    statePath,
    newState
  );

  const repository = await readJsonOrDefault(
    reportsPath,
    {
      lastUpdated: null,
      versions: [],
      reports: []
    }
  );

  repository.versions = Array.isArray(
    repository.versions
  )
    ? repository.versions
    : [];

  repository.reports = Array.isArray(
    repository.reports
  )
    ? repository.reports
    : [];

  const createdAt = new Date().toISOString();

  repository.versions.unshift({
    id: `version-${createdAt}`,
    createdAt,
    reason: reason || "Cambio manual",
    stateSnapshot: JSON.parse(
      JSON.stringify(newState)
    )
  });

  repository.versions =
    repository.versions.slice(0, 500);

  repository.lastUpdated = createdAt;

  await writeJson(
    reportsPath,
    repository
  );

  sendJson(response, 200, {
    ok: true,
    stateChanged: true,
    versionCreated: true,
    createdAt,
    reason,
    totalVersions:
      repository.versions.length
  });

  console.log(`[VERSION] ${reason}`);
}

async function handleStaticFile(request, response) {
  const requestUrl = new URL(
    request.url,
    `http://localhost:${port}`
  );

  let pathname = decodeURIComponent(
    requestUrl.pathname
  );

  if (pathname === "/") {
    pathname = "/index.html";
  }

  const filePath = path.resolve(
    rootDirectory,
    `.${pathname}`
  );

  if (!filePath.startsWith(rootDirectory)) {
    response.writeHead(403, {
      "Content-Type":
        "text/plain; charset=utf-8"
    });

    response.end("Acceso denegado.");

    return;
  }

  const content = await fs.readFile(filePath);

  const extension = path.extname(filePath);

  response.writeHead(200, {
    "Content-Type":
      mimeTypes[extension] ||
      "application/octet-stream",

    "Cache-Control": "no-store"
  });

  response.end(content);
}

const server = http.createServer(
  async (request, response) => {
    try {
      if (
        request.method === "POST" &&
        request.url === "/api/state"
      ) {
        await handleSaveState(
          request,
          response
        );

        return;
      }

      await handleStaticFile(
        request,
        response
      );
    } catch (error) {
      console.error(error);

      if (
        request.url?.startsWith("/api/")
      ) {
        sendJson(response, 500, {
          ok: false,
          message:
            "Ocurrió un error guardando los datos."
        });

        return;
      }

      response.writeHead(404, {
        "Content-Type":
          "text/plain; charset=utf-8"
      });

      response.end(
        "Archivo no encontrado."
      );
    }
  }
);

server.on("error", error => {
  if (error.code === "EADDRINUSE") {
    console.log("");
    console.log(
      `El puerto ${port} ya está en uso.`
    );
    console.log(
      `La aplicación probablemente ya está abierta en http://localhost:${port}`
    );
    console.log("");

    process.exit(0);
  }

  console.error(error);
  process.exit(1);
});

server.listen(port, () => {
  const url =
    `http://localhost:${port}`;

  console.log("");
  console.log(
    "========================================="
  );
  console.log(
    "Team Rotation Manager"
  );
  console.log(
    "========================================="
  );
  console.log("");
  console.log(
    `Servidor activo en ${url}`
  );
  console.log("");
  console.log(
    "Los cambios se guardarán en:"
  );
  console.log(
    "- data/state.json"
  );
  console.log(
    "- data/reports.json > versions"
  );
  console.log("");

  if (process.platform === "win32") {
    spawn(
      "cmd",
      [
        "/c",
        "start",
        "",
        url
      ],
      {
        detached: true,
        stdio: "ignore"
      }
    ).unref();
  }
});