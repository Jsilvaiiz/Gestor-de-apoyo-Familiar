import { invoke } from "@tauri-apps/api/tauri";
import { leerFamilias } from "./familias";

const CLAVE_CONFIGURACION = "google-sheets-configuracion";
const EVENTO_ESTADO = "google-sheets-estado";

export type EstadoGoogleSheets =
  | "sin-conectar"
  | "sincronizando"
  | "sincronizado"
  | "error";

export interface ActualizacionGoogleSheets {
  estado: EstadoGoogleSheets;
  mensaje: string;
}

export interface ConfiguracionGoogleSheets {
  clientId: string;
  spreadsheetId: string;
  tokenCifrado: string;
  clientSecretCifrado: string;
}

export interface ResultadoSincronizacionGoogle {
  familiasActualizadas: number;
  familiasSinIdExterno: number;
  filasGoogleActualizadas: number;
  celdasGoogleActualizadas: number;
}

let sincronizacionEnCurso: Promise<ResultadoSincronizacionGoogle> | null = null;

export function describirResultadoGoogle(
  resultado: ResultadoSincronizacionGoogle
): string {
  const omitidas = resultado.familiasSinIdExterno
    ? ` ${resultado.familiasSinIdExterno} sin ID externo se omitieron.`
    : "";
  return `Google Sheets confirmó ${resultado.filasGoogleActualizadas} filas y ${resultado.celdasGoogleActualizadas} celdas actualizadas (${resultado.familiasActualizadas} familias elegibles).${omitidas}`;
}

export function escucharEstadoGoogleSheets(
  callback: (estado: ActualizacionGoogleSheets) => void
): () => void {
  const listener = (event: Event) => {
    callback((event as CustomEvent<ActualizacionGoogleSheets>).detail);
  };
  window.addEventListener(EVENTO_ESTADO, listener);
  return () => window.removeEventListener(EVENTO_ESTADO, listener);
}

export function emitirEstadoGoogleSheets(
  estado: EstadoGoogleSheets,
  mensaje: string
): void {
  window.dispatchEvent(
    new CustomEvent<ActualizacionGoogleSheets>(EVENTO_ESTADO, {
      detail: { estado, mensaje },
    })
  );
}

export function obtenerConfiguracionGoogleSheets():
  | ConfiguracionGoogleSheets
  | null {
  const guardada = localStorage.getItem(CLAVE_CONFIGURACION);
  if (!guardada) return null;

  let configuracion: Partial<ConfiguracionGoogleSheets>;
  try {
    configuracion = JSON.parse(guardada) as Partial<ConfiguracionGoogleSheets>;
  } catch (error) {
    throw new Error(
      `La configuración de Google Sheets no se puede leer: ${String(error)}`
    );
  }
  if (
    typeof configuracion.clientId !== "string" ||
    typeof configuracion.spreadsheetId !== "string" ||
    typeof configuracion.tokenCifrado !== "string"
  ) {
    throw new Error("La configuración de Google Sheets está incompleta.");
  }
  return {
    clientId: configuracion.clientId,
    spreadsheetId: configuracion.spreadsheetId,
    tokenCifrado: configuracion.tokenCifrado,
    clientSecretCifrado:
      typeof configuracion.clientSecretCifrado === "string"
        ? configuracion.clientSecretCifrado
        : "",
  };
}

export function extraerIdGoogleSheets(entrada: string): string {
  const texto = entrada.trim();
  const coincidencia = texto.match(
    /docs\.google\.com\/spreadsheets\/d\/([A-Za-z0-9_-]+)/
  );
  const id = coincidencia?.[1] ?? texto;
  if (
    id.length < 20 ||
    !/^[A-Za-z0-9_-]+$/.test(id)
  ) {
    throw new Error("Ingresa el enlace o el ID válido de Google Sheets.");
  }
  return id;
}

export async function conectarGoogleSheets(
  clientId: string,
  entradaSpreadsheetId: string,
  clientSecret: string
): Promise<ConfiguracionGoogleSheets> {
  const id = extraerIdGoogleSheets(entradaSpreadsheetId);
  const anterior = obtenerConfiguracionGoogleSheets();
  const credenciales = await invoke<{
    tokenCifrado: string;
    clientSecretCifrado: string;
  }>("autorizar_google_sheets", {
    clientId: clientId.trim(),
    clientSecret: clientSecret.trim(),
    clientSecretCifrado: clientSecret.trim()
      ? ""
      : anterior?.clientSecretCifrado ?? "",
  });
  const configuracion = {
    clientId: clientId.trim(),
    spreadsheetId: id,
    tokenCifrado: credenciales.tokenCifrado,
    clientSecretCifrado: credenciales.clientSecretCifrado,
  };
  localStorage.setItem(
    CLAVE_CONFIGURACION,
    JSON.stringify(configuracion)
  );
  return configuracion;
}

export function sincronizarGoogleSheets(): Promise<ResultadoSincronizacionGoogle> {
  if (sincronizacionEnCurso) return sincronizacionEnCurso;

  const operacion = (async () => {
    const configuracion = obtenerConfiguracionGoogleSheets();
    if (!configuracion) {
      throw new Error("Primero conecta una hoja de Google Sheets.");
    }
    const familias = await leerFamilias();
    return invoke<ResultadoSincronizacionGoogle>(
      "sincronizar_google_sheets",
      {
        clientId: configuracion.clientId,
        spreadsheetId: configuracion.spreadsheetId,
        tokenCifrado: configuracion.tokenCifrado,
        clientSecretCifrado: configuracion.clientSecretCifrado,
        familias: familias.map((familia) => ({
          idExterno: familia.idExterno,
          nombre: familia.nombre,
          representante: familia.representante,
          telefono: familia.telefono,
          direccion: familia.direccion,
          fechaInicio: familia.fechaInicio,
          numeroCohorte: familia.numeroCohorte,
          fechasAcompanamiento: familia.fechasAcompanamiento,
        })),
        anio: new Date().getFullYear(),
      }
    );
  })();
  sincronizacionEnCurso = operacion;
  void operacion.then(
    () => {
      if (sincronizacionEnCurso === operacion) sincronizacionEnCurso = null;
    },
    () => {
      if (sincronizacionEnCurso === operacion) sincronizacionEnCurso = null;
    }
  );
  return operacion;
}

export async function desconectarGoogleSheets(): Promise<void> {
  const configuracion = obtenerConfiguracionGoogleSheets();
  if (!configuracion) return;
  localStorage.removeItem(CLAVE_CONFIGURACION);
  try {
    await invoke("desconectar_google_sheets", {
      tokenCifrado: configuracion.tokenCifrado,
    });
  } catch (error) {
    throw new Error(
      `La conexión se quitó de esta app, pero Google no confirmó la revocación: ${String(error)}`
    );
  }
}
