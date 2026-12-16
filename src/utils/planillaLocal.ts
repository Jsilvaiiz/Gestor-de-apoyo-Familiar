import {open} from "@tauri-apps/api/dialog";
import {readBinaryFile, writeBinaryFile} from "@tauri-apps/api/fs";
import {importarFamiliasPlanilla, leerFamilias} from "./familias";
import type {Familia} from "./familias";
import {
  calcularSesionesRutaRegular,
  SESIONES_POR_ETAPA,
  toDateKey,
  type SesionProgramada,
} from "./rutaRegular";

const CLAVE_RUTA = "planilla-familias-local-ruta";
const CLAVE_HUELLA = "planilla-familias-local-huella";
const EVENTO_ESTADO = "planilla-local-estado";
const HOJA_EJES = "EJES";
const FILA_ENCABEZADO_ANUAL = 3;

export type EstadoPlanillaLocal =
  | "sin-conectar"
  | "sincronizando"
  | "sincronizado"
  | "pendiente"
  | "conflicto"
  | "error";

export interface ActualizacionPlanillaLocal {
  estado: EstadoPlanillaLocal;
  mensaje: string;
}

export interface ClavesFechaPlanillaSesion {
  planillaConectada: boolean;
  aps?: string;
  asl?: string;
  faltantes: string[];
}

export interface ColumnaFechaPlanillaSesion {
  columna: number;
  encabezado: string;
  mes?: number;
}

interface FamiliaImportada {
  idExterno: string;
  nombre: string;
  representante: string;
  telefono?: string;
  direccion?: string;
  fechaInicio?: string;
  numeroCohorte?: string;
  fechasAcompanamiento?: Record<string, string>;
}

type ValorCelda = string | number | Date | null;

function emitirEstado(estado: EstadoPlanillaLocal, mensaje: string): void {
  window.dispatchEvent(
    new CustomEvent<ActualizacionPlanillaLocal>(EVENTO_ESTADO, {
      detail: {estado, mensaje},
    }),
  );
}

export function escucharEstadoPlanillaLocal(
  callback: (estado: ActualizacionPlanillaLocal) => void,
): () => void {
  const listener = (event: Event) => {
    callback((event as CustomEvent<ActualizacionPlanillaLocal>).detail);
  };
  window.addEventListener(EVENTO_ESTADO, listener);
  return () => window.removeEventListener(EVENTO_ESTADO, listener);
}

export function obtenerRutaPlanillaLocal(): string {
  return localStorage.getItem(CLAVE_RUTA) ?? "";
}

