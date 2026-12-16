import {
  getGoogleConnectionStatus,
  getSpreadsheet,
  readGoogleSheet,
  writeGoogleSheet,
} from "../services/google";
import type {GoogleCell, GoogleRows} from "../types/google";
import {leerEtiquetas} from "./etiquetas";
import {
  leerFamilias,
  reemplazarFamilias,
  type Familia,
} from "./familias";
import {
  numeroMesEncabezado,
  resolverClavesFechaPlanillaSesion,
  type ColumnaFechaPlanillaSesion,
} from "./planillaLocal";
import {calcularSesionesRutaRegular, toDateKey} from "./rutaRegular";

const RANGO_FAMILIAS = "Familias!A2:N";
const RANGO_CABECERAS_ACOMPANAMIENTOS = "Acompañamientos!A3:AJ4";
const RANGO_ACOMPANAMIENTOS = "Acompañamientos!A5:AJ";
const COLUMNAS_FAMILIAS = 14;
const COLUMNAS_ACOMPANAMIENTOS = 36;

function textoCelda(valor: GoogleCell | undefined): string {
  return valor == null ? "" : String(valor).trim();
}

function normalizarFila(fila: GoogleCell[], columnas: number): GoogleCell[] {
  return Array.from({length: columnas}, (_, indice) => fila[indice] ?? "");
}

function filaVacia(fila: GoogleCell[]): boolean {
  return fila.every((valor) => textoCelda(valor) === "");
}

