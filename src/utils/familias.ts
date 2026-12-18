
import {
  readTextFile,
  writeTextFile,
  createDir,
  exists,
} from "@tauri-apps/api/fs";
import { invoke } from "@tauri-apps/api/tauri";
import { obtenerArchivoFamilias, obtenerDirectorioFamilias } from "./rutasFamilias";

export interface Observacion {
  id: string;
  texto: string;
  fechaCreacion: string;
}

export interface SesionReprogramada {
  fechaOriginal: string;
  fechaNueva: string;
}

export interface AcreditacionNinoSanoAdicional {
  fechaInicio: string;
  acreditada: boolean;
}

export interface UbicacionFamilia {
  latitud: number;
  longitud: number;
  color?: string;
}

export interface Familia {
  id: string;
  numeroFamilia: number;
  idExterno?: string;
  numeroCohorte?: string;
  nombre: string;
  representante: string;
  telefono: string;
  direccion: string;
  ubicacion?: UbicacionFamilia;
  ninoSano: boolean;
  ninoSanoAcreditado: boolean;
  fechaInicioAcreditacionNinoSano?: string;
  acreditacionesAdicionalesNinoSano?: AcreditacionNinoSanoAdicional[];
  fechaInicio?: string;
  sesionesReprogramadas?: SesionReprogramada[];
  sesionesRealizadas?: string[];
  primerMesASL?: 4 | 5 | 6;
  sesionesASLReprogramadas?: SesionReprogramada[];
  sesionesASLRealizadas?: string[];
  archivada?: boolean;
  etiquetas?: string[];
  observaciones?: Observacion[];
  comentariosVisita?: Record<string, Observacion[]>;
  fechasAcompanamiento?: Record<string, string>;
}

export type EstadoAcreditacionNinoSano =
  | "Realizada"
  | "Pendiente";

export function obtenerEstadoAcreditacionNinoSano(
  familia: Pick<
    Familia,
    "ninoSano" | "ninoSanoAcreditado" | "acreditacionesAdicionalesNinoSano"
  >
): EstadoAcreditacionNinoSano | null {
  if (!familia.ninoSano) return null;
  return familia.ninoSanoAcreditado &&
    !familia.acreditacionesAdicionalesNinoSano?.some(
      (acreditacion) => !acreditacion.acreditada
    )
    ? "Realizada"
    : "Pendiente";
}

async function escribirFamilias(familias: Familia[]): Promise<void> {
  const directorio = await obtenerDirectorioFamilias();
  await createDir(directorio, { recursive: true });
  const contenido = await invoke<string>("cifrar_datos", {
    contenido: JSON.stringify(familias, null, 2),
  });
  await writeTextFile(await obtenerArchivoFamilias(), contenido);
  window.dispatchEvent(new Event("familias-actualizadas"));
}

function esFechaValida(fecha: string): boolean {
  const partes = fecha.split("-").map(Number);
  if (partes.length !== 3 || partes.some((parte) => !Number.isInteger(parte))) {
    return false;
  }

  const [year, month, day] = partes;
  const valor = new Date(year, month - 1, day);
  return (
    valor.getFullYear() === year &&
    valor.getMonth() === month - 1 &&
    valor.getDate() === day
  );
}

function esUbicacionValida(valor: unknown): valor is UbicacionFamilia {
  if (typeof valor !== "object" || valor === null || Array.isArray(valor)) {
    return false;
  }
  const ubicacion = valor as Record<string, unknown>;
  return (
    typeof ubicacion.latitud === "number" &&
    Number.isFinite(ubicacion.latitud) &&
    ubicacion.latitud >= -90 &&
    ubicacion.latitud <= 90 &&
    typeof ubicacion.longitud === "number" &&
    Number.isFinite(ubicacion.longitud) &&
    ubicacion.longitud >= -180 &&
    ubicacion.longitud <= 180
  );
}

function esColorMarcadorValido(valor: unknown): valor is string {
  return typeof valor === "string" && /^#[0-9a-f]{6}$/i.test(valor);
}

type FamiliaPersistida = Omit<
  Familia,
  | "numeroFamilia"
  | "ubicacion"
  | "ninoSano"
  | "ninoSanoAcreditado"
  | "fechaInicioAcreditacionNinoSano"
  | "acreditacionesAdicionalesNinoSano"