function normalizarEncabezado(valor: unknown): string {
  return String(valor ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[°º]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLocaleLowerCase();
}

function textoCelda(valor: unknown): string {
  if (valor === null || valor === undefined) return "";
  if (valor instanceof Date) return fechaISO(valor);
  if (typeof valor === "object") {
    if ("text" in valor && typeof valor.text === "string") return valor.text;
    if ("result" in valor) return textoCelda(valor.result);
    if ("richText" in valor && Array.isArray(valor.richText)) {
      return valor.richText.map((parte) => parte.text ?? "").join("");
    }
  }
  return String(valor).trim();
}

function fechaISO(fecha: Date): string {
  const anio = fecha.getFullYear();
  const mes = String(fecha.getMonth() + 1).padStart(2, "0");
  const dia = String(fecha.getDate()).padStart(2, "0");
  return `${anio}-${mes}-${dia}`;
}

function fechaCelda(valor: unknown): string | undefined {
  if (valor instanceof Date && !Number.isNaN(valor.getTime())) {
    return fechaISO(valor);
  }
  const texto = textoCelda(valor);
  if (!texto) return undefined;
  const iso = texto.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const fecha = new Date(texto);
  return Number.isNaN(fecha.getTime()) ? undefined : fechaISO(fecha);
}

function buscarColumna(
  encabezados: Map<string, number>,
  nombre: string,
): number | undefined {
  return encabezados.get(normalizarEncabezado(nombre));
}

function mapaEncabezados(
  hoja: InstanceType<typeof import("exceljs").Workbook>["worksheets"][number],
  fila: number,
): Map<string, number> {
  const encabezados = new Map<string, number>();
  hoja.getRow(fila).eachCell({includeEmpty: false}, (celda, columna) => {
    const nombre = normalizarEncabezado(celda.value);
    if (nombre && !encabezados.has(nombre)) encabezados.set(nombre, columna);
  });
  return encabezados;
}

function valorEn(
  hoja: InstanceType<typeof import("exceljs").Workbook>["worksheets"][number],
  fila: number,
  encabezados: Map<string, number>,
  nombre: string,
): unknown {
  const columna = buscarColumna(encabezados, nombre);
  return columna ? hoja.getRow(fila).getCell(columna).value : undefined;
}

function fusionarImportacion(
  destino: Map<string, FamiliaImportada>,
  familia: FamiliaImportada,
): void {
  const existente = destino.get(familia.idExterno);
  if (!existente) {
    destino.set(familia.idExterno, familia);
    return;
  }
  destino.set(familia.idExterno, {
    ...existente,
    ...familia,
    nombre: familia.nombre || existente.nombre,
    representante: familia.representante || existente.representante,
    telefono:
      familia.telefono === undefined ? existente.telefono : familia.telefono,
    direccion:
      familia.direccion === undefined ? existente.direccion : familia.direccion,
    fechaInicio:
      familia.fechaInicio === undefined
        ? existente.fechaInicio
        : familia.fechaInicio,
    numeroCohorte:
      familia.numeroCohorte === undefined
        ? existente.numeroCohorte
        : familia.numeroCohorte || undefined,
    fechasAcompanamiento:
      familia.fechasAcompanamiento ?? existente.fechasAcompanamiento,
  });
}

function importarHojaEjes(
  hoja: InstanceType<typeof import("exceljs").Workbook>["worksheets"][number],
  familias: Map<string, FamiliaImportada>,
): void {
  const encabezados = mapaEncabezados(hoja, 1);
  const idColumna = buscarColumna(encabezados, "Id Familia");
  const nombreColumna = buscarColumna(encabezados, "Nombre Familia");
  const representanteColumna = buscarColumna(
    encabezados,
    "Representante de Familia",
  );
  if (!idColumna || !nombreColumna || !representanteColumna) {
    throw new Error("La hoja EJES no contiene sus columnas de identificación.");
  }

  for (let fila = 2; fila <= hoja.rowCount; fila += 1) {
    const idExterno = textoCelda(hoja.getRow(fila).getCell(idColumna).value);
    const nombre = textoCelda(hoja.getRow(fila).getCell(nombreColumna).value);
    const representante = textoCelda(
      hoja.getRow(fila).getCell(representanteColumna).value,
    );
    if (!idExterno || !nombre || !representante) continue;
    const fechaInicio = fechaCelda(
      valorEn(hoja, fila, encabezados, "Fecha eje"),
    );
    if (!fechaInicio?.startsWith(`${new Date().getFullYear()}-`)) continue;

    fusionarImportacion(familias, {
      idExterno,
      nombre,
      representante,
      telefono:
        textoCelda(valorEn(hoja, fila, encabezados, "Teléfono")) || undefined,
      direccion:
        textoCelda(valorEn(hoja, fila, encabezados, "Dirección")) || undefined,
      fechaInicio,
    });
  }
}

function importarHojaAnual(
  hoja: InstanceType<typeof import("exceljs").Workbook>["worksheets"][number],
  familias: Map<string, FamiliaImportada>,
): void {
  const encabezados = mapaEncabezados(hoja, FILA_ENCABEZADO_ANUAL);
  const idColumna = buscarColumna(encabezados, "Id Familia");
  const nombreColumna = buscarColumna(encabezados, "Nombre Familia");
  const representanteColumna = buscarColumna(
    encabezados,
    "Representante de Familia",
  );
  if (!idColumna || !nombreColumna || !representanteColumna) {
    throw new Error(
      "La hoja anual no contiene sus columnas de identificación.",
    );
  }

  for (let fila = FILA_ENCABEZADO_ANUAL + 1; fila <= hoja.rowCount; fila += 1) {
    const idExterno = textoCelda(hoja.getRow(fila).getCell(idColumna).value);
    const nombre = textoCelda(hoja.getRow(fila).getCell(nombreColumna).value);
    const representante = textoCelda(
      hoja.getRow(fila).getCell(representanteColumna).value,
    );
    if (!idExterno || !nombre || !representante) continue;

    const fechasAcompanamiento: Record<string, string> = {};
    hoja
      .getRow(FILA_ENCABEZADO_ANUAL)
      .eachCell({includeEmpty: false}, (celda, columna) => {
        const encabezado = textoCelda(celda.value).trim();
        if (!/^S\d+/i.test(encabezado)) return;
        const fecha = fechaCelda(hoja.getRow(fila).getCell(columna).value);
        fechasAcompanamiento[`columna-${columna}:${encabezado}`] = fecha ?? "";
      });

    fusionarImportacion(familias, {
      idExterno,
      nombre,
      representante,
      numeroCohorte: textoCelda(valorEn(hoja, fila, encabezados, "N° Cohorte")),
      fechasAcompanamiento,
    });
  }
}

async function cargarLibro(ruta: string) {
  const {default: ExcelJS} = await import("exceljs");
  const libro = new ExcelJS.Workbook();
  const contenido = await readBinaryFile(ruta);
  await libro.xlsx.load(Uint8Array.from(contenido).buffer);
  const hojaAnual = libro.getWorksheet(
    `En Acompañamiento ${new Date().getFullYear()}`,
  );
  const hojaEjes = libro.getWorksheet(HOJA_EJES);
  if (!hojaAnual || !hojaEjes) {
    throw new Error(
      `El libro debe incluir “En Acompañamiento ${new Date().getFullYear()}” y “${HOJA_EJES}”.`,
    );
  }
  return {libro, hojaAnual, hojaEjes};
}

export function numeroMesEncabezado(valor: unknown): number | undefined {
  const coincidencia = textoCelda(valor)
    .trim()
    .match(/^(?:mes\s*)?(\d+)$/i);
  return coincidencia ? Number(coincidencia[1]) : undefined;
}

export function resolverClavesFechaPlanillaSesion(
  sesion: SesionProgramada,
  columnas: ColumnaFechaPlanillaSesion[],
): Omit<ClavesFechaPlanillaSesion, "planillaConectada"> {
  const buscarClave = (
    encabezadoEsperado: string,
    mesEsperado: number,
  ): string | undefined => {
    const candidatas = columnas.filter(
      (columna) =>
        normalizarEncabezado(columna.encabezado) ===
        normalizarEncabezado(encabezadoEsperado),
    );
    const porMes = candidatas.filter((columna) => columna.mes === mesEsperado);
    const encontrada =
      porMes.length === 1
        ? porMes[0]
        : candidatas.length === 1
          ? candidatas[0]
          : undefined;
    return encontrada
      ? `columna-${encontrada.columna}:${encontrada.encabezado}`
      : undefined;
  };

  const resultado: Omit<ClavesFechaPlanillaSesion, "planillaConectada"> = {
    faltantes: [],
  };

  if (sesion.esAPS && sesion.etapa !== 1) {
    const codigo =
      sesion.etapa === 2
        ? `S${sesion.numeroSesion}`
        : sesion.etapa === 3
          ? `S${
              sesion.numeroSesion -
              SESIONES_POR_ETAPA[1] -
              SESIONES_POR_ETAPA[2]
            }`
          : "S22";
    resultado.aps = buscarClave(codigo, sesion.numeroMes);
    if (!resultado.aps) {
      resultado.faltantes.push(`APS ${codigo}, mes ${sesion.numeroMes}`);
    }
  }

  if (sesion.esASL) {
    const mesesASL = [sesion.familia.primerMesASL ?? 5, 8, 13, 19, 24];
    const codigosASL = ["S1 ASL", "S2 ASL", "S3 ASL", "S4 ASL", "S9 ASL"];
    const mesASL = sesion.numeroMesASL ?? sesion.numeroMes;
    const indiceASL = mesesASL.indexOf(mesASL);
    const codigo = indiceASL >= 0 ? codigosASL[indiceASL] : undefined;
    resultado.asl = codigo ? buscarClave(codigo, mesASL) : undefined;
    if (!resultado.asl) {
      resultado.faltantes.push(
        `ASL del mes ${mesASL}${codigo ? ` (${codigo})` : ""}`,
      );
    }
  }

  return resultado;
}

function columnasFechaPlanilla(
  hoja: InstanceType<typeof import("exceljs").Workbook>["worksheets"][number],
): ColumnaFechaPlanillaSesion[] {
  const columnas: ColumnaFechaPlanillaSesion[] = [];
  let mesActual: number | undefined;
  const filaMeses = hoja.getRow(2);
  const filaEncabezados = hoja.getRow(FILA_ENCABEZADO_ANUAL);
  const ultimaColumna = Math.max(
    filaMeses.cellCount,
    filaEncabezados.cellCount,
  );
  for (let columna = 1; columna <= ultimaColumna; columna += 1) {
    mesActual =
      numeroMesEncabezado(filaMeses.getCell(columna).value) ?? mesActual;
    const encabezado = textoCelda(
      filaEncabezados.getCell(columna).value,
    ).trim();
    if (!/^S\d+/i.test(encabezado)) continue;
    columnas.push({columna, encabezado, mes: mesActual});
  }
  return columnas;
}

function fechasReprogramadasPorColumna(
  familia: Familia,
  columnas: ColumnaFechaPlanillaSesion[],
): Map<string, string> {
  const fechas = new Map<string, string>();
  const sesiones = calcularSesionesRutaRegular([familia]).get(familia.id) ?? [];
  for (const sesion of sesiones) {
    const fechaNueva = toDateKey(sesion.fecha);
    const claves = resolverClavesFechaPlanillaSesion(sesion, columnas);
    if (
      sesion.esAPS &&
      fechaNueva !== toDateKey(sesion.fechaOriginal) &&
      claves.aps
    ) {
      fechas.set(claves.aps, fechaNueva);
    }
    if (
      sesion.esASL &&
      sesion.fechaOriginalASL &&
      fechaNueva !== toDateKey(sesion.fechaOriginalASL) &&
      claves.asl
    ) {
      fechas.set(claves.asl, fechaNueva);
    }
  }
  return fechas;
}

export async function obtenerClavesFechaPlanillaSesion(
  sesion: SesionProgramada,
): Promise<ClavesFechaPlanillaSesion> {
  const ruta = obtenerRutaPlanillaLocal();
  if (!ruta) {
    return {planillaConectada: false, faltantes: []};
  }

  const {hojaAnual} = await cargarLibro(ruta);
  return {
    planillaConectada: true,
    ...resolverClavesFechaPlanillaSesion(
      sesion,
      columnasFechaPlanilla(hojaAnual),
    ),
  };
}

async function huellaLibro(
  hojaAnual: InstanceType<
    typeof import("exceljs").Workbook
  >["worksheets"][number],
  hojaEjes: InstanceType<
    typeof import("exceljs").Workbook
  >["worksheets"][number],
): Promise<string> {
  const cabecerasAnuales = mapaEncabezados(hojaAnual, FILA_ENCABEZADO_ANUAL);
  const idAnual = buscarColumna(cabecerasAnuales, "Id Familia");
  const nombreAnual = buscarColumna(cabecerasAnuales, "Nombre Familia");
  const representanteAnual = buscarColumna(
    cabecerasAnuales,
    "Representante de Familia",
  );
  const cohorteAnual = buscarColumna(cabecerasAnuales, "N° Cohorte");
  const columnasSesiones: number[] = [];
  hojaAnual
    .getRow(FILA_ENCABEZADO_ANUAL)
    .eachCell({includeEmpty: false}, (celda, columna) => {
      if (/^S\d+/i.test(textoCelda(celda.value).trim())) {
        columnasSesiones.push(columna);
      }
    });
  const anual = Array.from(
    {
      length: Math.max(0, hojaAnual.rowCount - FILA_ENCABEZADO_ANUAL),
    },
    (_, indice) => {
      const fila = hojaAnual.getRow(indice + FILA_ENCABEZADO_ANUAL + 1);
      const id = idAnual ? textoCelda(fila.getCell(idAnual).value) : "";
      return [
        id,
        nombreAnual ? textoCelda(fila.getCell(nombreAnual).value) : "",
        representanteAnual
          ? textoCelda(fila.getCell(representanteAnual).value)
          : "",
        cohorteAnual ? textoCelda(fila.getCell(cohorteAnual).value) : "",
        ...columnasSesiones.map((columna) =>
          textoCelda(fila.getCell(columna).value),
        ),
      ];
    },
  ).filter((fila) => fila[0] !== "");

  const cabecerasEjes = mapaEncabezados(hojaEjes, 1);
  const idEjes = buscarColumna(cabecerasEjes, "Id Familia");
  const fechaEjes = buscarColumna(cabecerasEjes, "Fecha eje");
  const columnasEjes = [
    idEjes,
    buscarColumna(cabecerasEjes, "Nombre Familia"),
    buscarColumna(cabecerasEjes, "Representante de Familia"),
    buscarColumna(cabecerasEjes, "Teléfono"),
    buscarColumna(cabecerasEjes, "Dirección"),
    fechaEjes,
  ].filter((columna): columna is number => columna !== undefined);
  const ejes = Array.from(
    {length: Math.max(0, hojaEjes.rowCount - 1)},
    (_, indice) => {
      const fila = hojaEjes.getRow(indice + 2);
      const fecha = fechaEjes
        ? fechaCelda(fila.getCell(fechaEjes).value)
        : undefined;
      if (
        !idEjes ||
        !textoCelda(fila.getCell(idEjes).value) ||
        !fecha?.startsWith(`${new Date().getFullYear()}-`)
      ) {
        return [];
      }
      return columnasEjes.map((columna) =>
        textoCelda(fila.getCell(columna).value),
      );
    },
  ).filter((fila) => fila.length > 0);

  const contenidoSincronizado = JSON.stringify({
    anual: anual.sort((a, b) => a[0].localeCompare(b[0])),
    ejes: ejes.sort((a, b) => a[0].localeCompare(b[0])),
  });
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(contenidoSincronizado),
  );
  return Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
}