function fechaISO(valor: GoogleCell | undefined): string | undefined {
  const texto = textoCelda(valor);
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(texto);
  const local = /^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/.exec(texto);
  const partes = iso
    ? [Number(iso[1]), Number(iso[2]), Number(iso[3])]
    : local
      ? [Number(local[3]), Number(local[2]), Number(local[1])]
      : null;

  if (!partes) return undefined;
  const [year, month, day] = partes;
  const fecha = new Date(Date.UTC(year, month - 1, day));
  if (
    fecha.getUTCFullYear() !== year ||
    fecha.getUTCMonth() !== month - 1 ||
    fecha.getUTCDate() !== day
  ) {
    return undefined;
  }
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function etiquetasDesdeCelda(valor: GoogleCell | undefined): string[] {
  const texto = textoCelda(valor);
  return texto
    ? texto
        .split(/[,;|\n]/)
        .map((etiqueta) => etiqueta.trim())
        .filter(Boolean)
    : [];
}

function siguienteNumeroFamilia(reservados: Set<number>): number {
  let numero = 1;
  while (reservados.has(numero)) numero += 1;
  reservados.add(numero);
  return numero;
}

function columnasAcompanamientos(
  filasCabecera: GoogleRows,
): ColumnaFechaPlanillaSesion[] {
  const meses = normalizarFila(filasCabecera[0] ?? [], COLUMNAS_ACOMPANAMIENTOS);
  const encabezados = normalizarFila(
    filasCabecera[1] ?? [],
    COLUMNAS_ACOMPANAMIENTOS,
  );
  let mesActual: number | undefined;

  return encabezados.flatMap((valor, indice) => {
    mesActual = numeroMesEncabezado(meses[indice]) ?? mesActual;
    const encabezado = textoCelda(valor);
    if (!/^S\d+/i.test(encabezado)) return [];
    return [{
      columna: indice + 1,
      encabezado,
      mes: mesActual,
    }];
  });
}

function fechaAcompanamiento(
  fila: GoogleCell[],
  clave: string | undefined,
): string | undefined {
  const coincidencia = /^columna-(\d+):/.exec(clave ?? "");
  if (!coincidencia) return undefined;
  return fechaISO(fila[Number(coincidencia[1]) - 1]);
}

function importarFechasAcompanamiento(
  familia: Familia,
  fila: GoogleCell[],
  columnas: ColumnaFechaPlanillaSesion[],
): Familia {
  const fechasAcompanamiento = {...(familia.fechasAcompanamiento ?? {})};
  for (const {columna, encabezado} of columnas) {
    const fecha = fechaISO(fila[columna - 1]);
    fechasAcompanamiento[`columna-${columna}:${encabezado}`] = fecha ?? "";
  }

  const familiaConFechas = {...familia, fechasAcompanamiento};
  const sesiones = calcularSesionesRutaRegular([familiaConFechas]).get(
    familia.id,
  ) ?? [];
  const sesionesRealizadas = new Set(familia.sesionesRealizadas ?? []);
  const sesionesASLRealizadas = new Set(
    familia.sesionesASLRealizadas ?? [],
  );

  for (const sesion of sesiones) {
    const claves = resolverClavesFechaPlanillaSesion(sesion, columnas);
    if (claves.aps) {
      const fechaOriginal = toDateKey(sesion.fechaOriginal);
      const fecha = fechaAcompanamiento(fila, claves.aps);
      if (fecha) {
        sesionesRealizadas.add(fechaOriginal);
        fechasAcompanamiento[`sesion-aps:${fechaOriginal}`] = fecha;
      } else {
        sesionesRealizadas.delete(fechaOriginal);
        delete fechasAcompanamiento[`sesion-aps:${fechaOriginal}`];
      }
    }
    if (claves.asl && sesion.fechaOriginalASL) {
      const fechaOriginal = toDateKey(sesion.fechaOriginalASL);
      const fecha = fechaAcompanamiento(fila, claves.asl);
      if (fecha) {
        sesionesASLRealizadas.add(fechaOriginal);
        fechasAcompanamiento[`sesion-asl:${fechaOriginal}`] = fecha;
      } else {
        sesionesASLRealizadas.delete(fechaOriginal);
        delete fechasAcompanamiento[`sesion-asl:${fechaOriginal}`];
      }
    }
  }

  return {
    ...familiaConFechas,
    sesionesRealizadas: [...sesionesRealizadas],
    sesionesASLRealizadas: [...sesionesASLRealizadas],
  };
}

function buscarFamiliaExistente(
  familias: Familia[],
  idRemoto: string,
): Familia | undefined {
  return familias.find(
    (familia) =>
      familia.datosGoogleSheets?.idRemoto === idRemoto ||
      (!familia.datosGoogleSheets && familia.id === idRemoto),
  );
}

export async function importarFamiliasDesdeGoogle(
  spreadsheetId: string,
): Promise<number> {
  const [
    filasFamilias,
    filasCabeceraAcompanamientos,
    filasAcompanamientos,
    familiasExistentes,
  ] = await Promise.all([
    readGoogleSheet(spreadsheetId, RANGO_FAMILIAS),
    readGoogleSheet(spreadsheetId, RANGO_CABECERAS_ACOMPANAMIENTOS),
    readGoogleSheet(spreadsheetId, RANGO_ACOMPANAMIENTOS),
    leerFamilias(),
  ]);
  const columnas = columnasAcompanamientos(filasCabeceraAcompanamientos);

  const filasValidas = filasFamilias.filter((fila) => !filaVacia(fila));
  if (filasValidas.length === 0) return 0;

  const ids = new Set<string>();
  const numeros = new Set<number>();
  const filasPreparadas = filasValidas.map((fila, indice) => {
    const filaFamilia = normalizarFila(fila, COLUMNAS_FAMILIAS);
    const idRemoto = textoCelda(filaFamilia[2]);
    const nombre = textoCelda(filaFamilia[0]);
    if (!idRemoto || !nombre) {
      throw new Error(
        `La fila ${indice + 2} de Familias requiere Nombre e ID.`,
      );
    }
    if (ids.has(idRemoto)) {
      throw new Error(
        `El ID "${idRemoto}" está repetido en la pestaña Familias.`,
      );
    }
    ids.add(idRemoto);

    const anterior = buscarFamiliaExistente(familiasExistentes, idRemoto);
    let numeroFamilia = anterior?.numeroFamilia;
    if (!numeroFamilia || numeros.has(numeroFamilia)) {
      numeroFamilia = siguienteNumeroFamilia(numeros);
    } else {
      numeros.add(numeroFamilia);
    }

    const familia: Familia = {
      ...(anterior ?? {}),
      id: anterior?.id ?? crypto.randomUUID(),
      numeroFamilia,
      nombre,
      representante: textoCelda(filaFamilia[1]),
      numeroCohorte: anterior?.numeroCohorte,
      telefono: anterior?.telefono ?? "",
      direccion: anterior?.direccion ?? "",
      ninoSano: anterior?.ninoSano ?? false,
      ninoSanoAcreditado: anterior?.ninoSanoAcreditado ?? false,
      fechaInicioAcreditacionNinoSano:
        anterior?.fechaInicioAcreditacionNinoSano,
      fechaInicio: fechaISO(filaFamilia[3]) ?? anterior?.fechaInicio,
      etiquetas: etiquetasDesdeCelda(filaFamilia[4]),
      datosGoogleSheets: {
        spreadsheetId,
        idRemoto,
        filaFamilias: filaFamilia,
      },
    };
    return {familia};
  });

  const filasPorId = new Map(
    filasAcompanamientos
      .filter((fila) => !filaVacia(fila))
      .map((fila) => {
        const filaNormalizada = normalizarFila(
          fila,
          COLUMNAS_ACOMPANAMIENTOS,
        );
        return [textoCelda(filaNormalizada[1]), filaNormalizada] as const;
      }),
  );
  const familias = filasPreparadas.map(({familia}) => {
    const idRemoto = familia.datosGoogleSheets?.idRemoto;
    const filaAcompanamiento = idRemoto
      ? filasPorId.get(idRemoto)
      : undefined;
    if (!filaAcompanamiento) return familia;
    const cohorte = textoCelda(filaAcompanamiento[4]);
    const familiaConCohorte = {
      ...familia,
      numeroCohorte: cohorte || familia.numeroCohorte,
    };
    return importarFechasAcompanamiento(
      familiaConCohorte,
      filaAcompanamiento,
      columnas,
    );
  });

  await reemplazarFamilias(familias);
  return familias.length;
}

export async function sincronizarFamiliasDesdeGoogle(): Promise<number | null> {
  const [estado, spreadsheetId] = await Promise.all([
    getGoogleConnectionStatus(),
    getSpreadsheet(),
  ]);
  if (!estado.connected || !spreadsheetId) return null;
  return importarFamiliasDesdeGoogle(spreadsheetId);
}

function filasFamiliasParaGuardar(
  familias: Familia[],
  nombresEtiquetas: Map<string, string>,
  spreadsheetId: string,
  filasActuales: GoogleRows,
): GoogleRows {
  const filas = filasActuales.map((fila) =>
    normalizarFila(fila, COLUMNAS_FAMILIAS),
  );
  const indicesPorId = new Map<string, number>();
  filas.forEach((fila, indice) => {
    const idRemoto = textoCelda(fila[2]);
    if (!idRemoto) return;
    if (indicesPorId.has(idRemoto)) {
      throw new Error(
        `El ID "${idRemoto}" está repetido en la pestaña Familias.`,
      );
    }
    indicesPorId.set(idRemoto, indice);
  });

  const idsLocales = new Set<string>();
  for (const familia of familias) {
    const datos =
      familia.datosGoogleSheets?.spreadsheetId === spreadsheetId
        ? familia.datosGoogleSheets
        : undefined;
    const idRemoto = datos?.idRemoto ?? familia.id;
    if (idsLocales.has(idRemoto)) {
      throw new Error(`El ID "${idRemoto}" está repetido en los datos locales.`);
    }
    idsLocales.add(idRemoto);

    const indiceExistente = indicesPorId.get(idRemoto);
    const fila = normalizarFila(
      indiceExistente === undefined
        ? datos?.filaFamilias ?? []
        : filas[indiceExistente],
      COLUMNAS_FAMILIAS,
    );
    fila[0] = familia.nombre;
    fila[1] = familia.representante;
    fila[2] = idRemoto;
    if (familia.fechaInicio) {
      fila[3] = familia.fechaInicio;
    } else if (fechaISO(fila[3])) {
      fila[3] = "";
    }
    fila[4] = (familia.etiquetas ?? [])
      .map((id) => nombresEtiquetas.get(id) ?? id)
      .join(", ");

    if (indiceExistente === undefined) {
      indicesPorId.set(idRemoto, filas.length);
      filas.push(fila);
    } else {
      filas[indiceExistente] = fila;
    }
  }

  return filas;
}

function filasAcompanamientosParaGuardar(
  familias: Familia[],
  spreadsheetId: string,
  filasActuales: GoogleRows,
  columnas: ColumnaFechaPlanillaSesion[],
): GoogleRows {
  const filas = filasActuales.map((fila) =>
    normalizarFila(fila, COLUMNAS_ACOMPANAMIENTOS),
  );
  const indicesPorId = new Map<string, number>();
  filas.forEach((fila, indice) => {
    const idRemoto = textoCelda(fila[1]);
    if (!idRemoto) return;
    if (indicesPorId.has(idRemoto)) {
      throw new Error(
        `El ID "${idRemoto}" está repetido en la pestaña Acompañamientos.`,
      );
    }
    indicesPorId.set(idRemoto, indice);
  });
  const numeroMayor = filasActuales.reduce(
    (mayor, fila) => Math.max(mayor, Number(textoCelda(fila[0])) || 0),
    0,
  );
  let siguienteNumero = numeroMayor + 1;
  const idsLocales = new Set<string>();

  for (const familia of familias) {
    const datos =
      familia.datosGoogleSheets?.spreadsheetId === spreadsheetId
        ? familia.datosGoogleSheets
        : undefined;
    const idRemoto = datos?.idRemoto ?? familia.id;
    if (idsLocales.has(idRemoto)) {
      throw new Error(
        `El ID "${idRemoto}" está repetido en los datos locales.`,
      );
    }
    idsLocales.add(idRemoto);

    const indiceExistente = indicesPorId.get(idRemoto);
    const original =
      indiceExistente === undefined ? undefined : filas[indiceExistente];
    const fila = normalizarFila(original ?? [], COLUMNAS_ACOMPANAMIENTOS);
    if (indiceExistente !== undefined) {
      fila[0] = original?.[0] ?? "";
    } else {
      fila[0] = siguienteNumero;
      siguienteNumero += 1;
    }
    fila[1] = idRemoto;
    fila[2] = familia.nombre;
    fila[3] = familia.representante;
    fila[4] = familia.numeroCohorte ?? fila[4] ?? "";

    const sesiones = calcularSesionesRutaRegular([familia]).get(familia.id) ?? [];
    for (const sesion of sesiones) {
      const claves = resolverClavesFechaPlanillaSesion(sesion, columnas);
      for (const [tipo, clave] of [
        ["aps", claves.aps],
        ["asl", claves.asl],
      ] as const) {
        if (!clave) continue;
        const columna = columnas.find(
          ({columna, encabezado}) =>
            clave === `columna-${columna}:${encabezado}`,
        );
        if (!columna) continue;

        const fechaOriginal =
          tipo === "aps"
            ? toDateKey(sesion.fechaOriginal)
            : sesion.fechaOriginalASL
              ? toDateKey(sesion.fechaOriginalASL)
              : undefined;
        if (!fechaOriginal) continue;
        const realizadas =
          tipo === "aps"
            ? familia.sesionesRealizadas
            : familia.sesionesASLRealizadas;
        const realizada = realizadas?.includes(fechaOriginal) ?? false;
        const claveRealizacion = `sesion-${tipo}:${fechaOriginal}`;
        const fechaGuardada =
          familia.fechasAcompanamiento?.[claveRealizacion] ??
          familia.fechasAcompanamiento?.[clave];
        const fechaActual = fechaISO(fila[columna.columna - 1]);
        fila[columna.columna - 1] = realizada
          ? fechaGuardada || fechaActual || toDateKey(new Date())
          : "";
      }
    }

    if (indiceExistente === undefined) {
      indicesPorId.set(idRemoto, filas.length);
      filas.push(fila);
    } else {
      filas[indiceExistente] = fila;
    }
  }

  return filas;
}

export async function sincronizarFamiliasEnGoogle(): Promise<void> {
  const [estado, spreadsheetId, familias] = await Promise.all([
    getGoogleConnectionStatus(),
    getSpreadsheet(),
    leerFamilias(),
  ]);
  if (!estado.connected || !spreadsheetId) return;

  const etiquetas = await leerEtiquetas();
  const nombresEtiquetas = new Map(
    etiquetas.map((etiqueta) => [etiqueta.id, etiqueta.nombre]),
  );
  const [filasActuales, filasCabeceraAcompanamientos, filasActualesAcompanamientos] =
    await Promise.all([
      readGoogleSheet(spreadsheetId, RANGO_FAMILIAS),
      readGoogleSheet(spreadsheetId, RANGO_CABECERAS_ACOMPANAMIENTOS),
      readGoogleSheet(spreadsheetId, RANGO_ACOMPANAMIENTOS),
    ]);
  const columnas = columnasAcompanamientos(filasCabeceraAcompanamientos);
  const filasFamilias = filasFamiliasParaGuardar(
    familias,
    nombresEtiquetas,
    spreadsheetId,
    filasActuales,
  );
  const filasParaEscribir: GoogleRows = Array.from(
    {length: Math.max(filasFamilias.length, filasActuales.length)},
    (_, indice) =>
      filasFamilias[indice] ??
      Array.from({length: COLUMNAS_FAMILIAS}, () => ""),
  );
  const filasAcompanamientos = filasAcompanamientosParaGuardar(
    familias,
    spreadsheetId,
    filasActualesAcompanamientos,
    columnas,
  );
  const filasAcompanamientosParaEscribir: GoogleRows = Array.from(
    {
      length: Math.max(
        filasAcompanamientos.length,
        filasActualesAcompanamientos.length,
      ),
    },
    (_, indice) =>
      filasAcompanamientos[indice] ??
      Array.from({length: COLUMNAS_ACOMPANAMIENTOS}, () => ""),
  );

  if (filasParaEscribir.length > 0) {
    await writeGoogleSheet(
      spreadsheetId,
      `Familias!A2:N${filasParaEscribir.length + 1}`,
      filasParaEscribir,
    );
  }
  if (filasAcompanamientosParaEscribir.length > 0) {
    await writeGoogleSheet(
      spreadsheetId,
      `Acompañamientos!A5:AJ${filasAcompanamientosParaEscribir.length + 4}`,
      filasAcompanamientosParaEscribir,
    );
  }
}