> & {
  numeroFamilia?: unknown;
  ubicacion?: unknown;
  ninoSano?: unknown;
  ninoSanoAcreditado?: unknown;
  fechaInicioAcreditacionNinoSano?: unknown;
  acreditacionesAdicionalesNinoSano?: unknown;
};

function esFamiliaPersistida(valor: unknown): valor is FamiliaPersistida {
  if (typeof valor !== "object" || valor === null || Array.isArray(valor)) {
    return false;
  }

  const familia = valor as Record<string, unknown>;
  return (
    typeof familia.id === "string" &&
    typeof familia.nombre === "string" &&
    typeof familia.representante === "string" &&
    typeof familia.telefono === "string" &&
    typeof familia.direccion === "string"
  );
}

function esObservacionPersistida(valor: unknown): valor is Observacion {
  if (typeof valor !== "object" || valor === null || Array.isArray(valor)) {
    return false;
  }
  const observacion = valor as Record<string, unknown>;
  return (
    typeof observacion.id === "string" &&
    typeof observacion.texto === "string" &&
    typeof observacion.fechaCreacion === "string"
  );
}

function migrarComentariosVisita(familia: Familia): {
  comentariosVisita: Record<string, Observacion[]> | undefined;
  actualizadas: boolean;
} {
  const guardados = familia.comentariosVisita;
  if (!guardados || typeof guardados !== "object" || Array.isArray(guardados)) {
    return { comentariosVisita: guardados, actualizadas: false };
  }

  const comentariosVisita = { ...guardados };
  let actualizadas = false;
  for (const [clave, datos] of Object.entries(guardados)) {
    const [familiaId, fechaAPS, fechaASL, ...resto] = clave.split(":");
    if (
      familiaId !== familia.id ||
      resto.length > 0 ||
      !fechaAPS ||
      !fechaASL ||
      fechaAPS === "-" ||
      fechaASL === "-" ||
      !esFechaValida(fechaAPS) ||
      !esFechaValida(fechaASL) ||
      !Array.isArray(datos)
    ) {
      continue;
    }

    const observaciones = datos.filter(esObservacionPersistida);
    if (observaciones.length === 0) continue;

    for (const claveSeparada of [
      `${familiaId}:${fechaAPS}:-`,
      `${familiaId}:-:${fechaASL}`,
    ]) {
      const destino = Array.isArray(comentariosVisita[claveSeparada])
        ? comentariosVisita[claveSeparada]
        : [];
      const idsExistentes = new Set(destino.map((observacion) => observacion.id));
      const nuevas = observaciones.filter(
        (observacion) => !idsExistentes.has(observacion.id)
      );
      if (nuevas.length > 0) {
        comentariosVisita[claveSeparada] = [...destino, ...nuevas];
        actualizadas = true;
      }
    }
  }

  return {
    comentariosVisita: actualizadas ? comentariosVisita : guardados,
    actualizadas,
  };
}