async function huellaArchivo(ruta: string): Promise<string> {
  const {hojaAnual, hojaEjes} = await cargarLibro(ruta);
  return huellaLibro(hojaAnual, hojaEjes);
}

function buscarFilaPorId(
  hoja: InstanceType<typeof import("exceljs").Workbook>["worksheets"][number],
  filaEncabezado: number,
  columnaId: number,
  idExterno: string,
): number | undefined {
  for (let fila = filaEncabezado + 1; fila <= hoja.rowCount; fila += 1) {
    if (textoCelda(hoja.getRow(fila).getCell(columnaId).value) === idExterno) {
      return fila;
    }
  }
  return undefined;
}

function buscarFilaVacia(
  hoja: InstanceType<typeof import("exceljs").Workbook>["worksheets"][number],
  filaEncabezado: number,
  columnaId: number,
  columnasProtegidas: number[],
): number {
  for (let fila = filaEncabezado + 1; fila <= hoja.rowCount + 1; fila += 1) {
    const row = hoja.getRow(fila);
    let tieneContenido = false;
    row.eachCell({includeEmpty: false}, (celda) => {
      if (
        celda.value !== null &&
        celda.value !== undefined &&
        celda.value !== ""
      ) {
        tieneContenido = true;
      }
    });
    if (
      !tieneContenido &&
      columnasProtegidas.every((columna) => !row.getCell(columna).value) &&
      !row.getCell(columnaId).value
    ) {
      return fila;
    }
  }
  return hoja.rowCount + 1;
}

