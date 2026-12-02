import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react'
import { Pencil, Plus, Tag, X } from 'lucide-react'
import { leerEtiquetas, type Etiqueta } from '../utils/etiquetas'
import { leerFamilias, type Familia } from '../utils/familias'
import {
  eliminarRecordatorioCalendario,
  guardarRecordatorioCalendario,
  leerRecordatoriosCalendario,
  moverRecordatorioCalendario,
  COLOR_RECORDATORIO_PREDETERMINADO,
  type RecordatorioCalendario,
} from '../utils/recordatoriosCalendario'
import type { SesionProgramada } from '../utils/rutaRegular'

interface RecordatoriosCalendarioContextValue {
  recordatorios: RecordatorioCalendario[]
  familias: Familia[]
  catalogoEtiquetas: Etiqueta[]
  errorCatalogoEtiquetas: string
  abrirEditor: (fecha: Date, recordatorio?: RecordatorioCalendario) => void
  errorCarga: string
  guardarRecordatorio: (
    recordatorio: Omit<RecordatorioCalendario, 'id'> & { id?: string }
  ) => Promise<void>
  moverRecordatorio: (id: string, fecha: string) => Promise<void>
  fechaDestinoArrastre: string | null
  setFechaDestinoArrastre: (fecha: string | null) => void
}

const RecordatoriosCalendarioContext =
  createContext<RecordatoriosCalendarioContextValue | null>(null)

function toDateKey(date: Date) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function colorTexto(color: string) {
  const canales = [0, 2, 4].map((inicio) => {
    const canal = Number.parseInt(color.slice(inicio + 1, inicio + 3), 16) / 255
    return canal <= 0.04045 ? canal / 12.92 : ((canal + 0.055) / 1.055) ** 2.4
  })
  const luminancia =
    0.2126 * canales[0] + 0.7152 * canales[1] + 0.0722 * canales[2]
  return luminancia > 0.179 ? '#18181b' : '#ffffff'
}

export function useRecordatoriosCalendario() {
  const context = useContext(RecordatoriosCalendarioContext)
  if (!context) {
    throw new Error(
      'Los componentes de recordatorios deben estar dentro de RecordatoriosCalendarioProvider'
    )
  }
  return context
}