function normalizarFamilias(datos: unknown[]): {
  familias: Familia[];
  actualizadas: boolean;
} {
  const registros = datos.map((dato) => {
    if (!esFamiliaPersistida(dato)) {
      throw new Error("El archivo de familias contiene un registro no válido");
    }
    return dato;
  });
  const numerosReservados = new Set<number>();
  const numerosOriginales = registros.map((familia) => {
    const numero = familia.numeroFamilia;
    if (
      typeof numero === "number" &&
      Number.isSafeInteger(numero) &&
      numero > 0 &&
      !numerosReservados.has(numero)
    ) {
      numerosReservados.add(numero);
      return numero;
    }
    return null;
  });

  let siguienteNumero = 1;
  let actualizadas = false;
  const familias = registros.map((familia, indice): Familia => {
    let numeroFamilia = numerosOriginales[indice];
    if (numeroFamilia === null) {
      while (numerosReservados.has(siguienteNumero)) {
        siguienteNumero += 1;
      }
      numeroFamilia = siguienteNumero;
      numerosReservados.add(numeroFamilia);
      siguienteNumero += 1;
    }

    const ninoSano =
      typeof familia.ninoSano === "boolean" ? familia.ninoSano : false;
    const ninoSanoAcreditado =
      typeof familia.ninoSanoAcreditado === "boolean"
        ? familia.ninoSanoAcreditado
        : false;
    const ubicacion = esUbicacionValida(familia.ubicacion)
      ? {
          latitud: familia.ubicacion.latitud,
          longitud: familia.ubicacion.longitud,
          ...(esColorMarcadorValido(familia.ubicacion.color)
            ? { color: familia.ubicacion.color }
            : {}),
        }
      : undefined;
    const fechaInicioAcreditacionNinoSano =
      typeof familia.fechaInicioAcreditacionNinoSano === "string" &&
      esFechaValida(familia.fechaInicioAcreditacionNinoSano)
        ? familia.fechaInicioAcreditacionNinoSano
        : undefined;
    const acreditacionesAdicionalesNinoSano = Array.isArray(
      familia.acreditacionesAdicionalesNinoSano
    )
      ? familia.acreditacionesAdicionalesNinoSano.filter(
          (acreditacion): acreditacion is AcreditacionNinoSanoAdicional =>
            typeof acreditacion === "object" &&
            acreditacion !== null &&
            !Array.isArray(acreditacion) &&
            typeof acreditacion.fechaInicio === "string" &&
            esFechaValida(acreditacion.fechaInicio) &&
            typeof acreditacion.acreditada === "boolean"
        )
      : undefined;
    if (
      familia.numeroFamilia !== numeroFamilia ||
      JSON.stringify(familia.ubicacion) !== JSON.stringify(ubicacion) ||
      familia.ninoSano !== ninoSano ||
      familia.ninoSanoAcreditado !== ninoSanoAcreditado ||
      familia.fechaInicioAcreditacionNinoSano !==
        fechaInicioAcreditacionNinoSano ||
      JSON.stringify(familia.acreditacionesAdicionalesNinoSano) !==
        JSON.stringify(acreditacionesAdicionalesNinoSano)
    ) {
      actualizadas = true;
    }

    const familiaNormalizada = {
      ...familia,
      numeroFamilia,
      ubicacion,
      ninoSano,
      ninoSanoAcreditado,
      fechaInicioAcreditacionNinoSano,
      acreditacionesAdicionalesNinoSano,
    } as Familia;
    const migracionComentarios = migrarComentariosVisita(familiaNormalizada);
    if (migracionComentarios.actualizadas) actualizadas = true;

    return {
      ...familiaNormalizada,
      comentariosVisita: migracionComentarios.comentariosVisita,
    };
  });

  return { familias, actualizadas };
}

export async function leerFamilias(): Promise<Familia[]> {
  const archivo = await obtenerArchivoFamilias();
  const existe = await exists(archivo);

  if (!existe) {
    return [];
  }

  const contenido = await readTextFile(archivo);
  const descifrado = await invoke<{ contenido: string; cifrado: boolean }>(
    "descifrar_datos",
    { contenido }
  );
  const datos: unknown = JSON.parse(descifrado.contenido);

  if (!Array.isArray(datos)) {
    throw new Error("El archivo de familias no es válido");
  }

  const normalizadas = normalizarFamilias(datos);
  if (!descifrado.cifrado || normalizadas.actualizadas) {
    await escribirFamilias(normalizadas.familias);
  }

  return normalizadas.familias;
}


export async function guardarFamilia(
  familia: Omit<Familia, "numeroFamilia">
): Promise<void> {
  const familias = await leerFamilias();

  const duplicada = familias.some(
    (f) =>
      f.nombre.trim().toLowerCase() ===
      familia.nombre.trim().toLowerCase()
  );

  if (duplicada) {
    throw new Error("Esta familia ya está registrada");
  }

  const numeroFamilia =
    familias.reduce(
      (mayor, actual) => Math.max(mayor, actual.numeroFamilia),
      0
    ) + 1;
  familias.push({ ...familia, numeroFamilia });

  await escribirFamilias(familias);
}