function escribirSiExiste(
  hoja: InstanceType<typeof import("exceljs").Workbook>["worksheets"][number],
  fila: number,
  encabezados: Map<string, number>,
  encabezado: string,
  valor: ValorCelda,
): void {
  const columna = buscarColumna(encabezados, encabezado);
  if (columna) hoja.getRow(fila).getCell(columna).value = valor;
}

function valoresPlanilla(
  hojaAnual: InstanceType<
    typeof import("exceljs").Workbook
  >["worksheets"][number],
  hojaEjes: InstanceType<
    typeof import("exceljs").Workbook
  >["worksheets"][number],
  familia: Familia,
): string[] {
  if (!familia.idExterno) {
    console.warn(
      "[planillaLocal] No se escribieron fechas: la familia no tiene idExterno.",
      {familia: familia.nombre, fechaInicio: familia.fechaInicio},
    );
    return [];
  }
  const fechasReprogramadasExportadas: string[] = [];

  const cabecerasAnuales = mapaEncabezados(hojaAnual, FILA_ENCABEZADO_ANUAL);
  const idAnual = buscarColumna(cabecerasAnuales, "Id Familia");
  const nombreAnual = buscarColumna(cabecerasAnuales, "Nombre Familia");
  const representanteAnual = buscarColumna(
    cabecerasAnuales,
    "Representante de Familia",
  );
  if (!idAnual || !nombreAnual || !representanteAnual) {
    const error = "No se pudieron reconocer las columnas de la hoja anual.";
    console.error("[planillaLocal] Error al escribir fechas.", {
      familiaId: familia.idExterno,
      familia: familia.nombre,
      fila: FILA_ENCABEZADO_ANUAL,
      columnaId: idAnual,
      columnaNombre: nombreAnual,
      columnaRepresentante: representanteAnual,
      error,
    });
    throw new Error(error);
  }

  let filaAnual = buscarFilaPorId(
    hojaAnual,
    FILA_ENCABEZADO_ANUAL,
    idAnual,
    familia.idExterno,
  );
  const crearAnual =
    !filaAnual &&
    familia.fechaInicio?.startsWith(`${new Date().getFullYear()}-`);
  if (!filaAnual && crearAnual) {
    filaAnual = buscarFilaVacia(hojaAnual, FILA_ENCABEZADO_ANUAL, idAnual, [
      nombreAnual,
      representanteAnual,
    ]);
  }
  if (!filaAnual) {
    console.warn(
      "[planillaLocal] No se escribió la familia en la hoja anual.",
      {
        familiaId: familia.idExterno,
        familia: familia.nombre,
        fechaInicio: familia.fechaInicio,
        fila: undefined,
        columnaId: idAnual,
        error:
          "La familia no tiene fila existente y su fechaInicio no corresponde al año actual.",
      },
    );
  }
  if (filaAnual) {
    const filaAnualConfirmada = filaAnual;
    const fechasReprogramadas = fechasReprogramadasPorColumna(
      familia,
      columnasFechaPlanilla(hojaAnual),
    );
    const filaNueva = !hojaAnual.getRow(filaAnualConfirmada).getCell(idAnual)
      .value;
    if (filaNueva) {
      hojaAnual.getRow(filaAnualConfirmada).getCell(1).value =
        filaAnualConfirmada - FILA_ENCABEZADO_ANUAL;
      hojaAnual.getRow(filaAnualConfirmada).getCell(idAnual).value =
        familia.idExterno;
    }
    hojaAnual.getRow(filaAnualConfirmada).getCell(nombreAnual).value =
      familia.nombre;
    hojaAnual.getRow(filaAnualConfirmada).getCell(representanteAnual).value =
      familia.representante;
    escribirSiExiste(
      hojaAnual,
      filaAnualConfirmada,
      cabecerasAnuales,
      "N° Cohorte",
      familia.numeroCohorte ?? null,
    );
    hojaAnual
      .getRow(FILA_ENCABEZADO_ANUAL)
      .eachCell({includeEmpty: false}, (celda, columna) => {
        const encabezado = textoCelda(celda.value).trim();
        if (!/^S\d+/i.test(encabezado)) return;
        const clave = `columna-${columna}:${encabezado}`;
        const fecha =
          fechasReprogramadas.get(clave) ??
          familia.fechasAcompanamiento?.[clave];
        const celdaFecha = hojaAnual
          .getRow(filaAnualConfirmada)
          .getCell(columna);
        const fechaAnterior = fechaCelda(celdaFecha.value);
        const fechaReprogramada = fechasReprogramadas.get(clave);
        if (fechaReprogramada && fechaAnterior !== fechaReprogramada) {
          fechasReprogramadasExportadas.push(fechaReprogramada);
        }
        if (fecha) {
          const fechaEsValida = fechaCelda(fecha);
          if (!fechaEsValida) {
            console.error(
              "[planillaLocal] No se escribió una fecha inválida.",
              {
                familiaId: familia.idExterno,
                familia: familia.nombre,
                fila: filaAnualConfirmada,
                columna,
                encabezado,
                clave,
                fecha,
                error: "El valor no pudo convertirse a una fecha válida.",
              },
            );
          } else {
            celdaFecha.value = new Date(`${fechaEsValida}T12:00:00`);
            celdaFecha.numFmt = "dd-mm-yyyy";
            console.log("[planillaLocal] Fecha escrita.", {
              familiaId: familia.idExterno,
              familia: familia.nombre,
              fila: filaAnualConfirmada,
              columna,
              encabezado,
              clave,
              fecha: fechaEsValida,
            });
          }
        } else {
          celdaFecha.value = null;
          celdaFecha.numFmt = "dd-mm-yyyy";
          console.log("[planillaLocal] Fecha eliminada o sin valor.", {
            familiaId: familia.idExterno,
            familia: familia.nombre,
            fila: filaAnualConfirmada,
            columna,
            encabezado,
            clave,
            fecha: null,
          });
        }
      });
  }

  const cabecerasEjes = mapaEncabezados(hojaEjes, 1);
  const idEjes = buscarColumna(cabecerasEjes, "Id Familia");
  const nombreEjes = buscarColumna(cabecerasEjes, "Nombre Familia");
  const representanteEjes = buscarColumna(
    cabecerasEjes,
    "Representante de Familia",
  );
  if (!idEjes || !nombreEjes || !representanteEjes) {
    throw new Error("No se pudieron reconocer las columnas de la hoja EJES.");
  }

  let filaEjes = buscarFilaPorId(hojaEjes, 1, idEjes, familia.idExterno);
  const columnaFechaEjes = buscarColumna(cabecerasEjes, "Fecha eje");
  if (
    filaEjes &&
    columnaFechaEjes &&
    !fechaCelda(
      hojaEjes.getRow(filaEjes).getCell(columnaFechaEjes).value,
    )?.startsWith(`${new Date().getFullYear()}-`)
  ) {
    filaEjes = undefined;
  }
  const crearEjes =
    !filaEjes &&
    familia.fechaInicio?.startsWith(`${new Date().getFullYear()}-`);
  if (!filaEjes && crearEjes) {
    filaEjes = buscarFilaVacia(hojaEjes, 1, idEjes, [
      nombreEjes,
      representanteEjes,
    ]);
  }
  if (filaEjes) {
    const filaNueva = !hojaEjes.getRow(filaEjes).getCell(idEjes).value;
    if (filaNueva) {
      hojaEjes.getRow(filaEjes).getCell(1).value = filaEjes - 1;
      hojaEjes.getRow(filaEjes).getCell(idEjes).value = familia.idExterno;
    }
    hojaEjes.getRow(filaEjes).getCell(nombreEjes).value = familia.nombre;
    hojaEjes.getRow(filaEjes).getCell(representanteEjes).value =
      familia.representante;
    escribirSiExiste(
      hojaEjes,
      filaEjes,
      cabecerasEjes,
      "Teléfono",
      familia.telefono,
    );
    escribirSiExiste(
      hojaEjes,
      filaEjes,
      cabecerasEjes,
      "Dirección",
      familia.direccion,
    );
    escribirSiExiste(
      hojaEjes,
      filaEjes,
      cabecerasEjes,
      "Fecha eje",
      familia.fechaInicio ? new Date(`${familia.fechaInicio}T12:00:00`) : null,
    );
  }
  return fechasReprogramadasExportadas;
}

