export async function loadRepositoryData() {
  const [
    stateResponse,
    reportsResponse
  ] = await Promise.all([
    fetch(
      "./data/state.json",
      {
        cache: "no-store"
      }
    ),

    fetch(
      "./data/reports.json",
      {
        cache: "no-store"
      }
    )
  ]);

  if (!stateResponse.ok) {
    throw new Error(
      "No fue posible cargar data/state.json."
    );
  }

  if (!reportsResponse.ok) {
    throw new Error(
      "No fue posible cargar data/reports.json."
    );
  }

  const state =
    await stateResponse.json();

  const reportRepository =
    await reportsResponse.json();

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

  return {
    state,
    reportRepository
  };
}

export function isAdminMode() {
  return (
    window.location.hostname ===
      "localhost" ||
    window.location.hostname ===
      "127.0.0.1"
  );
}

/*
  Guarda el estado actual y manda el motivo
  del cambio al servidor local.

  El servidor actualizará:
  - data/state.json
  - data/reports.json > versions
*/
export async function saveStateToRepository(
  state,
  reason = "Cambio manual"
) {
  const response =
    await fetch(
      "/api/state",
      {
        method: "POST",

        headers: {
          "Content-Type":
            "application/json"
        },

        body:
          JSON.stringify({
            state,
            reason
          })
      }
    );

  if (!response.ok) {
    let message =
      "No fue posible guardar el estado.";

    try {
      const errorData =
        await response.json();

      if (errorData.message) {
        message =
          errorData.message;
      }
    } catch {
      // Mantiene el mensaje original.
    }

    throw new Error(message);
  }

  return response.json();
}

/*
  Respaldo local del navegador.

  Se utiliza como fallback si state.json
  no puede cargarse o escribirse.
*/
export function saveLocalFallback(
  state
) {
  localStorage.setItem(
    "teamRotationFallback",
    JSON.stringify(state)
  );
}

export function loadLocalFallback() {
  const saved =
    localStorage.getItem(
      "teamRotationFallback"
    );

  if (!saved) {
    return null;
  }

  try {
    return JSON.parse(saved);
  } catch {
    return null;
  }
}