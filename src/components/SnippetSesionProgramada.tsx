import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  Check,
  MessageSquare,
  MapPin,
  Plus,
  RefreshCw,
  Tag,
  UsersRound,
} from 'lucide-react'
import type {
  CSSProperties,
  MouseEvent as ReactMouseEvent,
  PointerEvent as ReactPointerEvent,
} from 'react'
import type { Etiqueta } from '../utils/etiquetas'
import {
  actualizarEstadoVisitaFamilia,
  agregarObservacionFamilia,
  agregarObservacionVisitaFamilia,
  editarFamilia,
  editarObservacionFamilia,
  editarObservacionVisitaFamilia,
  obtenerEstadoAcreditacionNinoSano,
  type Familia,
} from '../utils/familias'
import {
  obtenerClaveSesion,
  calcularAlertaNinoSano,
  type NivelAlertaNinoSano,
  type EtapaRutaRegular,
  type SesionProgramada,
} from '../utils/rutaRegular'
import {
  obtenerClavesFechaPlanillaSesion,
  type ClavesFechaPlanillaSesion,
} from '../utils/planillaLocal'

const ETAPA_COLOR: Record<
  EtapaRutaRegular,
  { bg: string; text: string; postIt: string; nota: string }
> = {
  1: { bg: '#ddd6fe', text: '#312e3d', postIt: '#ddd6fe', nota: 'bg-violet-100' },
  2: { bg: '#fce7a8', text: '#383225', postIt: '#fce7a8', nota: 'bg-amber-100' },
  3: { bg: '#cfe4f8', text: '#25364a', postIt: '#cfe4f8', nota: 'bg-sky-100' },
  4: { bg: '#d8ccf1', text: '#332b43', postIt: '#d8ccf1', nota: 'bg-purple-100' },
}

const NOMBRE_ETAPA: Record<EtapaRutaRegular, string> = {
  1: 'Etapa I',
  2: 'Etapa II',
  3: 'Etapa III',
  4: 'Etapa IV',
}

function toDateKey(date: Date) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

const COLOR_URGENCIA_ACREDITACION: Record<NivelAlertaNinoSano, string> = {
  normal: 'text-zinc-700',
  amarilla: 'text-amber-900 font-extrabold',
  roja: 'text-red-600 font-extrabold',
  prioridad: 'text-red-700 font-extrabold',
}

function detallesAcreditacion(familia: Familia) {
  const estado = obtenerEstadoAcreditacionNinoSano(familia)
  if (!estado) return null

  if (estado === 'Realizada') {
    return {
      texto: 'Acreditación Niño sano: realizada',
      clase: 'text-green-800 font-bold',
    }
  }

  const nivel = calcularAlertaNinoSano(familia)?.nivel ?? 'normal'
  return {
    texto: 'Acreditación Niño sano: pendiente',
    clase: COLOR_URGENCIA_ACREDITACION[nivel],
  }
}

interface SnippetSesionProgramadaProps {
  sesion: SesionProgramada
  etiquetas: Etiqueta[]
  cantidadEnElDia: number
  altoDisponible?: number
  abierta: boolean
  onStartDrag: (
    sesion: SesionProgramada,
    event: ReactPointerEvent<HTMLButtonElement>
  ) => void
  onClick: (
    sesion: SesionProgramada,
    event: ReactMouseEvent<HTMLButtonElement>
  ) => void
  onFamiliaActualizada: (familia: Familia) => void
  onVerFichaFamilia: (familiaId: string) => void
  onVerUbicacionFamilia: (familiaId: string) => void
  onCerrar: () => void
}