let importandoPlanilla = false;
let ultimaHuella = "";
let cambiosLocalesPendientes = false;

export function esImportacionPlanillaLocal(): boolean {
  return importandoPlanilla;
}

export function marcarCambioLocalPlanilla(): void {
  cambiosLocalesPendientes = true;
  emitirEstado(
    "pendiente",
    "Hay cambios pendientes. Sincroniza para guardarlos en la planilla local.",
  );
}

export async function importarDesdePlanillaLocal(): Promise<{
  creadas: number;
  actualizadas: number;
}> {
  const ruta = obtenerRutaPlanillaLocal();
  if (!ruta) throw new Error("Primero selecciona una planilla local.");

  const {hojaAnual, hojaEjes} = await cargarLibro(ruta);
  const importadas = new Map<string, FamiliaImportada>();
  importarHojaEjes(hojaEjes, importadas);
  importarHojaAnual(hojaAnual, importadas);

  importandoPlanilla = true;
  try {
    const resultado = await importarFamiliasPlanilla([...importadas.values()]);
    ultimaHuella = await huellaArchivo(ruta);
    localStorage.setItem(CLAVE_HUELLA, ultimaHuella);
    cambiosLocalesPendientes = false;
    return resultado;
  } finally {
    importandoPlanilla = false;
  }
}

