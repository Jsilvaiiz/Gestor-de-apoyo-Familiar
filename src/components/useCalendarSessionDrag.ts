import { useEffect, useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import {
  calcularSesionesRutaRegular,
  obtenerClaveSesion,
  type EtapaRutaRegular,
  type SesionProgramada,
} from '../utils/rutaRegular'
import {
  reprogramarVisitaFamilia,
  type Familia,
} from '../utils/familias'

interface SesionArrastrada {
  claveSesion: string
  familiaId: string
  esAPS: boolean
  esASL: boolean
  fechaOriginalAPS?: string
  fechaOriginalASL?: string
}

interface ArrastrePuntero {
  pointerId: number
  sesion: SesionArrastrada
  nombre: string
  etapa: EtapaRutaRegular
  fechaOrigenEnCalendario: string
  xInicial: number
  yInicial: number
  iniciado: boolean
  fechaDestino: string | null
}

interface ClickIgnorado {
  claveSesion: string
  expira: number
}

export interface TarjetaArrastrada {
  nombre: string
  etapa: EtapaRutaRegular
  x: number
  y: number
}

interface UseCalendarSessionDragOptions {
  familias: Familia[]
  onFamiliaActualizada: (familia: Familia) => void
  onError: (mensaje: string) => void
  onMoveComplete: () => void
}

function toDateKey(date: Date) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export function useCalendarSessionDrag({
  familias,
  onFamiliaActualizada,
  onError,
  onMoveComplete,
}: UseCalendarSessionDragOptions) {
  const [fechaDestinoArrastre, setFechaDestinoArrastre] = useState<string | null>(null)
  const [tarjetaArrastrada, setTarjetaArrastrada] = useState<TarjetaArrastrada | null>(null)
  const arrastrePunteroRef = useRef<ArrastrePuntero | null>(null)
  const clickIgnoradoRef = useRef<ClickIgnorado | null>(null)
  const familiasRef = useRef(familias)
  const callbacksRef = useRef({ onFamiliaActualizada, onError, onMoveComplete })

  familiasRef.current = familias
  callbacksRef.current = { onFamiliaActualizada, onError, onMoveComplete }

  useEffect(() => {
    function obtenerFechaBajoPuntero(event: PointerEvent) {
      return document
        .elementFromPoint(event.clientX, event.clientY)
        ?.closest<HTMLElement>('[data-calendar-date]')
        ?.dataset.calendarDate ?? null
    }

    function moverPuntero(event: PointerEvent) {
      const arrastre = arrastrePunteroRef.current
      if (!arrastre || event.pointerId !== arrastre.pointerId) return

      if (
        !arrastre.iniciado &&
        Math.hypot(event.clientX - arrastre.xInicial, event.clientY - arrastre.yInicial) < 10
      ) {
        return
      }

      arrastre.iniciado = true
      arrastre.fechaDestino = obtenerFechaBajoPuntero(event)
      setFechaDestinoArrastre(arrastre.fechaDestino)
      setTarjetaArrastrada((tarjeta) =>
        tarjeta
          ? { ...tarjeta, x: event.clientX, y: event.clientY }
          : {
              nombre: arrastre.nombre,
              etapa: arrastre.etapa,
              x: event.clientX,
              y: event.clientY,
            }
      )
      event.preventDefault()
    }

    function terminarArrastre(event: PointerEvent) {
      const arrastre = arrastrePunteroRef.current
      if (!arrastre || event.pointerId !== arrastre.pointerId) return

      arrastrePunteroRef.current = null
      setFechaDestinoArrastre(null)
      setTarjetaArrastrada(null)
      if (!arrastre.iniciado) return

      const fechaDestino = obtenerFechaBajoPuntero(event) ?? arrastre.fechaDestino
      if (!fechaDestino) {
        clickIgnoradoRef.current = {
          claveSesion: arrastre.sesion.claveSesion,
          expira: Date.now() + 100,
        }
        callbacksRef.current.onError('Suelta la sesión sobre un día del calendario.')
        return
      }
      if (fechaDestino === arrastre.fechaOrigenEnCalendario) return
      clickIgnoradoRef.current = {
        claveSesion: arrastre.sesion.claveSesion,
        expira: Date.now() + 100,
      }

      void (async () => {
        try {
          const sesionesActuales = calcularSesionesRutaRegular(familiasRef.current)
          const sesionExiste = [...sesionesActuales.values()].flat().some(
            (sesion) =>
              sesion.familia.id === arrastre.sesion.familiaId &&
              sesion.esAPS === arrastre.sesion.esAPS &&
              sesion.esASL === arrastre.sesion.esASL &&
              (!arrastre.sesion.fechaOriginalAPS ||
                toDateKey(sesion.fechaOriginal) ===
                  arrastre.sesion.fechaOriginalAPS) &&
              (!arrastre.sesion.fechaOriginalASL ||
                (sesion.fechaOriginalASL !== undefined &&
                  toDateKey(sesion.fechaOriginalASL) ===
                    arrastre.sesion.fechaOriginalASL))
          )
          if (!sesionExiste) {
            throw new Error('La sesión ya no está disponible')
          }

          const familiaActualizada = await reprogramarVisitaFamilia(
            arrastre.sesion.familiaId,
            {
              aps: arrastre.sesion.fechaOriginalAPS,
              asl: arrastre.sesion.fechaOriginalASL,
            },
            fechaDestino
          )
          callbacksRef.current.onFamiliaActualizada(familiaActualizada)
          window.dispatchEvent(new Event('familias-actualizadas'))
          callbacksRef.current.onMoveComplete()
        } catch (error) {
          callbacksRef.current.onError(`No se pudo mover la sesión: ${String(error)}`)
        }
      })()
    }

    function cancelarArrastre(event: PointerEvent) {
      const arrastre = arrastrePunteroRef.current
      if (!arrastre || event.pointerId !== arrastre.pointerId) return
      arrastrePunteroRef.current = null
      setFechaDestinoArrastre(null)
      setTarjetaArrastrada(null)
    }

    window.addEventListener('pointermove', moverPuntero, { passive: false })
    window.addEventListener('pointerup', terminarArrastre)
    window.addEventListener('pointercancel', cancelarArrastre)
    return () => {
      window.removeEventListener('pointermove', moverPuntero)
      window.removeEventListener('pointerup', terminarArrastre)
      window.removeEventListener('pointercancel', cancelarArrastre)
    }
  }, [])

  function iniciarArrastre(
    sesion: SesionProgramada,
    event: ReactPointerEvent<HTMLButtonElement>
  ) {
    if (event.button !== 0) return
    event.stopPropagation()
    arrastrePunteroRef.current = {
      pointerId: event.pointerId,
      nombre: sesion.familia.nombre,
      etapa: sesion.etapa,
      fechaOrigenEnCalendario: toDateKey(sesion.fecha),
      sesion: {
        claveSesion: obtenerClaveSesion(sesion),
        familiaId: sesion.familia.id,
        esAPS: sesion.esAPS,
        esASL: sesion.esASL,
        fechaOriginalAPS: sesion.esAPS
          ? toDateKey(sesion.fechaOriginal)
          : undefined,
        fechaOriginalASL: sesion.fechaOriginalASL
          ? toDateKey(sesion.fechaOriginalASL)
          : undefined,
      },
      xInicial: event.clientX,
      yInicial: event.clientY,
      iniciado: false,
      fechaDestino: null,
    }
  }

  function debeIgnorarClick(sesion: SesionProgramada) {
    const clickIgnorado = clickIgnoradoRef.current
    if (!clickIgnorado) return false
    clickIgnoradoRef.current = null
    return (
      Date.now() < clickIgnorado.expira &&
      obtenerClaveSesion(sesion) === clickIgnorado.claveSesion
    )
  }

  return {
    fechaDestinoArrastre,
    tarjetaArrastrada,
    iniciarArrastre,
    debeIgnorarClick,
  }
}
