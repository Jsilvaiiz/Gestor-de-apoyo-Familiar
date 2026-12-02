import {
  createDir,
  exists,
  readTextFile,
  writeTextFile,
} from '@tauri-apps/api/fs'
import { desktopDir, join } from '@tauri-apps/api/path'

export interface RecordatorioCalendario {
  id: string
  fecha: string
  titulo: string
  comentario: string
  color?: string
  familiaId?: string
  etiquetas: string[]
}

export const COLOR_RECORDATORIO_PREDETERMINADO = '#2563eb'

interface EtiquetaCalendarioAntigua {
  id: string
  fecha: string
  etiqueta: string
  comentario: string
  familiaId?: string
}

const CARPETA = 'informaciónFamilias'
const ARCHIVO = 'recordatorios-calendario.json'
const ARCHIVO_ANTIGUO = 'etiquetas-calendario.json'

function esColorHex(valor: unknown): valor is string {
  return typeof valor === 'string' && /^#[\da-f]{6}$/i.test(valor)
}

function esRecordatorio(valor: unknown): valor is RecordatorioCalendario {
  if (typeof valor !== 'object' || valor === null || Array.isArray(valor)) {
    return false
  }

  const recordatorio = valor as Record<string, unknown>
  return (
    typeof recordatorio.id === 'string' &&
    typeof recordatorio.fecha === 'string' &&
    typeof recordatorio.titulo === 'string' &&
    typeof recordatorio.comentario === 'string' &&
    (recordatorio.color === undefined || esColorHex(recordatorio.color)) &&
    (recordatorio.familiaId === undefined ||
      typeof recordatorio.familiaId === 'string') &&
    Array.isArray(recordatorio.etiquetas) &&
    recordatorio.etiquetas.every((etiqueta) => typeof etiqueta === 'string')
  )
}

function esEtiquetaCalendarioAntigua(
  valor: unknown
): valor is EtiquetaCalendarioAntigua {
  if (typeof valor !== 'object' || valor === null || Array.isArray(valor)) {
    return false
  }

  const etiqueta = valor as Record<string, unknown>
  return (
    typeof etiqueta.id === 'string' &&
    typeof etiqueta.fecha === 'string' &&
    typeof etiqueta.etiqueta === 'string' &&
    typeof etiqueta.comentario === 'string' &&
    (etiqueta.familiaId === undefined ||
      typeof etiqueta.familiaId === 'string')
  )
}

async function obtenerDirectorio() {
  const carpeta = await join(await desktopDir(), CARPETA)
  await createDir(carpeta, { recursive: true })
  return carpeta
}

async function obtenerRuta() {
  return join(await obtenerDirectorio(), ARCHIVO)
}

export async function leerRecordatoriosCalendario(): Promise<
  RecordatorioCalendario[]
> {
  const ruta = await obtenerRuta()
  if (await exists(ruta)) {
    const contenido: unknown = JSON.parse(await readTextFile(ruta))
    if (!Array.isArray(contenido) || !contenido.every(esRecordatorio)) {
      throw new Error('El archivo de recordatorios del calendario no es válido')
    }
    return contenido
  }

  const rutaAntigua = await join(await obtenerDirectorio(), ARCHIVO_ANTIGUO)
  if (!(await exists(rutaAntigua))) return []

  const contenidoAntiguo: unknown = JSON.parse(await readTextFile(rutaAntigua))
  if (
    !Array.isArray(contenidoAntiguo) ||
    !contenidoAntiguo.every(esEtiquetaCalendarioAntigua)
  ) {
    throw new Error('El archivo anterior de etiquetas del calendario no es válido')
  }

  const recordatorios: RecordatorioCalendario[] = contenidoAntiguo.map(
    ({ etiqueta, ...anterior }) => ({
      ...anterior,
      titulo: etiqueta,
      color: COLOR_RECORDATORIO_PREDETERMINADO,
      etiquetas: [],
    })
  )
  await writeTextFile(ruta, JSON.stringify(recordatorios, null, 2))
  return recordatorios
}

export async function guardarRecordatorioCalendario(
  recordatorio: Omit<RecordatorioCalendario, 'id'> & { id?: string }
): Promise<RecordatorioCalendario[]> {
  const titulo = recordatorio.titulo.trim()
  const comentario = recordatorio.comentario.trim()
  const color = recordatorio.color ?? COLOR_RECORDATORIO_PREDETERMINADO
  if (!titulo || !comentario) {
    throw new Error('El título y el comentario son obligatorios')
  }
  if (!esColorHex(color)) {
    throw new Error('El color del recordatorio no es válido')
  }

  const recordatorios = await leerRecordatoriosCalendario()
  const recordatorioGuardado: RecordatorioCalendario = {
    ...recordatorio,
    id: recordatorio.id ?? crypto.randomUUID(),
    titulo,
    comentario,
    color,
    etiquetas: Array.from(new Set(recordatorio.etiquetas)),
  }
  const indice = recordatorios.findIndex(
    (actual) => actual.id === recordatorioGuardado.id
  )
  if (indice === -1) recordatorios.push(recordatorioGuardado)
  else recordatorios[indice] = recordatorioGuardado

  await writeTextFile(
    await obtenerRuta(),
    JSON.stringify(recordatorios, null, 2)
  )
  return recordatorios
}

export async function eliminarRecordatorioCalendario(
  id: string
): Promise<RecordatorioCalendario[]> {
  const recordatorios = await leerRecordatoriosCalendario()
  const restantes = recordatorios.filter((recordatorio) => recordatorio.id !== id)
  if (restantes.length === recordatorios.length) {
    throw new Error('No se encontró el recordatorio del calendario')
  }

  await writeTextFile(
    await obtenerRuta(),
    JSON.stringify(restantes, null, 2)
  )
  return restantes
}

export async function moverRecordatorioCalendario(
  id: string,
  fecha: string
): Promise<RecordatorioCalendario[]> {
  const recordatorios = await leerRecordatoriosCalendario()
  const recordatorio = recordatorios.find((actual) => actual.id === id)
  if (!recordatorio) {
    throw new Error('No se encontró el recordatorio del calendario')
  }

  recordatorio.fecha = fecha
  await writeTextFile(
    await obtenerRuta(),
    JSON.stringify(recordatorios, null, 2)
  )
  return recordatorios
}
