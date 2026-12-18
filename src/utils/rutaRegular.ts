import type { Familia } from './familias'

export interface SesionProgramada {
  familia: Familia
  etapa: EtapaRutaRegular
  numeroSesion: number
  numeroMes: number
  fecha: Date
  fechaOriginal: Date
  realizada: boolean
  esAPS: boolean
  esASL: boolean
  realizadaAPS?: boolean
  realizadaASL?: boolean
  fechaOriginalASL?: Date
  numeroMesASL?: number
}

export function obtenerClaveSesion(sesion: SesionProgramada) {
  return [
    sesion.familia.id,
    sesion.esAPS ? toDateKey(sesion.fechaOriginal) : '-',
    sesion.esASL && sesion.fechaOriginalASL
      ? toDateKey(sesion.fechaOriginalASL)
      : '-',
  ].join(':')
}

export type EtapaRutaRegular = 1 | 2 | 3 | 4
export const SESIONES_POR_ETAPA: Record<EtapaRutaRegular, number> = {
  1: 1,
  2: 5,
  3: 8,
  4: 1,
}

export interface FamiliaEnEtapa {
  familia: Familia
  etapa: EtapaRutaRegular
  numeroMes: number
}

export type NivelAlertaNinoSano =
  | 'normal'
  | 'amarilla'
  | 'roja'
  | 'prioridad'

export interface AlertaNinoSano {
  familia: Familia
  id: string
  nombre: string
  fechaInicio: Date | null
  fechaLimite: Date | null
  diasRestantes: number | null
  nivel: NivelAlertaNinoSano
}

function toDateKey(date: Date) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function parseDateKey(dateKey: string) {
  const [year, month, day] = dateKey.split('-').map(Number)
  const date = new Date(year, month - 1, day)

  if (
    Number.isNaN(date.getTime()) ||
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day
  ) {
    return null
  }

  return date
}

function mondayOf(date: Date) {
  const monday = new Date(date.getFullYear(), date.getMonth(), date.getDate())
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7))
  return monday
}

function sumarMeses(fecha: Date, meses: number) {
  const dia = fecha.getDate()
  const primerDiaMesDestino = new Date(
    fecha.getFullYear(),
    fecha.getMonth() + meses,
    1
  )
  const ultimoDiaMesDestino = new Date(
    primerDiaMesDestino.getFullYear(),
    primerDiaMesDestino.getMonth() + 1,
    0
  ).getDate()
  primerDiaMesDestino.setDate(Math.min(dia, ultimoDiaMesDestino))
  return primerDiaMesDestino
}

export function obtenerFechaLimiteAcreditacionNinoSano(
  fechaInicio: string
): Date | null {
  const inicio = parseDateKey(fechaInicio)
  return inicio ? sumarMeses(inicio, 2) : null
}

function calcularAlertaDeAcreditacionNinoSano(
  familia: Familia,
  id: string,
  nombre: string,
  acreditada: boolean,
  fechaInicioClave: string | undefined,
  fechaActual = new Date()
): AlertaNinoSano | null {
  if (acreditada) return null
  const fechaInicio = fechaInicioClave
    ? parseDateKey(fechaInicioClave)
    : null

  const hoy = new Date(
    fechaActual.getFullYear(),
    fechaActual.getMonth(),
    fechaActual.getDate()
  )
  let nivel: NivelAlertaNinoSano = 'normal'
  const fechaLimite = fechaInicio ? sumarMeses(fechaInicio, 2) : null
  const diasRestantes = fechaLimite
    ? Math.round(
        (fechaLimite.getTime() - hoy.getTime()) / (24 * 60 * 60 * 1000)
      )
    : null

  if (fechaInicio && fechaLimite && hoy >= fechaInicio) {
    const fechaInicioPrioridad = new Date(fechaLimite)
    fechaInicioPrioridad.setDate(fechaInicioPrioridad.getDate() - 7)
    const fechaInicioRoja = new Date(fechaLimite)
    fechaInicioRoja.setDate(fechaInicioRoja.getDate() - 14)
    const fechaInicioAmarilla = sumarMeses(fechaLimite, -1)

    if (hoy >= fechaInicioPrioridad) nivel = 'prioridad'
    else if (hoy >= fechaInicioRoja) nivel = 'roja'
    else if (hoy >= fechaInicioAmarilla) nivel = 'amarilla'
  }

  return { familia, id, nombre, fechaInicio, fechaLimite, diasRestantes, nivel }
}

