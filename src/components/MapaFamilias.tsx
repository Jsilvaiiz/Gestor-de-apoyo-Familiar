import { useEffect, useMemo, useRef, useState } from "react";
import {
  latLngBounds,
  type CircleMarker as LeafletCircleMarker,
  type LatLngTuple,
} from "leaflet";
import {
  AttributionControl,
  CircleMarker,
  MapContainer,
  Popup,
  TileLayer,
  useMap,
  ZoomControl,
} from "react-leaflet";
import {
  leerFamilias,
  obtenerEstadoAcreditacionNinoSano,
  type Familia,
  type UbicacionFamilia,
} from "../utils/familias";
import { leerEtiquetas, type Etiqueta } from "../utils/etiquetas";
import {
  agruparFamiliasCercanas,
  CENTRO_MAPA_INICIAL,
  COLOR_PIN_DEFECTO,
  RADIO_GRUPO_KM,
} from "../utils/mapaFamilias";
import {
  calcularSesionesRutaRegular,
  obtenerClaveSesion,
  type EtapaRutaRegular,
  type SesionProgramada,
} from "../utils/rutaRegular";
import "leaflet/dist/leaflet.css";

interface MapaFamiliasProps {
  onVerFichaFamilia: (familiaId: string) => void;
  familiaParaEnfocarId: string | null;
}

const COLOR_TARJETA_ETAPA: Record<EtapaRutaRegular, string> = {
  1: "#ddd6fe",
  2: "#fce7a8",
  3: "#cfe4f8",
  4: "#d8ccf1",
};
const NOMBRE_ETAPA: Record<EtapaRutaRegular, string> = {
  1: "Etapa I",
  2: "Etapa II",
  3: "Etapa III",
  4: "Etapa IV",
};

const COLORES_GRUPOS = [
  "#38bdf8",
  "#f59e0b",
  "#a78bfa",
  "#34d399",
  "#f472b6",
  "#fb7185",
  "#2dd4bf",
  "#c084fc",
];

function ubicacionAPar(ubicacion: UbicacionFamilia): LatLngTuple {
  return [ubicacion.latitud, ubicacion.longitud];
}

function AjustarVistaMapa({
  puntos,
  posicionInicial,
}: {
  puntos: LatLngTuple[];
  posicionInicial?: LatLngTuple;
}) {
  const mapa = useMap();

  useEffect(() => {
    if (posicionInicial) return;
    if (puntos.length === 0) return;
    if (puntos.length === 1) {
      mapa.setView(puntos[0], 14);
      return;
    }
    mapa.fitBounds(latLngBounds(puntos), {
      padding: [36, 36],
      maxZoom: 14,
    });
  }, [mapa, puntos, posicionInicial]);

  return null;
}

