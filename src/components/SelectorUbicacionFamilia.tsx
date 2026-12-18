import { useEffect, useState } from "react";
import {
  CircleMarker,
  MapContainer,
  Popup,
  TileLayer,
  useMapEvents,
} from "react-leaflet";
import type { LatLngTuple, LeafletMouseEvent } from "leaflet";
import {
  editarFamilia,
  leerFamilias,
  type Familia,
  type UbicacionFamilia,
} from "../utils/familias";
import {
  CENTRO_MAPA_INICIAL,
  COLOR_PIN_DEFECTO,
  COLORES_PIN_RECOMENDADOS,
} from "../utils/mapaFamilias";
import "leaflet/dist/leaflet.css";

interface SelectorUbicacionFamiliaProps {
  familia: Familia;
}

function CapturarClicMapa({
  onSeleccionar,
}: {
  onSeleccionar: (ubicacion: UbicacionFamilia) => void;
}) {
  useMapEvents({
    click(event: LeafletMouseEvent) {
      onSeleccionar({
        latitud: event.latlng.lat,
        longitud: event.latlng.lng,
      });
    },
  });
  return null;
}

function formatoCoordenada(valor: number): string {
  return valor.toFixed(5);
}

export default function SelectorUbicacionFamilia({
  familia,
}: SelectorUbicacionFamiliaProps) {
  const [ubicacionSeleccionada, setUbicacionSeleccionada] =
    useState<UbicacionFamilia | null>(familia.ubicacion ?? null);
  const [colorMarcador, setColorMarcador] = useState(
    familia.ubicacion?.color ?? COLOR_PIN_DEFECTO
  );
  const [guardando, setGuardando] = useState(false);
  const [mensaje, setMensaje] = useState("");
  const [error, setError] = useState(false);

  useEffect(() => {
    setUbicacionSeleccionada(familia.ubicacion ?? null);
    setColorMarcador(familia.ubicacion?.color ?? COLOR_PIN_DEFECTO);
  }, [familia.id, familia.ubicacion?.latitud, familia.ubicacion?.longitud]);

  const sinCambios =
    ubicacionSeleccionada === null
      ? familia.ubicacion === undefined
      : familia.ubicacion?.latitud === ubicacionSeleccionada.latitud &&
        familia.ubicacion.longitud === ubicacionSeleccionada.longitud &&
        (familia.ubicacion.color ?? COLOR_PIN_DEFECTO) === colorMarcador;

  async function guardarUbicacion() {
    if (guardando || sinCambios) return;
    setGuardando(true);
    setMensaje("");
    setError(false);
    try {
      const familias = await leerFamilias();
      const actual = familias.find((registro) => registro.id === familia.id);
      if (!actual) throw new Error("La familia ya no existe.");
      await editarFamilia({
        ...actual,
        ubicacion: ubicacionSeleccionada
          ? { ...ubicacionSeleccionada, color: colorMarcador }
          : undefined,
      });
      setMensaje(
        ubicacionSeleccionada
          ? "Ubicación guardada en este dispositivo."
          : "Ubicación quitada."
      );
    } catch (cause) {
      setMensaje(`No se pudo guardar la ubicación: ${String(cause)}`);
      setError(true);
    } finally {
      setGuardando(false);
    }
  }

  const posicion: LatLngTuple = ubicacionSeleccionada
    ? [ubicacionSeleccionada.latitud, ubicacionSeleccionada.longitud]
    : CENTRO_MAPA_INICIAL;

  return (
    <section
      aria-labelledby="ubicacion-familia"
      className="border-b border-zinc-700 py-6"
    >
      <header className="mb-4">
        <h2
          id="ubicacion-familia"
          className="border-l-2 border-[var(--accent-button)] pl-3 text-lg font-bold tracking-wide text-white"
        >
          Ubicación del domicilio
        </h2>
        <p className="mt-2 text-sm text-zinc-400">
          Busca el sector y haz clic en el mapa para ubicar esta familia.
        </p>
        <p className="mt-1 text-xs text-zinc-500">
          La dirección escrita no se envía. El proveedor del mapa sí recibe
          solicitudes de las teselas del área que visualizas.
        </p>
      </header>

      <div className="h-[320px] overflow-hidden border border-zinc-700">
        <MapContainer
          key={familia.id}
          center={posicion}
          zoom={ubicacionSeleccionada ? 15 : 5}
          scrollWheelZoom
          className="h-full w-full"
        >
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          />
          <CapturarClicMapa
            onSeleccionar={(ubicacion) => {
              setUbicacionSeleccionada(ubicacion);
              setMensaje("");
              setError(false);
            }}
          />
          {ubicacionSeleccionada && (
            <CircleMarker
              center={posicion}
              radius={9}
              pathOptions={{
                color: "#e0f2fe",
                fillColor: colorMarcador,
                fillOpacity: 0.9,
                weight: 2,
              }}
            >
              <Popup>
                <span className="text-sm">{familia.nombre}</span>
              </Popup>
            </CircleMarker>
          )}
        </MapContainer>
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-zinc-400">
          {ubicacionSeleccionada
            ? `Coordenadas: ${formatoCoordenada(ubicacionSeleccionada.latitud)}, ${formatoCoordenada(ubicacionSeleccionada.longitud)}`
            : "No se ha marcado una ubicación."}
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2 text-xs text-zinc-300">
            <span id="colores-pin-label">Color del pin</span>
            <div
              role="group"
              aria-labelledby="colores-pin-label"
              className="flex overflow-hidden border border-zinc-500"
            >
              {COLORES_PIN_RECOMENDADOS.map((color, indice) => (
                <button
                  key={color}
                  type="button"
                  aria-label={`Color recomendado ${indice + 1}`}
                  aria-pressed={colorMarcador === color}
                  title={`Color ${color}`}
                  onClick={() => {
                    setColorMarcador(color);
                    setMensaje("");
                    setError(false);
                  }}
                  className={`h-7 w-7 !rounded-none !border-0 !p-0 !shadow-none ${
                    colorMarcador === color
                      ? "z-10 !outline !outline-2 !outline-white !outline-offset-[-3px]"
                      : "hover:brightness-125"
                  }`}
                  style={{ backgroundColor: color }}
                />
              ))}
            </div>
            <label
              title="Elegir otro color"
              className="relative flex h-7 w-7 cursor-pointer items-center justify-center overflow-hidden border border-zinc-500 text-base font-semibold text-white"
              style={{ backgroundColor: colorMarcador }}
            >
              <input
                type="color"
                value={colorMarcador}
                onChange={(event) => {
                  setColorMarcador(event.target.value);
                  setMensaje("");
                  setError(false);
                }}
                aria-label="Elegir otro color para el pin"
                className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
              />
              <span aria-hidden="true" className="pointer-events-none">
                +
              </span>
            </label>
          </div>
          {ubicacionSeleccionada && (
            <button
              type="button"
              onClick={() => {
                setUbicacionSeleccionada(null);
                setMensaje("");
                setError(false);
              }}
              disabled={guardando}
              className="!border-0 !bg-transparent !px-1 !py-1 !text-sm !text-zinc-400 !shadow-none hover:!text-white disabled:opacity-50"
            >
              Quitar marcador
            </button>
          )}
          <button
            type="button"
            onClick={() => void guardarUbicacion()}
            disabled={guardando || sinCambios}
            className="border border-[var(--accent-button)] bg-[var(--accent-button)] px-4 py-2 text-sm font-semibold text-white hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {guardando ? "Guardando…" : "Guardar ubicación"}
          </button>
        </div>
      </div>
      {mensaje && (
        <p
          role={error ? "alert" : "status"}
          className={`mt-2 text-sm ${
            error ? "text-red-300" : "text-emerald-300"
          }`}
        >
          {mensaje}
        </p>
      )}
    </section>
  );
}