export function calcularAlertasNinoSano(
  familia: Familia,
  fechaActual = new Date()
): AlertaNinoSano[] {
  if (!familia.ninoSano) return []

  const alertas = [
    calcularAlertaDeAcreditacionNinoSano(
      familia,
      'acreditacion-1',
      'Acreditación 1',
      familia.ninoSanoAcreditado,
      familia.fechaInicioAcreditacionNinoSano,
      fechaActual
    ),
    ...(familia.acreditacionesAdicionalesNinoSano ?? []).map(
      (acreditacion, indice) =>
        calcularAlertaDeAcreditacionNinoSano(
          familia,
          `acreditacion-${indice + 2}`,
          `Acreditación ${indice + 2}`,
          acreditacion.acreditada,
          acreditacion.fechaInicio,
          fechaActual
        )
    ),
  ]

  return alertas
    .filter((alerta): alerta is AlertaNinoSano => alerta !== null)
    .sort(
      (a, b) =>
        (a.diasRestantes ?? Number.MAX_SAFE_INTEGER) -
        (b.diasRestantes ?? Number.MAX_SAFE_INTEGER)
    )
}

export function calcularAlertaNinoSano(
  familia: Familia,
  fechaActual = new Date()
): AlertaNinoSano | null {
  return calcularAlertasNinoSano(familia, fechaActual)[0] ?? null
}

function obtenerNumeroMes(fechaInicio: Date, fecha: Date) {
  if (fecha < fechaInicio) return null

  let mesesCompletos =
    (fecha.getFullYear() - fechaInicio.getFullYear()) * 12 +
    fecha.getMonth() -
    fechaInicio.getMonth()

  if (fecha < sumarMeses(fechaInicio, mesesCompletos)) {
    mesesCompletos -= 1
  }

  const numeroMes = mesesCompletos + 1
  return numeroMes <= 25 ? numeroMes : null
}

function etapaPorMes(numeroMes: number): EtapaRutaRegular {
  if (numeroMes === 1) return 1
  if (numeroMes <= 3) return 2
  if (numeroMes <= 23) return 3
  return 4
}

function agregarDias(fecha: Date, dias: number) {
  const resultado = new Date(fecha)
  resultado.setDate(resultado.getDate() + dias)
  return resultado
}

export function calcularEtapasRutaRegular(
  familias: Familia[],
  lunesDeSemana: Date
): FamiliaEnEtapa[] {
  const domingoDeSemana = new Date(lunesDeSemana)
  domingoDeSemana.setDate(domingoDeSemana.getDate() + 6)

  return familias.flatMap((familia) => {
    if (familia.archivada === true || !familia.fechaInicio) return []

    const fechaInicio = parseDateKey(familia.fechaInicio)
    if (!fechaInicio) return []

    const numeroMes = obtenerNumeroMes(fechaInicio, domingoDeSemana)
    if (numeroMes === null) return []

    return [{ familia, etapa: etapaPorMes(numeroMes), numeroMes }]
  })
}