function MarcadorFamilia({
  familia,
  borde,
  sesionProxima,
  etiquetas,
  enfocar,
  numeroGrupo,
  onVerFichaFamilia,
}: {
  familia: Familia & { ubicacion: UbicacionFamilia };
  borde: string;
  sesionProxima?: SesionProgramada;
  etiquetas: Etiqueta[];
  enfocar: boolean;
  numeroGrupo?: number;
  onVerFichaFamilia: (familiaId: string) => void;
}) {
  const mapa = useMap();
  const marcadorRef = useRef<LeafletCircleMarker>(null);
  const posicion = useMemo(
    () => ubicacionAPar(familia.ubicacion),
    [familia.ubicacion.latitud, familia.ubicacion.longitud]
  );
  const acreditacion = obtenerEstadoAcreditacionNinoSano(familia);
  const comentariosVisita = sesionProxima
    ? familia.comentariosVisita?.[obtenerClaveSesion(sesionProxima)] ?? []
    : [];
  const ultimoComentario = [...comentariosVisita].sort(
    (a, b) =>
      new Date(b.fechaCreacion).getTime() -
      new Date(a.fechaCreacion).getTime()
  )[0];
  const ultimaObservacion = [...(familia.observaciones ?? [])].sort(
    (a, b) =>
      new Date(b.fechaCreacion).getTime() -
      new Date(a.fechaCreacion).getTime()
  )[0];
  const detalleSesion = sesionProxima
    ? [
        sesionProxima.esAPS
          ? `APS · Sesión ${sesionProxima.numeroSesion} · ${NOMBRE_ETAPA[sesionProxima.etapa]} · Mes ${sesionProxima.numeroMes}`
          : null,
        sesionProxima.esASL
          ? `ASL · Mes ${sesionProxima.numeroMesASL ?? sesionProxima.numeroMes}`
          : null,
      ]
        .filter(Boolean)
        .join(" · ")
    : "";

  useEffect(() => {
    if (!enfocar || !marcadorRef.current) return;
    mapa.flyTo(posicion, 16, { duration: 0.6 });
    marcadorRef.current.openPopup();
  }, [enfocar, mapa, posicion]);

  return (
    <CircleMarker
      ref={marcadorRef}
      center={posicion}
      radius={9}
      pathOptions={{
        color: borde,
        fillColor: familia.ubicacion.color ?? COLOR_PIN_DEFECTO,
        fillOpacity: 0.9,
        weight: numeroGrupo === undefined ? 2 : 4,
      }}
    >
      <Popup
        minWidth={240}
        maxWidth={300}
        className={`map-family-popup ${
          sesionProxima
            ? `map-family-popup-stage-${sesionProxima.etapa}`
            : "map-family-popup-no-session"
        }`}
      >
        <div
          className="min-w-[220px] rounded-sm p-3 text-zinc-900 shadow-sm"
          style={{
            backgroundColor: sesionProxima
              ? COLOR_TARJETA_ETAPA[sesionProxima.etapa]
              : "#f4f4f5",
          }}
        >
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onVerFichaFamilia(familia.id)}
              className="min-w-0 flex-1 truncate !border-0 !bg-transparent !p-0 !text-left !text-sm !font-bold !text-zinc-900 !shadow-none hover:!underline"
            >
              {familia.nombre}
            </button>
            <span
              aria-label={sesionProxima ? "Próxima sesión pendiente" : "Sin próximas sesiones"}
              className={`h-4 w-4 shrink-0 rounded-full border-2 ${
                sesionProxima
                  ? "border-zinc-500"
                  : "border-zinc-400 bg-zinc-300"
              }`}
            />
          </div>
          {acreditacion && (
            <p
              className={`mb-1 mt-1 flex items-center gap-1 text-[10px] font-semibold ${
                acreditacion === "Realizada" ? "text-green-800" : "text-amber-900"
              }`}
            >
              {`Acreditación Niño sano: ${acreditacion.toLowerCase()}`}
            </p>
          )}
          {sesionProxima ? (
            <>
              <p className="mt-2 text-[10px] font-medium">
                Próxima sesión ·{" "}
                {sesionProxima.fecha.toLocaleDateString("es-CL", {
                  day: "numeric",
                  month: "long",
                  year: "numeric",
                })}
              </p>
              <p className="mt-1 text-[9px] opacity-75">{detalleSesion}</p>
              {(familia.etiquetas?.length ?? 0) > 0 && (
                <div className="mt-2 border-t border-black/15 pt-2">
                  <p className="mb-1 text-[9px] opacity-70">Etiquetas de la familia</p>
                  <div className="flex flex-wrap gap-1">
                    {familia.etiquetas?.slice(0, 5).map((valor) => {
                      const etiqueta = etiquetas.find(
                        (item) =>
                          item.id === valor ||
                          item.nombre.toLowerCase() === valor.toLowerCase()
                      );
                      return (
                        <span
                          key={valor}
                          className="max-w-full break-words rounded-sm px-1 py-0.5 text-[9px] text-white"
                          style={{
                            backgroundColor: etiqueta?.color ?? "#52525b",
                          }}
                        >
                          {etiqueta?.nombre ?? valor}
                        </span>
                      );
                    })}
                  </div>
                </div>
              )}
              {ultimoComentario && (
                <p className="mt-2 border-t border-black/15 pt-2 text-[10px]">
                  <span className="block text-[9px] opacity-70">
                    Comentario de esta visita
                  </span>
                  {ultimoComentario.texto}
                </p>
              )}
              {ultimaObservacion && (
                <p className="mt-2 border-t border-black/15 pt-2 text-[10px]">
                  <span className="block text-[9px] opacity-70">
                    Nota de la familia
                  </span>
                  {ultimaObservacion.texto}
                </p>
              )}
            </>
          ) : (
            <p className="mt-2 text-xs text-zinc-700">
              No hay próximas sesiones programadas.
            </p>
          )}
          <div className="mt-2 border-t border-black/15 pt-2">
            <p className="text-xs">
              {familia.direccion || "Sin dirección registrada"}
            </p>
            {numeroGrupo !== undefined && (
              <p className="mt-1 text-xs">
                Grupo sugerido {numeroGrupo} · hasta {RADIO_GRUPO_KM} km
              </p>
            )}
            <button
              type="button"
              onClick={() => onVerFichaFamilia(familia.id)}
              className="!border-0 !bg-transparent !px-0 !py-1 !text-left !text-sky-800 !shadow-none hover:!text-sky-950"
            >
              Abrir ficha familiar
            </button>
          </div>
        </div>
      </Popup>
    </CircleMarker>
  );
}