export default function SnippetSesionProgramada({
  sesion,
  etiquetas,
  cantidadEnElDia,
  altoDisponible,
  abierta,
  onStartDrag,
  onClick,
  onFamiliaActualizada,
  onVerFichaFamilia,
  onVerUbicacionFamilia,
  onCerrar,
}: SnippetSesionProgramadaProps) {
  const anclaRef = useRef<HTMLDivElement>(null)
  const primeraVisita = sesion.esAPS && sesion.numeroSesion === 1
  const height = Math.min(
    60,
    Math.max(
      1,
      altoDisponible ??
        40
    )
  )
  const fontSize = Math.max(
    5,
    Math.min(11, height * 0.25, 16 / Math.sqrt(cantidadEnElDia))
  )
  const padding = height < 10 ? 0 : Math.min(2, height * 0.05)
  const estilo = ETAPA_COLOR[sesion.etapa]
  const arrastrable = sesion.esASL || sesion.etapa !== 1
  const tiposVisita = [
    sesion.esAPS ? 'APS' : null,
    sesion.esASL ? 'ASL' : null,
  ].filter((tipo): tipo is string => tipo !== null)
  const mesRuta = sesion.esAPS && sesion.esASL
    ? sesion.numeroMes === sesion.numeroMesASL
      ? `Mes ${sesion.numeroMes}`
      : `Mes APS ${sesion.numeroMes} · Mes ASL ${sesion.numeroMesASL}`
    : sesion.esAPS
      ? `Mes ${sesion.numeroMes}`
      : `Mes ${sesion.numeroMesASL}`
  const detalleRuta = [
    tiposVisita.join(' + '),
    sesion.esAPS
      ? `Sesión ${sesion.numeroSesion} · ${NOMBRE_ETAPA[sesion.etapa]}`
      : null,
    mesRuta,
  ]
    .filter(Boolean)
    .join(' · ')
  const detalleCompacto = sesion.esAPS
    ? [`Sesión ${sesion.numeroSesion}`, `Mes ${sesion.numeroMes}`]
    : ['Visita ASL', `Mes ${sesion.numeroMesASL ?? sesion.numeroMes}`]
  return (
    <div
      ref={anclaRef}
      className="relative flex h-full min-h-0 min-w-0 w-full items-center justify-center"
      style={{ width: '100%', height: '100%', maxWidth: '100%' }}
    >
      <button
        type="button"
        aria-label={`Ver visita de ${sesion.familia.nombre}. ${detalleRuta}`}
        aria-haspopup="dialog"
        aria-expanded={abierta}
        onPointerDown={(event) => {
          if (arrastrable) onStartDrag(sesion, event)
        }}
        onClick={(event) => onClick(sesion, event)}
        title={`${sesion.familia.nombre} · ${detalleRuta}`}
        style={{
          backgroundColor: primeraVisita ? '#dbeafe' : estilo.postIt,
          color: '#27272a',
          fontSize,
          fontWeight: 600,
          lineHeight: 0.95,
          padding: `${padding}px`,
          width: `min(100%, ${height}px)`,
          aspectRatio: '1 / 1',
          maxHeight: '100%',
          textOverflow: 'ellipsis',
          boxShadow: '0 1px 3px rgba(0, 0, 0, 0.2)',
        }}
        className={`pointer-events-auto relative flex min-h-0 min-w-0 shrink-0 select-none flex-col items-center justify-center gap-0.5 overflow-hidden text-center font-bold !rounded-none capitalize shadow-sm transition hover:brightness-105 !outline-none focus:!outline-none focus:!ring-0 ${
          primeraVisita ? '!border-sky-300' : '!border-zinc-300'
        } ${
          arrastrable
            ? 'touch-none hover:cursor-grab active:cursor-grabbing'
            : 'cursor-pointer'
        }`}
      >
        <span className="block min-h-0 w-full truncate font-bold text-zinc-900">
          {sesion.familia.nombre}
        </span>
        <span
          className="block w-full shrink-0 text-zinc-700"
          style={{ fontSize: Math.max(5, fontSize * 0.7), lineHeight: 1 }}
        >
          {detalleCompacto.map((detalle) => (
            <span key={detalle} className="block truncate">
              {detalle}
            </span>
          ))}
        </span>
      </button>

      {abierta && createPortal(
        <SesionPopover
          ancla={anclaRef.current}
          sesion={sesion}
          detalleRuta={detalleRuta}
          etiquetas={etiquetas}
          onFamiliaActualizada={onFamiliaActualizada}
          onVerFichaFamilia={onVerFichaFamilia}
          onVerUbicacionFamilia={onVerUbicacionFamilia}
          onCerrar={onCerrar}
        />,
        document.body
      )}
    </div>
  )
}

interface SesionPopoverProps {
  ancla: HTMLDivElement | null
  sesion: SesionProgramada
  detalleRuta: string
  etiquetas: Etiqueta[]
  onFamiliaActualizada: (familia: Familia) => void
  onVerFichaFamilia: (familiaId: string) => void
  onVerUbicacionFamilia: (familiaId: string) => void
  onCerrar: () => void
}