export async function importarFamiliasPlanilla(
  importadas: Array<{
    idExterno: string;
    nombre: string;
    representante: string;
    telefono?: string;
    direccion?: string;
    fechaInicio?: string;
    numeroCohorte?: string;
    fechasAcompanamiento?: Record<string, string>;
  }>
): Promise<{ creadas: number; actualizadas: number }> {
  const familias = await leerFamilias();
  let siguienteNumero =
    familias.reduce(
      (mayor, familia) => Math.max(mayor, familia.numeroFamilia),
      0
    ) + 1;
  let creadas = 0;
  let actualizadas = 0;

  for (const importada of importadas) {
    const idExterno = importada.idExterno.trim();
    const nombre = importada.nombre.trim();
    const representante = importada.representante.trim();
    if (!idExterno || !nombre || !representante) continue;

    let indice = familias.findIndex(
      (familia) => familia.idExterno === idExterno
    );
    if (indice === -1) {
      indice = familias.findIndex(
        (familia) =>
          !familia.idExterno &&
          familia.nombre.trim().toLocaleLowerCase() ===
            nombre.toLocaleLowerCase() &&
          familia.representante.trim().toLocaleLowerCase() ===
            representante.toLocaleLowerCase()
      );
    }

    if (indice === -1) {
      familias.push({
        id: crypto.randomUUID(),
        numeroFamilia: siguienteNumero,
        idExterno,
        numeroCohorte: importada.numeroCohorte,
        nombre,
        representante,
        telefono: importada.telefono ?? "",
        direccion: importada.direccion ?? "",
        ninoSano: false,
        ninoSanoAcreditado: false,
        fechaInicio: importada.fechaInicio,
        fechasAcompanamiento: importada.fechasAcompanamiento,
      });
      siguienteNumero += 1;
      creadas += 1;
      continue;
    }

    const actual = familias[indice];
    const fusionada: Familia = {
      ...actual,
      idExterno,
      nombre,
      representante,
      telefono: importada.telefono ?? actual.telefono,
      direccion: importada.direccion ?? actual.direccion,
      fechaInicio: importada.fechaInicio ?? actual.fechaInicio,
      numeroCohorte: importada.numeroCohorte ?? actual.numeroCohorte,
      fechasAcompanamiento:
        importada.fechasAcompanamiento ?? actual.fechasAcompanamiento,
    };
    if (JSON.stringify(actual) !== JSON.stringify(fusionada)) {
      familias[indice] = fusionada;
      actualizadas += 1;
    }
  }

  if (creadas > 0 || actualizadas > 0) {
    await escribirFamilias(familias);
  }
  return { creadas, actualizadas };
}


export async function editarFamilia(
  familiaActualizada: Familia
): Promise<void> {
  const familias = await leerFamilias();

  const indice = familias.findIndex(
    (f) => f.id === familiaActualizada.id
  );

  if (indice === -1) {
    throw new Error("No se encontró la familia");
  }

  const nombreActual = familias[indice].nombre.trim().toLowerCase();
  const nombreNuevo = familiaActualizada.nombre.trim().toLowerCase();
  const duplicada =
    nombreNuevo !== nombreActual &&
    familias.some(
      (f) =>
        f.id !== familiaActualizada.id &&
        f.nombre.trim().toLowerCase() === nombreNuevo
    );

  if (duplicada) {
    throw new Error("Ya existe otra familia con ese nombre");
  }

  familias[indice] = familiaActualizada;

  await escribirFamilias(familias);
}


export async function cambiarEstadoFamilia(
  id: string,
  archivar: boolean
): Promise<void> {
  const familias = await leerFamilias();

  const familia = familias.find((f) => f.id === id);

  if (!familia) {
    throw new Error("No se encontró la familia");
  }

  familia.archivada = archivar;

  await escribirFamilias(familias);
}

function actualizarReprogramacion(
  reprogramadas: SesionReprogramada[],
  fechaOriginal: string,
  fechaNueva: string
): SesionReprogramada[] {
  const restantes = reprogramadas.filter(
    (sesion) => sesion.fechaOriginal !== fechaOriginal
  );
  if (fechaOriginal !== fechaNueva) {
    restantes.push({ fechaOriginal, fechaNueva });
  }
  return restantes;
}

export async function reprogramarVisitaFamilia(
  id: string,
  fechasOriginales: { aps?: string; asl?: string },
  fechaNueva: string
): Promise<Familia> {
  if (!esFechaValida(fechaNueva)) {
    throw new Error("La fecha nueva de la visita no es válida");
  }
  if (
    (!fechasOriginales.aps && !fechasOriginales.asl) ||
    (fechasOriginales.aps && !esFechaValida(fechasOriginales.aps)) ||
    (fechasOriginales.asl && !esFechaValida(fechasOriginales.asl))
  ) {
    throw new Error("La visita no tiene una fecha original válida");
  }

  const familias = await leerFamilias();
  const indice = familias.findIndex((familia) => familia.id === id);
  if (indice === -1) {
    throw new Error("No se encontró la familia");
  }

  const familiaActualizada = { ...familias[indice] };
  if (fechasOriginales.aps) {
    familiaActualizada.sesionesReprogramadas = actualizarReprogramacion(
      familiaActualizada.sesionesReprogramadas ?? [],
      fechasOriginales.aps,
      fechaNueva
    );
  }
  if (fechasOriginales.asl) {
    familiaActualizada.sesionesASLReprogramadas = actualizarReprogramacion(
      familiaActualizada.sesionesASLReprogramadas ?? [],
      fechasOriginales.asl,
      fechaNueva
    );
  }
  familias[indice] = familiaActualizada;
  await escribirFamilias(familias);
  return familiaActualizada;
}