export function RecordatoriosCalendarioProvider({
  children,
}: {
  children: ReactNode
}) {
  const [recordatorios, setRecordatorios] = useState<RecordatorioCalendario[]>([])
  const [familias, setFamilias] = useState<Familia[]>([])
  const [catalogoEtiquetas, setCatalogoEtiquetas] = useState<Etiqueta[]>([])
  const [errorCarga, setErrorCarga] = useState('')
  const [errorCatalogoEtiquetas, setErrorCatalogoEtiquetas] = useState('')
  const [fechaDestinoArrastre, setFechaDestinoArrastre] = useState<string | null>(null)
  const [fechaEditor, setFechaEditor] = useState('')
  const [recordatorioEditando, setRecordatorioEditando] =
    useState<RecordatorioCalendario | null>(null)
  const [editorAbierto, setEditorAbierto] = useState(false)
  const [titulo, setTitulo] = useState('')
  const [comentario, setComentario] = useState('')
  const [color, setColor] = useState(COLOR_RECORDATORIO_PREDETERMINADO)
  const [familiaId, setFamiliaId] = useState('')
  const [etiquetasSeleccionadas, setEtiquetasSeleccionadas] = useState<string[]>([])
  const [mostrarSelectorEtiquetas, setMostrarSelectorEtiquetas] = useState(false)
  const [etiquetaParaAgregar, setEtiquetaParaAgregar] = useState('')
  const [guardando, setGuardando] = useState(false)
  const [errorEditor, setErrorEditor] = useState('')

  const cargarRecordatorios = useCallback(async () => {
    try {
      const [datosRecordatorios, datosFamilias] = await Promise.all([
        leerRecordatoriosCalendario(),
        leerFamilias(),
      ])
      setRecordatorios(datosRecordatorios)
      setFamilias(datosFamilias)
      setErrorCarga('')
    } catch (error) {
      setErrorCarga(`No se pudieron cargar los recordatorios: ${String(error)}`)
    }
  }, [])

  useEffect(() => {
    void cargarRecordatorios()
    window.addEventListener('recordatorios-calendario-actualizados', cargarRecordatorios)
    window.addEventListener('familias-actualizadas', cargarRecordatorios)
    return () => {
      window.removeEventListener(
        'recordatorios-calendario-actualizados',
        cargarRecordatorios
      )
      window.removeEventListener('familias-actualizadas', cargarRecordatorios)
    }
  }, [cargarRecordatorios])

  useEffect(() => {
    let activo = true
    async function cargarCatalogo() {
      try {
        const etiquetas = await leerEtiquetas()
        if (activo) {
          setCatalogoEtiquetas(etiquetas)
          setErrorCatalogoEtiquetas('')
        }
      } catch (error) {
        if (activo) {
          setErrorCatalogoEtiquetas(
            `No se pudo cargar el catálogo de etiquetas: ${String(error)}`
          )
        }
      }
    }

    const actualizarCatalogo = () => void cargarCatalogo()
    void cargarCatalogo()
    window.addEventListener('etiquetas-actualizadas', actualizarCatalogo)
    return () => {
      activo = false
      window.removeEventListener('etiquetas-actualizadas', actualizarCatalogo)
    }
  }, [])

  const abrirEditor = useCallback(
    (fecha: Date, recordatorio?: RecordatorioCalendario) => {
      setFechaEditor(recordatorio?.fecha ?? toDateKey(fecha))
      setRecordatorioEditando(recordatorio ?? null)
      setTitulo(recordatorio?.titulo ?? '')
      setComentario(recordatorio?.comentario ?? '')
      setColor(recordatorio?.color ?? COLOR_RECORDATORIO_PREDETERMINADO)
      setFamiliaId(recordatorio?.familiaId ?? '')
      setEtiquetasSeleccionadas(recordatorio?.etiquetas ?? [])
      setMostrarSelectorEtiquetas(false)
      setEtiquetaParaAgregar('')
      setErrorEditor('')
      setEditorAbierto(true)
    },
    []
  )

  const guardarRecordatorio = useCallback(
    async (
      recordatorio: Omit<RecordatorioCalendario, 'id'> & { id?: string }
    ) => {
      setRecordatorios(await guardarRecordatorioCalendario(recordatorio))
      window.dispatchEvent(new Event('recordatorios-calendario-actualizados'))
    },
    []
  )

  const moverRecordatorio = useCallback(async (id: string, fecha: string) => {
    try {
      setRecordatorios(await moverRecordatorioCalendario(id, fecha))
      window.dispatchEvent(new Event('recordatorios-calendario-actualizados'))
    } catch (error) {
      setErrorCarga(`No se pudo mover el recordatorio: ${String(error)}`)
    }
  }, [])

  async function guardar(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (guardando) return

    setGuardando(true)
    setErrorEditor('')
    try {
      await guardarRecordatorio({
        id: recordatorioEditando?.id,
        fecha: fechaEditor,
        titulo,
        comentario,
        color,
        familiaId: familiaId || undefined,
        etiquetas: etiquetasSeleccionadas,
      })
      setEditorAbierto(false)
    } catch (error) {
      setErrorEditor(`No se pudo guardar el recordatorio: ${String(error)}`)
    } finally {
      setGuardando(false)
    }
  }

  async function eliminar() {
    if (!recordatorioEditando) return

    setErrorEditor('')
    try {
      setRecordatorios(
        await eliminarRecordatorioCalendario(recordatorioEditando.id)
      )
      window.dispatchEvent(new Event('recordatorios-calendario-actualizados'))
      setEditorAbierto(false)
    } catch (error) {
      setErrorEditor(`No se pudo eliminar el recordatorio: ${String(error)}`)
    }
  }

  function agregarEtiqueta() {
    if (!etiquetaParaAgregar) return
    setEtiquetasSeleccionadas((actuales) =>
      actuales.includes(etiquetaParaAgregar)
        ? actuales
        : [...actuales, etiquetaParaAgregar]
    )
    setEtiquetaParaAgregar('')
    setMostrarSelectorEtiquetas(false)
  }

  const contextValue = useMemo(
    () => ({
      recordatorios,
      familias,
      catalogoEtiquetas,
      errorCatalogoEtiquetas,
      abrirEditor,
      errorCarga,
      guardarRecordatorio,
      moverRecordatorio,
      fechaDestinoArrastre,
      setFechaDestinoArrastre,
    }),
    [
      recordatorios,
      familias,
      catalogoEtiquetas,
      errorCatalogoEtiquetas,
      abrirEditor,
      errorCarga,
      guardarRecordatorio,
      moverRecordatorio,
      fechaDestinoArrastre,
    ]
  )

  return (
    <RecordatoriosCalendarioContext.Provider value={contextValue}>
      {children}
      {editorAbierto && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/60 p-4"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setEditorAbierto(false)
          }}
        >
          <form
            role="dialog"
            aria-modal="true"
            aria-label={
              recordatorioEditando
                ? 'Editar recordatorio del calendario'
                : 'Agregar recordatorio al calendario'
            }
            onSubmit={(event) => void guardar(event)}
            className="w-full max-w-sm space-y-3 rounded-lg border border-zinc-700 bg-zinc-900 p-4 text-white shadow-2xl"
          >
            <div>
              <h2 className="text-sm font-semibold">
                {recordatorioEditando ? 'Editar recordatorio' : 'Nuevo recordatorio'}
              </h2>
              <p className="mt-1 text-xs text-zinc-400">
                {new Date(`${fechaEditor}T00:00:00`).toLocaleDateString(
                  'es-CL',
                  {
                    weekday: 'long',
                    day: 'numeric',
                    month: 'long',
                    year: 'numeric',
                  }
                )}
              </p>
            </div>
            <label className="block space-y-1 text-xs text-zinc-300">
              Título del recordatorio
              <input
                autoFocus
                required
                maxLength={50}
                value={titulo}
                onChange={(event) => setTitulo(event.target.value)}
                className="w-full rounded border border-zinc-600 !bg-zinc-800 px-2 py-1.5 text-sm !text-white"
              />
            </label>
            <label className="flex items-center justify-between gap-3 text-xs text-zinc-300">
              <span>Color del recordatorio</span>
              <span className="flex items-center gap-2">
                <input
                  type="color"
                  aria-label="Elegir color del recordatorio"
                  value={color}
                  onChange={(event) => setColor(event.target.value)}
                  className="h-8 w-10 cursor-pointer border border-zinc-600 bg-zinc-800 p-0.5"
                />
                <span
                  className="max-w-28 truncate border px-2 py-1 font-medium"
                  style={{
                    backgroundColor: color,
                    color: colorTexto(color),
                    borderColor: color,
                  }}
                >
                  {titulo.trim() || 'Vista previa'}
                </span>
              </span>
            </label>
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="recordatorio-comentario" className="text-xs text-zinc-300">
                  Comentario
                </label>
                <button
                  type="button"
                  aria-expanded={mostrarSelectorEtiquetas}
                  onClick={() =>
                    setMostrarSelectorEtiquetas((abierto) => !abierto)
                  }
                  className="inline-flex items-center gap-1 !rounded !border-zinc-700 !bg-zinc-800 !px-2 !py-1 !text-[10px] !text-zinc-200 !shadow-none hover:!bg-zinc-700"
                >
                  <Plus size={12} aria-hidden="true" />
                  <Tag size={12} aria-hidden="true" />
                  Etiquetas
                </button>
              </div>
              <textarea
                id="recordatorio-comentario"
                required
                maxLength={1000}
                rows={3}
                value={comentario}
                onChange={(event) => setComentario(event.target.value)}
                className="w-full resize-y rounded border border-zinc-600 !bg-zinc-800 px-2 py-1.5 text-sm !text-white"
              />
              {etiquetasSeleccionadas.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {etiquetasSeleccionadas.map((id) => {
                    const etiqueta = catalogoEtiquetas.find(
                      (actual) => actual.id === id
                    )
                    return (
                      <span
                        key={id}
                        className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-[10px] text-white"
                        style={{
                          backgroundColor: etiqueta?.color ?? '#52525b',
                        }}
                      >
                        {etiqueta?.nombre ?? id}
                        <button
                          type="button"
                          aria-label={`Quitar etiqueta ${etiqueta?.nombre ?? id}`}
                          disabled={guardando}
                          onClick={() =>
                            setEtiquetasSeleccionadas((actuales) =>
                              actuales.filter((actual) => actual !== id)
                            )
                          }
                          className="!border-0 !bg-transparent !p-0 !text-white !shadow-none"
                        >
                          <X size={11} aria-hidden="true" />
                        </button>
                      </span>
                    )
                  })}
                </div>
              )}
              {mostrarSelectorEtiquetas && (
                <div className="flex gap-2">
                  <select
                    aria-label="Seleccionar etiqueta del catálogo"
                    value={etiquetaParaAgregar}
                    onChange={(event) =>
                      setEtiquetaParaAgregar(event.target.value)
                    }
                    className="min-w-0 flex-1 rounded border border-zinc-600 !bg-zinc-800 px-2 py-1.5 text-xs !text-white"
                  >
                    <option value="">Selecciona una etiqueta</option>
                    {catalogoEtiquetas
                      .filter(
                        (etiqueta) =>
                          etiqueta.activa &&
                          !etiquetasSeleccionadas.includes(etiqueta.id)
                      )
                      .map((etiqueta) => (
                        <option key={etiqueta.id} value={etiqueta.id}>
                          {etiqueta.nombre}
                        </option>
                      ))}
                  </select>
                  <button
                    type="button"
                    disabled={!etiquetaParaAgregar}
                    onClick={agregarEtiqueta}
                    className="!rounded !border-sky-700 !bg-sky-800 !px-2 !py-1.5 !text-xs !text-white !shadow-none disabled:opacity-50"
                  >
                    Agregar
                  </button>
                </div>
              )}
              {errorCatalogoEtiquetas && (
                <p role="alert" className="text-[10px] text-red-300">
                  {errorCatalogoEtiquetas}
                </p>
              )}
            </div>
            <label className="block space-y-1 text-xs text-zinc-300">
              Familia relacionada (opcional)
              <select
                value={familiaId}
                onChange={(event) => setFamiliaId(event.target.value)}
                className="w-full rounded border border-zinc-600 !bg-zinc-800 px-2 py-1.5 text-sm !text-white"
              >
                <option value="">Ninguna</option>
                {familias
                  .filter(
                    (familia) =>
                      familia.archivada !== true || familia.id === familiaId
                  )
                  .map((familia) => (
                  <option key={familia.id} value={familia.id}>
                    {familia.numeroFamilia} · {familia.nombre}
                    {familia.archivada ? ' (Archivada)' : ''}
                  </option>
                  ))}
              </select>
            </label>
            {errorEditor && (
              <p role="alert" className="text-xs text-red-300">
                {errorEditor}
              </p>
            )}
            <div className="flex items-center justify-between gap-2">
              {recordatorioEditando && (
                <button
                  type="button"
                  onClick={() => void eliminar()}
                  className="!rounded !border-red-900 !bg-red-950 !px-3 !py-1.5 !text-xs !text-red-200 !shadow-none hover:!bg-red-900"
                >
                  Eliminar
                </button>
              )}
              <div className="ml-auto flex gap-2">
                <button
                  type="button"
                  onClick={() => setEditorAbierto(false)}
                  className="!rounded !border-zinc-600 !bg-zinc-800 !px-3 !py-1.5 !text-xs !text-zinc-200 !shadow-none hover:!bg-zinc-700"
                >
                  Cerrar
                </button>
                <button
                  type="submit"
                  disabled={guardando}
                  className="!rounded !border-sky-700 !bg-sky-800 !px-3 !py-1.5 !text-xs !text-white !shadow-none hover:!bg-sky-700 disabled:opacity-60"
                >
                  {guardando ? 'Guardando…' : 'Guardar'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </RecordatoriosCalendarioContext.Provider>
  )
}