export default function MapaFamilias({
  onVerFichaFamilia,
  familiaParaEnfocarId,
}: MapaFamiliasProps) {
  const [familias, setFamilias] = useState<Familia[]>([]);
  const [etiquetas, setEtiquetas] = useState<Etiqueta[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let activo = true;
    const cargar = async () => {
      try {
        const registros = await leerFamilias();
        if (!activo) return;
        setFamilias(registros.filter((familia) => !familia.archivada));
        setError("");
      } catch (cause) {
        if (activo) {
          setError(`No se pudieron cargar las familias: ${String(cause)}`);
          setCargando(false);
        }
        return;
      }

      try {
        const catalogoEtiquetas = await leerEtiquetas();
        if (activo) {
          setEtiquetas(catalogoEtiquetas);
          setError("");
        }
      } catch (cause) {
        if (activo) {
          setEtiquetas([]);
          setError(`No se pudieron cargar las etiquetas: ${String(cause)}`);
        }
      } finally {
        if (activo) setCargando(false);
      }
    };

    void cargar();
    const actualizar = () => void cargar();
    window.addEventListener("familias-actualizadas", actualizar);
    window.addEventListener("etiquetas-actualizadas", actualizar);
    return () => {
      activo = false;
      window.removeEventListener("familias-actualizadas", actualizar);
      window.removeEventListener("etiquetas-actualizadas", actualizar);
    };
  }, []);

  const familiasUbicadas = useMemo(
    () =>
      familias.filter(
        (familia): familia is Familia & { ubicacion: UbicacionFamilia } =>
          familia.ubicacion !== undefined
      ),
    [familias]
  );
  const familiasSinUbicacion = useMemo(
    () => familias.filter((familia) => familia.ubicacion === undefined),
    [familias]
  );
  const grupos = useMemo(
    () => agruparFamiliasCercanas(familiasUbicadas),
    [familiasUbicadas]
  );
  const sesionesPorSemana = useMemo(
    () => calcularSesionesRutaRegular(familias),
    [familias]
  );
  const sesionProximaPorFamilia = useMemo(() => {
    const hoy = new Date();
    hoy.setHours(0, 0, 0, 0);
    const sesiones = Array.from(sesionesPorSemana.values()).flat();
    const proximas = new Map<string, SesionProgramada>();

    for (const sesion of sesiones) {
      if (sesion.realizada || sesion.fecha < hoy) continue;
      const actual = proximas.get(sesion.familia.id);
      if (!actual || sesion.fecha < actual.fecha) {
        proximas.set(sesion.familia.id, sesion);
      }
    }

    return proximas;
  }, [sesionesPorSemana]);
  const grupoPorFamilia = useMemo(() => {
    const indice = new Map<string, number>();
    grupos.forEach((grupo, grupoIndice) =>
      grupo.forEach((familia) => indice.set(familia.id, grupoIndice))
    );
    return indice;
  }, [grupos]);
  const puntos = useMemo(
    () => familiasUbicadas.map((familia) => ubicacionAPar(familia.ubicacion)),
    [familiasUbicadas]
  );
  const familiaParaEnfocar = familiasUbicadas.find(
    (familia) => familia.id === familiaParaEnfocarId
  );
  const posicionInicial = useMemo(
    () =>
      familiaParaEnfocar
        ? ubicacionAPar(familiaParaEnfocar.ubicacion)
        : undefined,
    [
      familiaParaEnfocar?.ubicacion.latitud,
      familiaParaEnfocar?.ubicacion.longitud,
    ]
  );

  return (
    <section className="relative isolate h-[calc(100vh-7rem)] min-h-[520px] w-full overflow-hidden text-white">
      <MapContainer
        center={CENTRO_MAPA_INICIAL}
        zoom={5}
        scrollWheelZoom
        zoomControl={false}
        attributionControl={false}
        className="absolute inset-0 z-0 h-full w-full"
      >
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        <ZoomControl position="topleft" />
        <AttributionControl position="bottomleft" prefix={false} />
        <AjustarVistaMapa puntos={puntos} posicionInicial={posicionInicial} />
        {familiasUbicadas.map((familia) => {
          const grupo = grupoPorFamilia.get(familia.id);
          const borde =
            grupo === undefined
              ? "#e2e8f0"
              : COLORES_GRUPOS[grupo % COLORES_GRUPOS.length];

          return (
            <MarcadorFamilia
              key={familia.id}
              familia={familia}
              borde={borde}
              sesionProxima={sesionProximaPorFamilia.get(familia.id)}
              etiquetas={etiquetas}
              enfocar={familia.id === familiaParaEnfocarId}
              numeroGrupo={grupo === undefined ? undefined : grupo + 1}
              onVerFichaFamilia={onVerFichaFamilia}
            />
          );
        })}
      </MapContainer>

      <header className="pointer-events-auto absolute left-14 top-3 z-[1000] w-[min(24rem,calc(100%-4.5rem))] border border-zinc-700 bg-neutral-900/90 p-4 shadow-xl backdrop-blur-md sm:left-16 sm:top-4">
        <p className="mb-1 text-[10px] font-semibold uppercase tracking-[0.16em] text-[var(--accent)]">
          Organización territorial
        </p>
        <h1 className="border-l-2 border-[var(--accent-button)] pl-3 text-lg font-bold tracking-tight">
          Mapa de reuniones
        </h1>
        <p className="mt-2 text-xs text-zinc-300">
          {familiasUbicadas.length} familias ubicadas · sugerencias de hasta{" "}
          {RADIO_GRUPO_KM} km entre integrantes.
        </p>
        {error && (
          <p role="alert" className="mt-2 border-l-2 border-red-500 pl-2 text-xs text-red-300">
            {error}
          </p>
        )}
        {cargando && (
          <p className="mt-1 text-xs text-zinc-400">Cargando familias…</p>
        )}
      </header>

      <div className="pointer-events-none absolute bottom-3 left-3 right-3 z-[1000] flex max-h-[48%] flex-col gap-2 sm:bottom-4 sm:left-auto sm:right-4 sm:top-4 sm:w-80 sm:max-h-none">
        <section className="pointer-events-auto max-h-[58%] shrink-0 overflow-y-auto border border-zinc-700 bg-neutral-900/90 p-4 shadow-xl backdrop-blur-md sm:max-h-[65%]">
          <h2 className="border-l-2 border-[var(--accent-button)] pl-3 text-base font-semibold">
            Grupos sugeridos ({grupos.length})
          </h2>
          <p className="mt-2 text-xs text-zinc-400">
            Distancia máxima de {RADIO_GRUPO_KM} km en línea recta por grupo.
          </p>
          {grupos.length === 0 ? (
            <p className="mt-3 text-sm text-zinc-400">
              Aún no hay grupos cercanos. Se necesitan al menos dos familias
              ubicadas.
            </p>
          ) : (
            <div className="mt-3 divide-y divide-zinc-700">
              {grupos.map((grupo, indice) => (
                <div
                  key={grupo.map((familia) => familia.id).join(":")}
                  className="py-3 first:pt-0 last:pb-0"
                >
                  <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold text-zinc-200">
                    <span
                      aria-hidden="true"
                      className="h-2.5 w-2.5 rounded-full"
                      style={{
                        backgroundColor:
                          COLORES_GRUPOS[indice % COLORES_GRUPOS.length],
                      }}
                    />
                    Grupo {indice + 1} · {grupo.length} familias
                  </h3>
                  <ul className="space-y-1">
                    {grupo.map((familia) => (
                      <li key={familia.id}>
                        <button
                          type="button"
                          onClick={() => onVerFichaFamilia(familia.id)}
                          className="!border-0 !bg-transparent !px-0 !py-1 !text-left !text-sm !text-sky-300 !shadow-none hover:!text-white"
                        >
                          {familia.nombre}
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="pointer-events-auto min-h-0 flex-1 overflow-y-auto border border-zinc-700 bg-neutral-900/90 p-4 shadow-xl backdrop-blur-md">
          <h2 className="border-l-2 border-zinc-600 pl-3 text-sm font-semibold text-zinc-200">
            Sin ubicación ({familiasSinUbicacion.length})
          </h2>
          {familiasSinUbicacion.length > 0 ? (
            <ul className="mt-2 space-y-1">
              {familiasSinUbicacion.map((familia) => (
                <li key={familia.id}>
                  <button
                    type="button"
                    onClick={() => onVerFichaFamilia(familia.id)}
                    className="!border-0 !bg-transparent !px-0 !py-1 !text-left !text-xs !text-zinc-300 !shadow-none hover:!text-white"
                  >
                    {familia.nombre} · marcar domicilio
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-xs text-zinc-400">
              Todas las familias activas tienen ubicación.
            </p>
          )}
        </section>
      </div>
    </section>
  );
}