export async function exportarAPlanillaLocal(): Promise<number> {
  const ruta = obtenerRutaPlanillaLocal();
  if (!ruta) return 0;
  const {libro, hojaAnual, hojaEjes} = await cargarLibro(ruta);
  const huellaAntes = await huellaLibro(hojaAnual, hojaEjes);
  const familias = await leerFamilias();
  const fechasReprogramadas = familias.flatMap((familia) =>
    valoresPlanilla(hojaAnual, hojaEjes, familia),
  );
  ultimaHuella = await huellaLibro(hojaAnual, hojaEjes);
  if (ultimaHuella !== huellaAntes) {
    const buffer = await libro.xlsx.writeBuffer();
    await writeBinaryFile(ruta, Array.from(new Uint8Array(buffer)));
    fechasReprogramadas.forEach((fecha) =>
      console.log("Fecha reprogramada sincronizada en Excel:", fecha),
    );
  }
  localStorage.setItem(CLAVE_HUELLA, ultimaHuella);
  cambiosLocalesPendientes = false;
  return familias.filter(
    (familia) =>
      !familia.idExterno &&
      familia.fechaInicio?.startsWith(`${new Date().getFullYear()}-`),
  ).length;
}

function mismaRuta(rutaA: string, rutaB: string): boolean {
  const normalizar = (ruta: string) =>
    ruta.replace(/\//g, "\\").replace(/\\+$/, "").toLocaleLowerCase();
  return normalizar(rutaA) === normalizar(rutaB);
}

export async function exportarCopiaPlanillaLocal(
  rutaDestino: string,
): Promise<boolean> {
  const rutaFuente = obtenerRutaPlanillaLocal();
  if (!rutaFuente) return false;
  if (mismaRuta(rutaFuente, rutaDestino)) {
    await exportarAPlanillaLocal();
    return true;
  }

  const {libro, hojaAnual, hojaEjes} = await cargarLibro(rutaFuente);
  const familias = await leerFamilias();
  const fechasReprogramadas = familias.flatMap((familia) =>
    valoresPlanilla(hojaAnual, hojaEjes, familia),
  );
  const buffer = await libro.xlsx.writeBuffer();
  await writeBinaryFile(rutaDestino, Array.from(new Uint8Array(buffer)));
  fechasReprogramadas.forEach((fecha) =>
    console.log("Fecha reprogramada sincronizada en Excel:", fecha),
  );
  return true;
}

export async function conectarPlanillaLocal(): Promise<{
  ruta: string;
  creadas: number;
  actualizadas: number;
} | null> {
  const seleccion = await open({
    multiple: false,
    filters: [{name: "Excel", extensions: ["xlsx"]}],
  });
  if (typeof seleccion !== "string") return null;

  const rutaAnterior = obtenerRutaPlanillaLocal();
  const huellaAnterior = localStorage.getItem(CLAVE_HUELLA);
  localStorage.setItem(CLAVE_RUTA, seleccion);
  emitirEstado("sincronizando", "Importando registros de la planilla local…");
  try {
    const importacion = await importarDesdePlanillaLocal();
    const omitidas = await exportarAPlanillaLocal();
    window.dispatchEvent(new Event("planilla-local-conectada"));
    emitirEstado(
      "sincronizado",
      `Planilla conectada. ${importacion.creadas} familias creadas y ${importacion.actualizadas} actualizadas.${omitidas ? ` ${omitidas} familias sin ID externo no se exportaron.` : ""}`,
    );
    return {ruta: seleccion, ...importacion};
  } catch (error) {
    if (rutaAnterior) localStorage.setItem(CLAVE_RUTA, rutaAnterior);
    else localStorage.removeItem(CLAVE_RUTA);
    if (huellaAnterior) localStorage.setItem(CLAVE_HUELLA, huellaAnterior);
    else localStorage.removeItem(CLAVE_HUELLA);
    emitirEstado("error", `No se pudo conectar la planilla: ${String(error)}`);
    throw error;
  }
}

export async function sincronizarPlanillaDesdeApp(): Promise<void> {
  const ruta = obtenerRutaPlanillaLocal();
  if (!ruta) return;
  const huellaActual = await huellaArchivo(ruta);
  const huellaConocida =
    ultimaHuella || localStorage.getItem(CLAVE_HUELLA) || "";
  if (huellaConocida && huellaActual !== huellaConocida) {
    cambiosLocalesPendientes = true;
    emitirEstado(
      "conflicto",
      "La planilla también cambió. Elige si conservar los datos de la app o los del Excel.",
    );
    return;
  }

  emitirEstado("sincronizando", "Guardando cambios en la planilla local…");
  const omitidas = await exportarAPlanillaLocal();
  emitirEstado(
    "sincronizado",
    `Cambios guardados en la planilla local.${omitidas ? ` ${omitidas} familias sin ID externo no se exportaron.` : ""}`,
  );
  window.dispatchEvent(new Event("planilla-local-sincronizada"));
}

export async function revisarCambiosPlanillaLocal(): Promise<void> {
  const ruta = obtenerRutaPlanillaLocal();
  if (!ruta) return;

  const huellaActual = await huellaArchivo(ruta);
  const huellaConocida =
    ultimaHuella || localStorage.getItem(CLAVE_HUELLA) || "";
  if (!huellaConocida) {
    ultimaHuella = huellaActual;
    localStorage.setItem(CLAVE_HUELLA, huellaActual);
    return;
  }
  if (huellaActual === huellaConocida) return;

  if (cambiosLocalesPendientes) {
    emitirEstado(
      "conflicto",
      "La app y el Excel tienen cambios simultáneos; elige qué versión conservar.",
    );
    return;
  }

  emitirEstado("sincronizando", "Importando cambios del Excel…");
  try {
    const resultado = await importarDesdePlanillaLocal();
    emitirEstado(
      "sincronizado",
      `Excel actualizado: ${resultado.actualizadas} familias sincronizadas.`,
    );
  } catch (error) {
    emitirEstado(
      "error",
      `No se pudieron leer cambios del Excel: ${String(error)}`,
    );
  }
}

export async function resolverConflictoPlanilla(
  version: "app" | "excel",
): Promise<void> {
  if (version === "app") {
    const omitidas = await exportarAPlanillaLocal();
    window.dispatchEvent(new Event("planilla-local-sincronizada"));
    emitirEstado(
      "sincronizado",
      `Se conservaron los datos de la app.${omitidas ? ` ${omitidas} familias sin ID externo no se exportaron.` : ""}`,
    );
    return;
  }
  const resultado = await importarDesdePlanillaLocal();
  emitirEstado(
    "sincronizado",
    `Se conservaron los datos del Excel (${resultado.actualizadas} familias actualizadas).`,
  );
}