export async function reprogramarSesionFamilia(
  id: string,
  fechaOriginal: string,
  fechaNueva: string
): Promise<Familia> {
  if (!esFechaValida(fechaOriginal)) {
    throw new Error("La fecha original de la sesión no es válida");
  }

  const familiaActualizada = await reprogramarVisitaFamilia(
    id,
    { aps: fechaOriginal },
    fechaNueva
  );
  return familiaActualizada;
}

export async function editarObservacionFamilia(
  familiaId: string,
  observacionId: string,
  texto: string
): Promise<Familia> {
  const textoActualizado = texto.trim();
  if (!textoActualizado) {
    throw new Error("El comentario no puede quedar vacío");
  }
  if (textoActualizado.length > 2000) {
    throw new Error("El comentario no puede superar los 2000 caracteres");
  }

  const familias = await leerFamilias();
  const indiceFamilia = familias.findIndex((familia) => familia.id === familiaId);
  if (indiceFamilia === -1) {
    throw new Error("La familia ya no existe");
  }

  const familia = familias[indiceFamilia];
  const observaciones = familia.observaciones ?? [];
  const indiceObservacion = observaciones.findIndex(
    (observacion) => observacion.id === observacionId
  );
  if (indiceObservacion === -1) {
    throw new Error("El comentario ya no existe");
  }

  const observacionesActualizadas = [...observaciones];
  observacionesActualizadas[indiceObservacion] = {
    ...observacionesActualizadas[indiceObservacion],
    texto: textoActualizado,
  };
  const familiaActualizada = {
    ...familia,
    observaciones: observacionesActualizadas,
  };
  familias[indiceFamilia] = familiaActualizada;
  await escribirFamilias(familias);

  return familiaActualizada;
}

export async function agregarObservacionFamilia(
  familiaId: string,
  texto: string
): Promise<Familia> {
  const textoNuevo = texto.trim();
  if (!textoNuevo) {
    throw new Error("El comentario no puede quedar vacío");
  }
  if (textoNuevo.length > 2000) {
    throw new Error("El comentario no puede superar los 2000 caracteres");
  }

  const familias = await leerFamilias();
  const indiceFamilia = familias.findIndex((familia) => familia.id === familiaId);
  if (indiceFamilia === -1) {
    throw new Error("La familia ya no existe");
  }

  const familiaActualizada = {
    ...familias[indiceFamilia],
    observaciones: [
      ...(familias[indiceFamilia].observaciones ?? []),
      {
        id: crypto.randomUUID(),
        texto: textoNuevo,
        fechaCreacion: new Date().toISOString(),
      },
    ],
  };
  familias[indiceFamilia] = familiaActualizada;
  await escribirFamilias(familias);

  return familiaActualizada;
}

export async function agregarObservacionVisitaFamilia(
  familiaId: string,
  claveSesion: string,
  texto: string
): Promise<Familia> {
  const textoNuevo = texto.trim();
  if (!textoNuevo) {
    throw new Error("El comentario no puede quedar vacío");
  }
  if (textoNuevo.length > 2000) {
    throw new Error("El comentario no puede superar los 2000 caracteres");
  }

  const familias = await leerFamilias();
  const indiceFamilia = familias.findIndex((familia) => familia.id === familiaId);
  if (indiceFamilia === -1) {
    throw new Error("La familia ya no existe");
  }

  const familia = familias[indiceFamilia];
  const comentariosVisita = familia.comentariosVisita ?? {};
  const comentarios = comentariosVisita[claveSesion] ?? [];
  const familiaActualizada = {
    ...familia,
    comentariosVisita: {
      ...comentariosVisita,
      [claveSesion]: [
        ...comentarios,
        {
          id: crypto.randomUUID(),
          texto: textoNuevo,
          fechaCreacion: new Date().toISOString(),
        },
      ],
    },
  };
  familias[indiceFamilia] = familiaActualizada;
  await escribirFamilias(familias);

  return familiaActualizada;
}