export function BotonNuevoRecordatorioCalendario({ fecha }: { fecha: Date }) {
  const { abrirEditor, errorCarga } = useRecordatoriosCalendario()

  return (
    <div className="flex flex-col items-start">
      <button
        type="button"
        onClick={() => abrirEditor(fecha)}
        className="!rounded-none !border-none !bg-sky-800 !px-2 !py-1 !text-[10px] !font-medium !text-white !shadow-none hover:!bg-sky-700"
      >
        + Recordatorio
      </button>
      {errorCarga && (
        <span role="alert" className="absolute top-full mt-1 text-[10px] text-red-300">
          {errorCarga}
        </span>
      )}
    </div>
  )
}

export function RecordatorioDiaCalendario({
  recordatorio,
  fecha,
  onSelectDate,
  sesion,
  compacto = false,
}: {
  recordatorio: RecordatorioCalendario
  fecha: Date
  onSelectDate: (date: Date) => void
  sesion?: SesionProgramada
  compacto?: boolean
}) {
  const {
    abrirEditor,
    moverRecordatorio,
    guardarRecordatorio,
    familias,
    catalogoEtiquetas,
    errorCatalogoEtiquetas,
    setFechaDestinoArrastre,
  } = useRecordatoriosCalendario()
  const arrastreRef = useRef<{
    pointerId: number
    xInicial: number
    yInicial: number
    iniciado: boolean
  } | null>(null)
  const ignorarClickHastaRef = useRef(0)
  const [posicionArrastre, setPosicionArrastre] = useState<{
    x: number
    y: number
  } | null>(null)
  const [edicionInlineAbierta, setEdicionInlineAbierta] = useState(false)
  const [comentarioInline, setComentarioInline] = useState(recordatorio.comentario)
  const [colorInline, setColorInline] = useState(
    recordatorio.color ?? COLOR_RECORDATORIO_PREDETERMINADO
  )
  const [etiquetasInline, setEtiquetasInline] = useState(recordatorio.etiquetas)
  const [mostrarSelectorInline, setMostrarSelectorInline] = useState(false)
  const [etiquetaInlineParaAgregar, setEtiquetaInlineParaAgregar] = useState('')
  const [guardandoInline, setGuardandoInline] = useState(false)
  const [errorInline, setErrorInline] = useState('')
  const familia = familias.find((item) => item.id === recordatorio.familiaId)
  const fechaVistaPrevia = fecha.toLocaleDateString('es-CL', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })
  const idVistaPrevia = `recordatorio-preview-${recordatorio.id}`
  const alineacionVistaPrevia =
    fecha.getDay() === 0 || fecha.getDay() === 6 ? 'right-full mr-1' : 'left-full ml-1'
  const detalleSesion = sesion
    ? [
        sesion.esAPS
          ? `Sesión ${sesion.numeroSesion} · Mes ${sesion.numeroMes}`
          : null,
        sesion.esASL
          ? `ASL · Mes ${sesion.numeroMesASL ?? sesion.numeroMes}`
          : null,
      ]
        .filter(Boolean)
        .join(' · ')
    : 'Sin visita programada'
  const detalleSesionCompacto = sesion
    ? [
        sesion.esAPS ? `S${sesion.numeroSesion} · M${sesion.numeroMes}` : null,
        sesion.esASL
          ? `ASL · M${sesion.numeroMesASL ?? sesion.numeroMes}`
          : null,
      ]
        .filter(Boolean)
        .join(' ')
    : ''
  const etiquetasDelRecordatorio = (recordatorio.etiquetas ?? []).map((id) => {
    const encontrada = catalogoEtiquetas.find((etiqueta) => etiqueta.id === id)
    return encontrada ?? { id, nombre: id, color: '#52525b', activa: true }
  })
  const colorRecordatorio =
    recordatorio.color ?? COLOR_RECORDATORIO_PREDETERMINADO
  const estilosColorRecordatorio = {
    '--recordatorio-color': colorRecordatorio,
    '--recordatorio-text-color': colorTexto(colorRecordatorio),
  } as CSSProperties

  useEffect(() => {
    setComentarioInline(recordatorio.comentario)
    setColorInline(recordatorio.color ?? COLOR_RECORDATORIO_PREDETERMINADO)
    setEtiquetasInline(recordatorio.etiquetas ?? [])
    setEdicionInlineAbierta(false)
    setErrorInline('')
  }, [
    recordatorio.id,
    recordatorio.comentario,
    recordatorio.color,
    recordatorio.etiquetas,
  ])

  async function guardarEdicionInline() {
    if (guardandoInline) return
    if (!comentarioInline.trim()) {
      setErrorInline('El comentario no puede quedar vacío.')
      return
    }

    setGuardandoInline(true)
    setErrorInline('')
    try {
      await guardarRecordatorio({
        ...recordatorio,
        comentario: comentarioInline,
        color: colorInline,
        etiquetas: etiquetasInline,
      })
      setEdicionInlineAbierta(false)
    } catch (error) {
      setErrorInline(`No se pudo guardar: ${String(error)}`)
    } finally {
      setGuardandoInline(false)
    }
  }

  useEffect(() => {
    function moverPuntero(event: PointerEvent) {
      const arrastre = arrastreRef.current
      if (!arrastre || event.pointerId !== arrastre.pointerId) return

      if (
        !arrastre.iniciado &&
        Math.hypot(event.clientX - arrastre.xInicial, event.clientY - arrastre.yInicial) < 8
      ) {
        return
      }

      arrastre.iniciado = true
      const fechaDestino = document
        .elementFromPoint(event.clientX, event.clientY)
        ?.closest<HTMLElement>('[data-calendar-date]')
        ?.dataset.calendarDate ?? null
      setFechaDestinoArrastre(fechaDestino)
      setPosicionArrastre({ x: event.clientX, y: event.clientY })
      event.preventDefault()
    }

    function terminarArrastre(event: PointerEvent) {
      const arrastre = arrastreRef.current
      if (!arrastre || event.pointerId !== arrastre.pointerId) return

      arrastreRef.current = null
      setPosicionArrastre(null)
      setFechaDestinoArrastre(null)
      if (!arrastre.iniciado) return

      ignorarClickHastaRef.current = Date.now() + 500
      const destino = document
        .elementFromPoint(event.clientX, event.clientY)
        ?.closest<HTMLElement>('[data-calendar-date]')
        ?.dataset.calendarDate
      if (destino && destino !== recordatorio.fecha) {
        void moverRecordatorio(recordatorio.id, destino)
      }
    }

    function cancelarArrastre(event: PointerEvent) {
      if (event.pointerId !== arrastreRef.current?.pointerId) return
      arrastreRef.current = null
      setPosicionArrastre(null)
      setFechaDestinoArrastre(null)
    }

    window.addEventListener('pointermove', moverPuntero, { passive: false })
    window.addEventListener('pointerup', terminarArrastre)
    window.addEventListener('pointercancel', cancelarArrastre)
    return () => {
      window.removeEventListener('pointermove', moverPuntero)
      window.removeEventListener('pointerup', terminarArrastre)
      window.removeEventListener('pointercancel', cancelarArrastre)
    }
  }, [recordatorio, moverRecordatorio, setFechaDestinoArrastre])

  return (
    <>
      <div className="group/recordatorio relative ml-auto w-full max-w-[72px] shrink-0">
        <button
          type="button"
          aria-label={`Abrir recordatorio ${recordatorio.titulo}${familia ? `, familia ${familia.nombre}` : ''}: ${recordatorio.comentario}`}
          aria-describedby={idVistaPrevia}
          onPointerDown={(event: ReactPointerEvent<HTMLButtonElement>) => {
            if (event.button !== 0) return
            event.stopPropagation()
            arrastreRef.current = {
              pointerId: event.pointerId,
              xInicial: event.clientX,
              yInicial: event.clientY,
              iniciado: false,
            }
          }}
          onClick={(event) => {
            event.stopPropagation()
            if (Date.now() < ignorarClickHastaRef.current) {
              ignorarClickHastaRef.current = 0
              return
            }
            onSelectDate(fecha)
            abrirEditor(fecha, recordatorio)
          }}
          className={`calendar-reminder-chip pointer-events-auto block min-h-[24px] w-full max-w-full touch-none select-none !rounded-sm !border !px-1 !font-medium !shadow-md hover:!cursor-grab active:!cursor-grabbing ${
            compacto
              ? '!min-h-[18px] !py-0.5 !text-[7px] !leading-[8px]'
              : '!py-1 !text-[9px] !leading-[10px]'
          }`}
          style={estilosColorRecordatorio}
        >
          <span className="flex min-w-0 flex-col items-start gap-0.5 leading-tight">
            <span className="block w-full truncate font-semibold">
              {recordatorio.titulo}
            </span>
            {(familia || detalleSesionCompacto) && (
              <span className="flex w-full min-w-0 items-center justify-between gap-1 text-[7px]">
                {familia && (
                  <span className="shrink-0">#{familia.numeroFamilia}</span>
                )}
                {detalleSesionCompacto && (
                  <span className="min-w-0 truncate rounded bg-black/10 px-1 font-semibold">
                    {detalleSesionCompacto}
                  </span>
                )}
              </span>
            )}
          </span>
        </button>
        <div
          id={idVistaPrevia}
          role="group"
          aria-label="Vista previa y edición del recordatorio"
          className={`calendar-reminder-preview pointer-events-auto absolute top-1/2 z-[80] hidden max-h-[70vh] w-60 max-w-[75vw] -translate-y-1/2 overflow-y-auto rounded-lg border p-3 text-left shadow-xl group-hover/recordatorio:block group-focus-within/recordatorio:block ${alineacionVistaPrevia}`}
          style={{ borderLeftColor: colorRecordatorio }}
        >
          <div className="flex items-start justify-between gap-2">
            <p className="min-w-0 break-words text-xs font-semibold leading-snug">
              {recordatorio.titulo}
            </p>
            <time className="shrink-0 text-[10px] leading-snug text-muted">
              {fechaVistaPrevia}
            </time>
          </div>
          <p className="mt-1 text-[10px] leading-snug text-muted">
            {familia
              ? `ID ${familia.numeroFamilia} · ${familia.nombre}`
              : 'Sin familia asociada'}
          </p>
          <p className="mt-1 text-[10px] font-medium leading-snug text-muted">
            {detalleSesion}
          </p>
          {edicionInlineAbierta ? (
            <div className="mt-2 space-y-2 border-t border-subtle pt-2">
              <label
                htmlFor={`comentario-${recordatorio.id}`}
                className="block text-[10px] font-medium"
              >
                Comentario
              </label>
              <textarea
                id={`comentario-${recordatorio.id}`}
                autoFocus
                maxLength={1000}
                rows={3}
                value={comentarioInline}
                onChange={(event) => setComentarioInline(event.target.value)}
                className="w-full resize-y rounded border border-zinc-600 !bg-zinc-800 px-2 py-1 text-xs !text-white"
              />
              <label className="flex items-center justify-between gap-2 text-[10px] font-medium">
                Color del recordatorio
                <input
                  type="color"
                  aria-label="Cambiar color del recordatorio"
                  value={colorInline}
                  onChange={(event) => setColorInline(event.target.value)}
                  className="h-7 w-9 cursor-pointer border border-zinc-600 bg-zinc-800 p-0.5"
                />
              </label>
              <div className="flex flex-wrap gap-1">
                {etiquetasInline.map((id) => {
                  const etiqueta = catalogoEtiquetas.find(
                    (actual) => actual.id === id
                  )
                  return (
                    <span
                      key={id}
                      className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[9px] text-white"
                      style={{
                        backgroundColor: etiqueta?.color ?? '#52525b',
                      }}
                    >
                      {etiqueta?.nombre ?? id}
                      <button
                        type="button"
                        aria-label={`Quitar etiqueta ${etiqueta?.nombre ?? id}`}
                        onClick={() =>
                          setEtiquetasInline((actuales) =>
                            actuales.filter((actual) => actual !== id)
                          )
                        }
                        className="!border-0 !bg-transparent !p-0 !text-white !shadow-none"
                      >
                        <X size={10} aria-hidden="true" />
                      </button>
                    </span>
                  )
                })}
                <button
                  type="button"
                  aria-expanded={mostrarSelectorInline}
                  onClick={() =>
                    setMostrarSelectorInline((abierto) => !abierto)
                  }
                  className="inline-flex items-center gap-1 rounded border border-zinc-600 px-1.5 py-0.5 text-[9px] text-zinc-200"
                >
                  <Plus size={10} aria-hidden="true" />
                  Etiqueta
                </button>
              </div>
              {mostrarSelectorInline && (
                <div className="flex gap-1">
                  <select
                    aria-label="Agregar etiqueta al recordatorio"
                    value={etiquetaInlineParaAgregar}
                    onChange={(event) =>
                      setEtiquetaInlineParaAgregar(event.target.value)
                    }
                    className="min-w-0 flex-1 rounded border border-zinc-600 !bg-zinc-800 px-1.5 py-1 text-[10px] !text-white"
                  >
                    <option value="">Selecciona etiqueta</option>
                    {catalogoEtiquetas
                      .filter(
                        (etiqueta) =>
                          etiqueta.activa &&
                          !etiquetasInline.includes(etiqueta.id)
                      )
                      .map((etiqueta) => (
                        <option key={etiqueta.id} value={etiqueta.id}>
                          {etiqueta.nombre}
                        </option>
                      ))}
                  </select>
                  <button
                    type="button"
                    disabled={!etiquetaInlineParaAgregar}
                    onClick={() => {
                      if (etiquetaInlineParaAgregar) {
                        setEtiquetasInline((actuales) => [
                          ...actuales,
                          etiquetaInlineParaAgregar,
                        ])
                        setEtiquetaInlineParaAgregar('')
                        setMostrarSelectorInline(false)
                      }
                    }}
                    className="rounded bg-sky-800 px-2 py-1 text-[10px] text-white disabled:opacity-50"
                  >
                    Agregar
                  </button>
                </div>
              )}
              {errorCatalogoEtiquetas && (
                <p role="alert" className="text-[9px] text-red-300">
                  {errorCatalogoEtiquetas}
                </p>
              )}
              {errorInline && (
                <p role="alert" className="text-[9px] text-red-300">
                  {errorInline}
                </p>
              )}
              <div className="flex justify-end gap-1">
                <button
                  type="button"
                  onClick={() => {
                    setComentarioInline(recordatorio.comentario)
                    setColorInline(
                      recordatorio.color ?? COLOR_RECORDATORIO_PREDETERMINADO
                    )
                    setEtiquetasInline(recordatorio.etiquetas ?? [])
                    setEdicionInlineAbierta(false)
                    setErrorInline('')
                  }}
                  className="rounded px-2 py-1 text-[10px] text-zinc-300"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={guardandoInline}
                  onClick={() => void guardarEdicionInline()}
                  className="rounded bg-sky-800 px-2 py-1 text-[10px] text-white disabled:opacity-50"
                >
                  {guardandoInline ? 'Guardando…' : 'Guardar'}
                </button>
              </div>
            </div>
          ) : (
            <div className="mt-2 border-t border-subtle pt-2">
              <div className="flex items-start justify-between gap-2">
                <p className="min-w-0 max-h-12 overflow-hidden break-words text-xs leading-snug">
                  {recordatorio.comentario || 'Sin comentario adicional.'}
                </p>
                <button
                  type="button"
                  aria-label="Editar comentario y etiquetas"
                  onClick={() => {
                    setComentarioInline(recordatorio.comentario)
                    setColorInline(
                      recordatorio.color ?? COLOR_RECORDATORIO_PREDETERMINADO
                    )
                    setEtiquetasInline(recordatorio.etiquetas ?? [])
                    setEdicionInlineAbierta(true)
                  }}
                  className="inline-flex shrink-0 items-center gap-1 rounded px-1.5 py-1 text-[9px] text-zinc-300 hover:bg-zinc-700"
                >
                  <Pencil size={10} aria-hidden="true" />
                  Editar
                </button>
              </div>
              {etiquetasDelRecordatorio.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1">
                  {etiquetasDelRecordatorio.map((etiqueta) => (
                    <span
                      key={etiqueta.id}
                      className="rounded px-1.5 py-0.5 text-[9px] text-white"
                      style={{ backgroundColor: etiqueta.color }}
                    >
                      {etiqueta.nombre}
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
      {posicionArrastre && (
        <span
          aria-hidden="true"
          className="calendar-reminder-chip pointer-events-none fixed z-[100] -translate-y-1/2 rounded-sm px-2 py-1 text-[10px] font-medium shadow-xl"
          style={{
            ...estilosColorRecordatorio,
            left: posicionArrastre.x + 12,
            top: posicionArrastre.y + 12,
          }}
        >
          {recordatorio.titulo}
        </span>
      )}
    </>
  )
}