function SesionPopover({
  ancla,
  sesion,
  detalleRuta,
  etiquetas,
  onFamiliaActualizada,
  onVerFichaFamilia,
  onVerUbicacionFamilia,
  onCerrar,
}: SesionPopoverProps) {
  const tarjetaRef = useRef<HTMLDivElement>(null)
  const [estiloPopover, setEstiloPopover] = useState<CSSProperties>({
    position: 'fixed',
    visibility: 'hidden',
  })
  const [observacionEditando, setObservacionEditando] = useState<string | null>(null)
  const [textoEditado, setTextoEditado] = useState('')
  const [guardandoObservacion, setGuardandoObservacion] = useState(false)
  const [errorObservacion, setErrorObservacion] = useState('')
  const [mensajeObservacion, setMensajeObservacion] = useState('')
  const [mostrarFormularioComentario, setMostrarFormularioComentario] =
    useState(false)
  const [nuevoComentario, setNuevoComentario] = useState('')
  const [comentarioVisitaEditando, setComentarioVisitaEditando] =
    useState<string | null>(null)
  const [textoComentarioVisita, setTextoComentarioVisita] = useState('')
  const [mostrarFormularioComentarioVisita, setMostrarFormularioComentarioVisita] =
    useState(false)
  const [nuevoComentarioVisita, setNuevoComentarioVisita] = useState('')
  const [mostrarSelectorEtiqueta, setMostrarSelectorEtiqueta] = useState(false)
  const [etiquetaSeleccionada, setEtiquetaSeleccionada] = useState('')
  const claveSesion = obtenerClaveSesion(sesion)
  const acreditacion = detallesAcreditacion(sesion.familia)
  const comentariosVisita = [
    ...(sesion.familia.comentariosVisita?.[claveSesion] ?? []),
  ].sort(
    (a, b) =>
      new Date(b.fechaCreacion).getTime() -
      new Date(a.fechaCreacion).getTime()
  )
  const observaciones = [...(sesion.familia.observaciones ?? [])]
    .sort(
      (a, b) =>
        new Date(b.fechaCreacion).getTime() -
        new Date(a.fechaCreacion).getTime()
    )
    .slice(0, 3)
  const etiquetasFamilia = (sesion.familia.etiquetas ?? []).map((valor) => {
    const etiqueta = etiquetas.find(
      (item) =>
        item.id === valor ||
        item.nombre.toLowerCase() === valor.toLowerCase()
    )

    return etiqueta ?? { id: valor, nombre: valor, color: '#52525b', activa: true }
  })

  async function guardarObservacion(observacionId: string) {
    if (guardandoObservacion) return

    setGuardandoObservacion(true)
    setErrorObservacion('')
    setMensajeObservacion('')
    try {
      const familiaActualizada = await editarObservacionFamilia(
        sesion.familia.id,
        observacionId,
        textoEditado
      )
      onFamiliaActualizada(familiaActualizada)
      window.dispatchEvent(new Event('familias-actualizadas'))
      setObservacionEditando(null)
      setMensajeObservacion('Comentario actualizado.')
    } catch (error) {
      setErrorObservacion(`No se pudo actualizar el comentario: ${String(error)}`)
    } finally {
      setGuardandoObservacion(false)
    }
  }

  async function guardarNuevoComentario() {
    if (!nuevoComentario.trim() || guardandoObservacion) return

    setGuardandoObservacion(true)
    setErrorObservacion('')
    setMensajeObservacion('')
    try {
      const familiaActualizada = await agregarObservacionFamilia(
        sesion.familia.id,
        nuevoComentario
      )
      onFamiliaActualizada(familiaActualizada)
      window.dispatchEvent(new Event('familias-actualizadas'))
      setNuevoComentario('')
      setMostrarFormularioComentario(false)
      setMensajeObservacion('Comentario agregado.')
    } catch (error) {
      setErrorObservacion(`No se pudo agregar el comentario: ${String(error)}`)
    } finally {
      setGuardandoObservacion(false)
    }
  }

  async function guardarComentarioVisita(observacionId: string) {
    if (guardandoObservacion) return

    setGuardandoObservacion(true)
    setErrorObservacion('')
    setMensajeObservacion('')
    try {
      const familiaActualizada = await editarObservacionVisitaFamilia(
        sesion.familia.id,
        claveSesion,
        observacionId,
        textoComentarioVisita
      )
      onFamiliaActualizada(familiaActualizada)
      window.dispatchEvent(new Event('familias-actualizadas'))
      setComentarioVisitaEditando(null)
      setMensajeObservacion('Comentario de la visita actualizado.')
    } catch (error) {
      setErrorObservacion(
        `No se pudo actualizar el comentario de la visita: ${String(error)}`
      )
    } finally {
      setGuardandoObservacion(false)
    }
  }

  async function guardarNuevoComentarioVisita() {
    if (!nuevoComentarioVisita.trim() || guardandoObservacion) return

    setGuardandoObservacion(true)
    setErrorObservacion('')
    setMensajeObservacion('')
    try {
      const familiaActualizada = await agregarObservacionVisitaFamilia(
        sesion.familia.id,
        claveSesion,
        nuevoComentarioVisita
      )
      onFamiliaActualizada(familiaActualizada)
      window.dispatchEvent(new Event('familias-actualizadas'))
      setNuevoComentarioVisita('')
      setMostrarFormularioComentarioVisita(false)
      setMensajeObservacion('Comentario de la visita agregado.')
    } catch (error) {
      setErrorObservacion(
        `No se pudo agregar el comentario de la visita: ${String(error)}`
      )
    } finally {
      setGuardandoObservacion(false)
    }
  }

  async function agregarEtiquetaFamilia() {
    if (!etiquetaSeleccionada || guardandoObservacion) return

    const etiqueta = etiquetas.find(
      (actual) => actual.id === etiquetaSeleccionada && actual.activa
    )
    if (!etiqueta) {
      setErrorObservacion('La etiqueta ya no está disponible.')
      return
    }

    const actuales = sesion.familia.etiquetas ?? []
    const duplicada = actuales.some(
      (actual) =>
        actual === etiqueta.id ||
        actual.toLocaleLowerCase() === etiqueta.nombre.toLocaleLowerCase()
    )
    if (duplicada) {
      setErrorObservacion('La familia ya tiene esta etiqueta.')
      return
    }

    setGuardandoObservacion(true)
    setErrorObservacion('')
    setMensajeObservacion('')
    try {
      const familiaActualizada = {
        ...sesion.familia,
        etiquetas: [...actuales, etiqueta.id],
      }
      await editarFamilia(familiaActualizada)
      onFamiliaActualizada(familiaActualizada)
      window.dispatchEvent(new Event('familias-actualizadas'))
      setEtiquetaSeleccionada('')
      setMostrarSelectorEtiqueta(false)
      setMensajeObservacion('Etiqueta agregada.')
    } catch (error) {
      setErrorObservacion(`No se pudo agregar la etiqueta: ${String(error)}`)
    } finally {
      setGuardandoObservacion(false)
    }
  }

  async function cambiarEstadoSesion() {
    setErrorObservacion('')
    const realizada = !sesion.realizada
    let clavesPlanilla: ClavesFechaPlanillaSesion = {
      planillaConectada: false,
      faltantes: [],
    }
    let errorAlBuscarClaves = ''

    try {
      clavesPlanilla = await obtenerClavesFechaPlanillaSesion(sesion)
    } catch (error) {
      errorAlBuscarClaves = String(error)
    }

    try {
      const familiaActualizada = await actualizarEstadoVisitaFamilia(
        sesion.familia.id,
        {
          aps: sesion.esAPS ? toDateKey(sesion.fechaOriginal) : undefined,
          asl: sesion.fechaOriginalASL
            ? toDateKey(sesion.fechaOriginalASL)
            : undefined,
        },
        realizada,
        {
          fechaRealizacion: realizada ? toDateKey(new Date()) : undefined,
          claves: {
            aps: clavesPlanilla.aps,
            asl: clavesPlanilla.asl,
          },
        }
      )
      onFamiliaActualizada(familiaActualizada)
      window.dispatchEvent(new Event('familias-actualizadas'))
      if (realizada && errorAlBuscarClaves) {
        setErrorObservacion(
          `Sesión marcada en la app, pero no se pudo identificar su columna en el piloto: ${errorAlBuscarClaves}`
        )
      } else if (realizada && !clavesPlanilla.planillaConectada) {
        setErrorObservacion(
          'Sesión marcada en la app. Conecta el piloto para guardar su fecha en Excel.'
        )
      } else if (realizada && clavesPlanilla.faltantes.length > 0) {
        setErrorObservacion(
          `Sesión marcada en la app, pero el piloto no tiene columna para: ${clavesPlanilla.faltantes.join(', ')}.`
        )
      }
    } catch (error) {
      setErrorObservacion(`No se pudo actualizar la sesión: ${String(error)}`)
    }
  }

  const inicioDeSemana = (fecha: Date) => {
    const inicio = new Date(fecha.getFullYear(), fecha.getMonth(), fecha.getDate())
    inicio.setDate(inicio.getDate() - ((inicio.getDay() + 6) % 7))
    return inicio
  }
  const puedeMarcarRealizada =
    inicioDeSemana(new Date()) >= inicioDeSemana(sesion.fecha)

  useLayoutEffect(() => {
    function posicionarPopover() {
      const popover = tarjetaRef.current
      const rectanguloAncla = ancla?.getBoundingClientRect()
      if (!popover || !rectanguloAncla) return

      const margen = 16
      const espacioVertical = Math.max(1, window.innerHeight - margen * 2)
      const ancho = Math.max(
        1,
        Math.min(288, window.innerWidth - margen * 2)
      )
      const alto = Math.min(popover.scrollHeight, espacioVertical)
      const izquierda = Math.max(
        margen,
        Math.min(
          rectanguloAncla.left + (rectanguloAncla.width - ancho) / 2,
          window.innerWidth - ancho - margen
        )
      )
      const arriba = rectanguloAncla.top - alto - 8
      const superior =
        arriba >= margen
          ? arriba
          : rectanguloAncla.bottom + alto + 8 <= window.innerHeight - margen
            ? rectanguloAncla.bottom + 8
            : Math.max(margen, window.innerHeight - alto - margen)

      setEstiloPopover((actual) =>
        actual.left === izquierda &&
        actual.top === superior &&
        actual.width === ancho
          ? actual
          : {
              position: 'fixed',
              left: izquierda,
              top: superior,
              width: ancho,
              maxHeight: espacioVertical,
              zIndex: 1000,
              visibility: 'visible',
            }
      )
    }

    posicionarPopover()
    window.addEventListener('resize', posicionarPopover)
    window.addEventListener('scroll', posicionarPopover, true)
    return () => {
      window.removeEventListener('resize', posicionarPopover)
      window.removeEventListener('scroll', posicionarPopover, true)
    }
  }, [ancla])

  useEffect(() => {
    function cerrarAlHacerClicFuera(event: MouseEvent) {
      if (
        tarjetaRef.current &&
        !tarjetaRef.current.contains(event.target as Node)
      ) {
        onCerrar()
      }
    }

    function cerrarConEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') onCerrar()
    }

    document.addEventListener('mousedown', cerrarAlHacerClicFuera)
    document.addEventListener('keydown', cerrarConEscape)

    return () => {
      document.removeEventListener('mousedown', cerrarAlHacerClicFuera)
      document.removeEventListener('keydown', cerrarConEscape)
    }
  }, [onCerrar])

  return (
    <div
      ref={tarjetaRef}
      role="dialog"
      aria-label={`Visita de ${sesion.familia.nombre}`}
      className={`calendar-visit-popover pointer-events-auto fixed z-[1000] w-[min(18rem,calc(100vw-2rem))] max-w-none overflow-y-auto rounded-sm p-3 text-zinc-900 shadow-xl ${ETAPA_COLOR[sesion.etapa].nota}`}
      style={{ ...estiloPopover, pointerEvents: 'auto' }}
      onMouseDown={(event) => event.stopPropagation()}
      onPointerDown={(event) => event.stopPropagation()}
      onClick={(event) => event.stopPropagation()}
    >
      <div className="mb-1 flex items-center gap-1">
        <h3 className="min-w-0 flex-1 truncate text-sm font-bold">
          <a
            href={`#familia-${encodeURIComponent(sesion.familia.id)}`}
            onClick={(event) => {
              event.preventDefault()
              event.stopPropagation()
              onVerFichaFamilia(sesion.familia.id)
            }}
            aria-label={`Abrir ficha de ${sesion.familia.nombre}`}
            className="!text-zinc-900 hover:underline"
          >
            {sesion.familia.nombre}
          </a>
        </h3>
        {puedeMarcarRealizada && (
          <button
            type="button"
            aria-label={
              sesion.realizada
                ? 'Marcar sesión como pendiente'
                : 'Marcar sesión como realizada'
            }
            aria-pressed={sesion.realizada}
            title={
              sesion.realizada
                ? 'Marcar como pendiente'
                : 'Marcar como realizada'
            }
            onClick={() => void cambiarEstadoSesion()}
            className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full !border-2 !p-0 !shadow-none ${
              sesion.realizada
                ? '!border-green-600 !bg-green-600 !text-white'
                : '!border-zinc-400 !bg-transparent !text-transparent hover:!border-zinc-600'
            }`}
          >
            {sesion.realizada && <Check size={12} aria-hidden="true" />}
          </button>
        )}
        {sesion.familia.ubicacion && (
          <button
            type="button"
            aria-label={`Ver ubicación de ${sesion.familia.nombre} en el mapa`}
            title="Ver ubicación en el mapa"
            onClick={() =>
              onVerUbicacionFamilia(sesion.familia.id)
            }
            className="flex h-6 w-6 shrink-0 items-center justify-center !rounded-full !border-0 !bg-transparent !p-0 !text-zinc-700 !shadow-none hover:!bg-black/10"
          >
            <MapPin size={14} aria-hidden="true" />
          </button>
        )}
      </div>
      {acreditacion && (
        <p
          role="status"
          aria-label={acreditacion.texto}
          className={`mb-1 flex items-center gap-1 text-[10px] font-semibold ${acreditacion.clase}`}
        >
          <UsersRound size={11} aria-hidden="true" />
          {acreditacion.texto}
        </p>
      )}
      <div className="mb-1 flex items-center justify-between gap-1">
        <div className="min-w-0">
          <p className="text-[10px] font-medium">
            {sesion.fecha.toLocaleDateString('es-CL', {
              day: 'numeric',
              month: 'long',
              year: 'numeric',
            })}
          </p>
          <p className="text-[9px] opacity-70">{detalleRuta}</p>
        </div>
      </div>

      <div className="mb-1">
        <div className="mb-1 flex items-center justify-between gap-1">
          <span className="text-[9px] font-medium opacity-70">
            Etiquetas de la familia
          </span>
          <button
            type="button"
            aria-label="Agregar etiqueta a la familia"
            title="Agregar etiqueta"
            aria-expanded={mostrarSelectorEtiqueta}
            onClick={() =>
              setMostrarSelectorEtiqueta((abierto) => !abierto)
            }
            className="!inline-flex !h-5 !w-6 !min-w-0 !shrink-0 !items-center !justify-center !gap-0.5 !rounded !border-0 !bg-transparent !p-0 !text-zinc-600 !shadow-none hover:!bg-zinc-500/10 focus-visible:!ring-1 focus-visible:!ring-zinc-400"
          >
            <Plus size={10} aria-hidden="true" />
            <Tag size={10} aria-hidden="true" />
          </button>
        </div>
        {etiquetasFamilia.length > 0 && (
          <div className="flex flex-wrap gap-1">
            {etiquetasFamilia.map((etiqueta) => (
              <span
                key={etiqueta.id}
                className="rounded-sm px-1 py-0.5 text-[9px] font-medium text-white"
                style={{ backgroundColor: etiqueta.color }}
              >
                {etiqueta.nombre}
              </span>
            ))}
          </div>
        )}
        {mostrarSelectorEtiqueta && (
          <div className="mt-1 flex gap-1">
            <select
              aria-label="Seleccionar etiqueta para la familia"
              value={etiquetaSeleccionada}
              disabled={guardandoObservacion}
              onChange={(event) => setEtiquetaSeleccionada(event.target.value)}
              className="min-w-0 flex-1 rounded border border-black/20 bg-white/70 px-1 py-0.5 text-[9px] text-zinc-900"
            >
              <option value="">Selecciona etiqueta</option>
              {etiquetas
                .filter(
                  (etiqueta) =>
                    etiqueta.activa &&
                    !etiquetasFamilia.some(
                      (asignada) =>
                        asignada.id === etiqueta.id ||
                        asignada.nombre.toLocaleLowerCase() ===
                          etiqueta.nombre.toLocaleLowerCase()
                    )
                )
                .map((etiqueta) => (
                  <option key={etiqueta.id} value={etiqueta.id}>
                    {etiqueta.nombre}
                  </option>
                ))}
            </select>
            <button
              type="button"
              disabled={!etiquetaSeleccionada || guardandoObservacion}
              onClick={() => void agregarEtiquetaFamilia()}
              className="rounded bg-black/10 px-1.5 py-0.5 text-[9px] disabled:opacity-50"
            >
              Agregar
            </button>
          </div>
        )}
      </div>

      <div className="border-t border-black/15 pt-1">
        <div className="mb-1 flex items-center justify-between gap-1">
          <span className="text-[9px] font-medium opacity-70">
            Comentarios de esta visita
          </span>
          <button
            type="button"
            aria-label="Agregar comentario a esta visita"
            title="Agregar comentario a esta visita"
            aria-expanded={mostrarFormularioComentarioVisita}
            disabled={guardandoObservacion}
            onClick={() => {
              setMostrarFormularioComentarioVisita((abierto) => !abierto)
              setErrorObservacion('')
              setMensajeObservacion('')
            }}
            className="!inline-flex !h-5 !w-6 !min-w-0 !shrink-0 !items-center !justify-center !gap-0.5 !rounded !border-0 !bg-transparent !p-0 !text-zinc-600 !shadow-none hover:!bg-zinc-500/10 focus-visible:!ring-1 focus-visible:!ring-zinc-400 disabled:opacity-50"
          >
            <Plus size={10} aria-hidden="true" />
            <MessageSquare size={10} aria-hidden="true" />
          </button>
        </div>
        {mostrarFormularioComentarioVisita && (
          <div className="mb-1 space-y-1">
            <textarea
              autoFocus
              value={nuevoComentarioVisita}
              maxLength={2000}
              rows={2}
              disabled={guardandoObservacion}
              onMouseDown={(event) => event.stopPropagation()}
              onPointerDown={(event) => event.stopPropagation()}
              onChange={(event) => setNuevoComentarioVisita(event.target.value)}
              onKeyDown={(event) => {
                if (
                  event.key === 'Enter' &&
                  (event.ctrlKey || event.metaKey)
                ) {
                  event.preventDefault()
                  void guardarNuevoComentarioVisita()
                }
                if (event.key === 'Escape') {
                  setMostrarFormularioComentarioVisita(false)
                  setNuevoComentarioVisita('')
                  setErrorObservacion('')
                }
              }}
              aria-label="Nuevo comentario de la visita"
              placeholder="Escribe un comentario…"
              className="pointer-events-auto block w-full resize-y rounded border border-black/15 bg-white/40 p-1 text-[10px] leading-tight text-zinc-900 outline-none focus:ring-1 focus:ring-black/20"
            />
            <div className="flex justify-end gap-1">
              <button
                type="button"
                disabled={guardandoObservacion}
                onClick={() => {
                  setMostrarFormularioComentarioVisita(false)
                  setNuevoComentarioVisita('')
                  setErrorObservacion('')
                }}
                className="rounded px-1.5 py-0.5 text-[9px] hover:bg-black/5 disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={!nuevoComentarioVisita.trim() || guardandoObservacion}
                onClick={() => void guardarNuevoComentarioVisita()}
                className="rounded bg-black/10 px-1.5 py-0.5 text-[9px] disabled:opacity-50"
              >
                {guardandoObservacion ? 'Guardando…' : 'Guardar'}
              </button>
            </div>
          </div>
        )}
        {comentariosVisita.length === 0 &&
          !mostrarFormularioComentarioVisita && (
            <p className="mb-1 text-[9px] font-medium opacity-70">
              Sin comentarios
            </p>
          )}
        {comentariosVisita.length > 0 && (
          <div className="mb-1 space-y-1">
            {comentariosVisita.map((comentario) => (
              <div key={comentario.id}>
                {comentarioVisitaEditando === comentario.id ? (
                  <div className="space-y-1">
                    <textarea
                      autoFocus
                      value={textoComentarioVisita}
                      maxLength={2000}
                      rows={2}
                      disabled={guardandoObservacion}
                      onMouseDown={(event) => event.stopPropagation()}
                      onPointerDown={(event) => event.stopPropagation()}
                      onChange={(event) =>
                        setTextoComentarioVisita(event.target.value)
                      }
                      onKeyDown={(event) => {
                        if (
                          event.key === 'Enter' &&
                          (event.ctrlKey || event.metaKey)
                        ) {
                          event.preventDefault()
                          void guardarComentarioVisita(comentario.id)
                        }
                        if (event.key === 'Escape') {
                          setComentarioVisitaEditando(null)
                          setErrorObservacion('')
                        }
                      }}
                      aria-label="Editar comentario de la visita"
                      className="pointer-events-auto block w-full resize-y border-0 bg-transparent p-0 text-left text-[10px] font-normal leading-tight text-zinc-900 outline-none focus:ring-1 focus:ring-black/20"
                    />
                    <div className="flex justify-end gap-1">
                      <button
                        type="button"
                        disabled={guardandoObservacion}
                        onClick={() => {
                          setComentarioVisitaEditando(null)
                          setErrorObservacion('')
                        }}
                        className="rounded px-1.5 py-0.5 text-[9px] hover:bg-black/5 disabled:opacity-50"
                      >
                        Cancelar
                      </button>
                      <button
                        type="button"
                        disabled={!textoComentarioVisita.trim() || guardandoObservacion}
                        onClick={() =>
                          void guardarComentarioVisita(comentario.id)
                        }
                        className="rounded bg-black/10 px-1.5 py-0.5 text-[9px] disabled:opacity-50"
                      >
                        {guardandoObservacion ? 'Guardando…' : 'Guardar'}
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-start gap-1">
                    <p className="min-w-0 flex-1 whitespace-pre-wrap break-words py-1 text-left text-[10px] font-normal leading-tight">
                      {comentario.texto}
                    </p>
                    <button
                      type="button"
                      aria-label="Actualizar comentario de esta visita"
                      title="Actualizar comentario"
                      disabled={guardandoObservacion}
                      onClick={() => {
                        setComentarioVisitaEditando(comentario.id)
                        setTextoComentarioVisita(comentario.texto)
                        setErrorObservacion('')
                        setMensajeObservacion('')
                      }}
                      className="!inline-flex !h-5 !w-6 !min-w-0 !shrink-0 !items-center !justify-center !rounded !border-0 !bg-transparent !p-0 !text-zinc-600 !shadow-none hover:!bg-zinc-500/10 focus-visible:!ring-1 focus-visible:!ring-zinc-400 disabled:opacity-50"
                    >
                      <RefreshCw size={11} aria-hidden="true" />
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="border-t border-black/15 pt-1">
        <div
          className={`mb-1 flex items-center gap-1 ${
            observaciones.length === 0 && !mostrarFormularioComentario
              ? 'justify-between'
              : 'justify-end'
          }`}
        >
          <span className="mr-auto text-[9px] font-medium opacity-70">
            Notas de la familia
          </span>
          {observaciones.length === 0 && !mostrarFormularioComentario && (
            <span className="text-[9px] font-medium opacity-70">
              Sin notas
            </span>
          )}
          <button
            type="button"
            aria-label="Agregar nota a la familia"
            title="Agregar nota a la familia"
            aria-expanded={mostrarFormularioComentario}
            disabled={guardandoObservacion}
            onClick={() => {
              setMostrarFormularioComentario((abierto) => !abierto)
              setErrorObservacion('')
              setMensajeObservacion('')
            }}
            className="!inline-flex !h-5 !w-6 !min-w-0 !shrink-0 !items-center !justify-center !gap-0.5 !rounded !border-0 !bg-transparent !p-0 !text-zinc-600 !shadow-none hover:!bg-zinc-500/10 focus-visible:!ring-1 focus-visible:!ring-zinc-400 disabled:opacity-50"
          >
            <Plus size={10} aria-hidden="true" />
            <MessageSquare size={10} aria-hidden="true" />
          </button>
        </div>
        {mostrarFormularioComentario && (
          <div className="mb-1 space-y-1">
            <textarea
              autoFocus
              value={nuevoComentario}
              maxLength={2000}
              rows={2}
              disabled={guardandoObservacion}
              onMouseDown={(event) => event.stopPropagation()}
              onPointerDown={(event) => event.stopPropagation()}
              onChange={(event) => setNuevoComentario(event.target.value)}
              onKeyDown={(event) => {
                if (
                  event.key === 'Enter' &&
                  (event.ctrlKey || event.metaKey)
                ) {
                  event.preventDefault()
                  void guardarNuevoComentario()
                }
                if (event.key === 'Escape') {
                  setMostrarFormularioComentario(false)
                  setNuevoComentario('')
                  setErrorObservacion('')
                }
              }}
              aria-label="Nueva nota de la familia"
              placeholder="Escribe una nota familiar…"
              className="pointer-events-auto block w-full resize-y rounded border border-black/15 bg-white/40 p-1 text-[10px] leading-tight text-zinc-900 outline-none focus:ring-1 focus:ring-black/20"
            />
            <div className="flex justify-end gap-1">
              <button
                type="button"
                disabled={guardandoObservacion}
                onClick={() => {
                  setMostrarFormularioComentario(false)
                  setNuevoComentario('')
                  setErrorObservacion('')
                }}
                className="rounded px-1.5 py-0.5 text-[9px] hover:bg-black/5 disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={!nuevoComentario.trim() || guardandoObservacion}
                onClick={() => void guardarNuevoComentario()}
                className="rounded bg-black/10 px-1.5 py-0.5 text-[9px] disabled:opacity-50"
              >
                {guardandoObservacion ? 'Guardando…' : 'Guardar'}
              </button>
            </div>
          </div>
        )}
        {observaciones.length > 0 ? (
          <div className="space-y-1">
            {observaciones.map((observacion) => (
              <div key={observacion.id}>
                {observacionEditando === observacion.id ? (
                  <div className="space-y-1">
                    <textarea
                      autoFocus
                      value={textoEditado}
                      maxLength={2000}
                      rows={3}
                      disabled={guardandoObservacion}
                      onMouseDown={(event) => event.stopPropagation()}
                      onPointerDown={(event) => event.stopPropagation()}
                      onChange={(event) => setTextoEditado(event.target.value)}
                      onKeyDown={(event) => {
                        if (
                          event.key === 'Enter' &&
                          (event.ctrlKey || event.metaKey)
                        ) {
                          event.preventDefault()
                          void guardarObservacion(observacion.id)
                        }
                        if (event.key === 'Escape') {
                          setObservacionEditando(null)
                          setErrorObservacion('')
                        }
                      }}
                      aria-label="Editar comentario"
                      className="pointer-events-auto block w-full resize-y border-0 bg-transparent p-0 text-left text-[10px] font-normal leading-tight text-zinc-900 outline-none focus:ring-1 focus:ring-black/20"
                    />
                    <div className="flex justify-end gap-1">
                      <button
                        type="button"
                        disabled={guardandoObservacion}
                        onClick={() => {
                          setObservacionEditando(null)
                          setErrorObservacion('')
                        }}
                        className="rounded px-1.5 py-0.5 text-[9px] hover:bg-black/5 disabled:opacity-50"
                      >
                        Cancelar
                      </button>
                      <button
                        type="button"
                        disabled={!textoEditado.trim() || guardandoObservacion}
                        onClick={() =>
                          void guardarObservacion(observacion.id)
                        }
                        className="rounded bg-black/10 px-1.5 py-0.5 text-[9px] disabled:opacity-50"
                      >
                        {guardandoObservacion ? 'Guardando…' : 'Guardar'}
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-start gap-1">
                    <p className="min-w-0 flex-1 whitespace-pre-wrap break-words py-1 text-left text-[10px] font-normal leading-tight">
                      {observacion.texto}
                    </p>
                    <button
                      type="button"
                      aria-label="Actualizar nota de la familia"
                      title="Actualizar nota"
                      disabled={guardandoObservacion}
                      onClick={() => {
                        setObservacionEditando(observacion.id)
                        setTextoEditado(observacion.texto)
                        setErrorObservacion('')
                        setMensajeObservacion('')
                      }}
                      className="!inline-flex !h-5 !w-6 !min-w-0 !shrink-0 !items-center !justify-center !rounded !border-0 !bg-transparent !p-0 !text-zinc-600 !shadow-none hover:!bg-zinc-500/10 focus-visible:!ring-1 focus-visible:!ring-zinc-400 disabled:opacity-50"
                    >
                      <RefreshCw size={11} aria-hidden="true" />
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        ) : null}
        {errorObservacion && (
          <p role="alert" className="mt-1 text-[9px] text-red-800">
            {errorObservacion}
          </p>
        )}
        {mensajeObservacion && (
          <p role="status" className="mt-1 text-[9px] text-green-800">
            {mensajeObservacion}
          </p>
        )}
      </div>
    </div>
  )
}