export async function editarObservacionVisitaFamilia(
  familiaId: string,
  claveSesion: string,
  observacionId: string,
  texto: string
): Promise<Familia> {
  const textoActualizado = texto.trim();
  if (!textoActualizado) {
    throw new Error("El comentario no puede quedar vacío");
  }
  if (textoActualizado.length > 2000) {
    throw new Error("El comentario no puede superar los 2000 caracteres");
  }

  const familias = await leerFamilias();
  const indiceFamilia = familias.findIndex((familia) => familia.id === familiaId);
  if (indiceFamilia === -1) {
    throw new Error("La familia ya no existe");
  }

  const familia = familias[indiceFamilia];
  const comentariosVisita = familia.comentariosVisita ?? {};
  const comentarios = comentariosVisita[claveSesion] ?? [];
  const indiceComentario = comentarios.findIndex(
    (comentario) => comentario.id === observacionId
  );
  if (indiceComentario === -1) {
    throw new Error("El comentario de la visita ya no existe");
  }

  const comentariosActualizados = [...comentarios];
  comentariosActualizados[indiceComentario] = {
    ...comentariosActualizados[indiceComentario],
    texto: textoActualizado,
  };
  const familiaActualizada = {
    ...familia,
    comentariosVisita: {
      ...comentariosVisita,
      [claveSesion]: comentariosActualizados,
    },
  };
  familias[indiceFamilia] = familiaActualizada;
  await escribirFamilias(familias);

  return familiaActualizada;
}

export async function actualizarEstadoSesionFamilia(
  familiaId: string,
  fechaOriginal: string,
  realizada: boolean
): Promise<Familia> {
  if (!esFechaValida(fechaOriginal)) {
    throw new Error("La fecha original de la sesión no es válida");
  }
  return actualizarEstadoVisitaFamilia(
    familiaId,
    { aps: fechaOriginal },
    realizada
  );
}

export async function actualizarEstadoVisitaFamilia(
  familiaId: string,
  fechasOriginales: { aps?: string; asl?: string },
  realizada: boolean,
  fechasPlanilla?: {
    fechaRealizacion?: string;
    claves: { aps?: string; asl?: string };
  }
): Promise<Familia> {
  const fechas = [fechasOriginales.aps, fechasOriginales.asl].filter(
    (fecha): fecha is string => fecha !== undefined
  );
  if (fechas.length === 0 || fechas.some((fecha) => !esFechaValida(fecha))) {
    throw new Error("La visita no tiene fechas originales válidas");
  }

  const familias = await leerFamilias();
  const indiceFamilia = familias.findIndex((familia) => familia.id === familiaId);
  if (indiceFamilia === -1) {
    throw new Error("No se encontró la familia");
  }

  const familia = familias[indiceFamilia];
  const familiaActualizada = { ...familia };
  if (fechasOriginales.aps) {
    const realizadas = new Set(familiaActualizada.sesionesRealizadas ?? []);
    if (realizada) realizadas.add(fechasOriginales.aps);
    else realizadas.delete(fechasOriginales.aps);
    familiaActualizada.sesionesRealizadas = [...realizadas];
  }
  if (fechasOriginales.asl) {
    const realizadas = new Set(familiaActualizada.sesionesASLRealizadas ?? []);
    if (realizada) realizadas.add(fechasOriginales.asl);
    else realizadas.delete(fechasOriginales.asl);
    familiaActualizada.sesionesASLRealizadas = [...realizadas];
  }
  if (
    fechasPlanilla?.fechaRealizacion &&
    !esFechaValida(fechasPlanilla.fechaRealizacion)
  ) {
    throw new Error("La fecha de realización de la sesión no es válida");
  }
  const fechasAcompanamiento = {
    ...(familiaActualizada.fechasAcompanamiento ?? {}),
  };
  let fechasAcompanamientoModificadas = false;
  for (const clave of [fechasPlanilla?.claves.aps, fechasPlanilla?.claves.asl]) {
    if (!clave) continue;
    if (realizada && fechasPlanilla?.fechaRealizacion) {
      fechasAcompanamiento[clave] = fechasPlanilla.fechaRealizacion;
      fechasAcompanamientoModificadas = true;
    } else if (!realizada && clave in fechasAcompanamiento) {
      delete fechasAcompanamiento[clave];
      fechasAcompanamientoModificadas = true;
    }
  }
  if (fechasAcompanamientoModificadas) {
    familiaActualizada.fechasAcompanamiento = fechasAcompanamiento;
  }
  familias[indiceFamilia] = familiaActualizada;
  await escribirFamilias(familias);
  return familiaActualizada;
}