export function calcularSesionesRutaRegular(
  familias: Familia[]
): Map<string, SesionProgramada[]> {
  const visitas = new Map<string, SesionProgramada>()
  const agregarSesion = (
    familia: Familia,
    fechaOriginal: Date,
    etapa: EtapaRutaRegular,
    numeroSesion: number,
    numeroMes: number,
    tipo: 'APS' | 'ASL'
  ) => {
    const fechaOriginalKey = toDateKey(fechaOriginal)
    const reprogramaciones =
      tipo === 'APS'
        ? familia.sesionesReprogramadas
        : familia.sesionesASLReprogramadas
    const fechaReprogramada = reprogramaciones?.find(
      (sesion) => sesion.fechaOriginal === fechaOriginalKey
    )
    const fecha = fechaReprogramada
      ? parseDateKey(fechaReprogramada.fechaNueva) ?? fechaOriginal
      : fechaOriginal
    const clave = `${familia.id}:${tipo}:${fechaOriginalKey}`
    const realizada =
      tipo === 'APS'
        ? familia.sesionesRealizadas?.includes(fechaOriginalKey) ?? false
        : familia.sesionesASLRealizadas?.includes(fechaOriginalKey) ?? false

    visitas.set(clave, {
      familia,
      etapa,
      numeroSesion: tipo === 'APS' ? numeroSesion : 0,
      numeroMes,
      fecha: new Date(fecha),
      fechaOriginal: new Date(fechaOriginal),
      realizada,
      esAPS: tipo === 'APS',
      esASL: tipo === 'ASL',
      realizadaAPS: tipo === 'APS' ? realizada : undefined,
      realizadaASL: tipo === 'ASL' ? realizada : undefined,
      fechaOriginalASL: tipo === 'ASL' ? new Date(fechaOriginal) : undefined,
      numeroMesASL: tipo === 'ASL' ? numeroMes : undefined,
    })
  }

  for (const familia of familias) {
    if (familia.archivada === true || !familia.fechaInicio) continue

    const fechaInicio = parseDateKey(familia.fechaInicio)
    if (!fechaInicio) continue

    agregarSesion(familia, fechaInicio, 1, 1, 1, 'APS')

    const inicioEtapaDos = sumarMeses(fechaInicio, 1)
    for (let indiceSesion = 0; indiceSesion < SESIONES_POR_ETAPA[2]; indiceSesion += 1) {
      const fechaSesion = agregarDias(inicioEtapaDos, indiceSesion * 14)
      agregarSesion(
        familia,
        fechaSesion,
        2,
        SESIONES_POR_ETAPA[1] + indiceSesion + 1,
        obtenerNumeroMes(fechaInicio, fechaSesion) ?? 2,
        'APS'
      )
    }

    const mesesEtapaTres = [4, 6, 8, 10, 13, 16, 19, 22]
    for (const [indiceSesion, numeroMes] of mesesEtapaTres.entries()) {
      agregarSesion(
        familia,
        sumarMeses(fechaInicio, numeroMes - 1),
        3,
        SESIONES_POR_ETAPA[1] + SESIONES_POR_ETAPA[2] + indiceSesion + 1,
        numeroMes,
        'APS'
      )
    }

    agregarSesion(
      familia,
      sumarMeses(fechaInicio, 23),
      4,
      SESIONES_POR_ETAPA[1] +
        SESIONES_POR_ETAPA[2] +
        SESIONES_POR_ETAPA[3] +
        1,
      24,
      'APS'
    )

    const mesesASL = [familia.primerMesASL ?? 4, 8, 13, 19, 24] as const
    for (const numeroMes of mesesASL) {
      const fechaASL = sumarMeses(fechaInicio, numeroMes - 1)
      agregarSesion(
        familia,
        fechaASL,
        etapaPorMes(numeroMes),
        0,
        numeroMes,
        'ASL'
      )
    }
  }

  const sesiones = new Map<string, SesionProgramada[]>()
  for (const visita of visitas.values()) {
    const semanaKey = toDateKey(mondayOf(visita.fecha))
    const sesionesSemana = sesiones.get(semanaKey) ?? []
    sesionesSemana.push(visita)
    sesiones.set(semanaKey, sesionesSemana)
  }

  return sesiones
}
