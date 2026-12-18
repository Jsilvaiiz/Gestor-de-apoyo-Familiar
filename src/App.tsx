import { useEffect, useState } from "react";

import SnippetCalendar from "./components/SnippetCalendar";
import FamiliaList from "./components/FamiliaList";
import FamiliaDetalle from "./components/FamiliaDetalle";
import FamiliaForm from "./components/FamiliaForm";
import AdministradorEtiquetas from "./components/AdministradorEtiquetas";
import Navbar from "./components/Navbar";
import BarraLateral, { type Vista } from "./components/BarraLateral";
import FamiliasExcelSync from "./components/FamiliasExcelSync";
import BarraInferior from "./components/BarraInferior";
import VisitasList from "./components/VisitasList";
import type { SesionProgramada } from "./utils/rutaRegular";

import { migrarEtiquetasAntiguas } from "./utils/migrarEtiquetas";
import LoginScreen from "./components/LoginScreen";
import PlanillaLocalSync from "./components/PlanillaLocalSync";
import GoogleSheetsSync from "./components/GoogleSheetsSync";
import CortinaBloqueo from "./components/CortinaBloqueo";
import MapaFamilias from "./components/MapaFamilias";

const TIEMPOS_BLOQUEO_MINUTOS = [1, 2, 5, 10, 15, 30];
const CLAVE_TIEMPO_BLOQUEO = "tiempo-bloqueo-inactividad";
const CLAVE_SESION_ACTIVA = "gestor-sesion-activa";

function leerSesionActiva(): { usuario: string | null; error: string } {
  try {
    const usuario = sessionStorage.getItem(CLAVE_SESION_ACTIVA)?.trim();
    return { usuario: usuario || null, error: "" };
  } catch (error) {
    return {
      usuario: null,
      error: `No se pudo restaurar la sesión: ${String(error)}`,
    };
  }
}

function App() {
  const [sesionInicial] = useState(leerSesionActiva);
  const [usuarioActivo, setUsuarioActivo] = useState<string | null>(
    sesionInicial.usuario
  );
  const [errorSesion, setErrorSesion] = useState(sesionInicial.error);
  const [cortinaActiva, setCortinaActiva] = useState(false);
  const [tiempoBloqueoMinutos, setTiempoBloqueoMinutos] = useState(2);
  const [errorConfiguracion, setErrorConfiguracion] = useState("");
  const [vista, setVista] = useState<Vista>("calendario");
  const [familiaDetalleId, setFamiliaDetalleId] = useState<string | null>(null);
  const [familiaMapaId, setFamiliaMapaId] = useState<string | null>(null);
  const [barraLateralAbierta, setBarraLateralAbierta] = useState(false);
  const [errorMigracion, setErrorMigracion] = useState("");
  const [familiasSeleccionadasCalendario, setFamiliasSeleccionadasCalendario] =
    useState<string[] | null>(null);

  useEffect(() => {
    void migrarEtiquetasAntiguas().catch((error) => {
      setErrorMigracion(
        "No se pudieron actualizar las etiquetas antiguas: " +
          String(error)
      );
    });
  }, []);

  useEffect(() => {
    try {
      const guardado = localStorage.getItem(CLAVE_TIEMPO_BLOQUEO);
      if (guardado === null) return;

      const minutos = Number(guardado);
      if (!TIEMPOS_BLOQUEO_MINUTOS.includes(minutos)) {
        setErrorConfiguracion(
          "El tiempo de bloqueo guardado no es válido. Se usará el valor predeterminado."
        );
        return;
      }
      setTiempoBloqueoMinutos(minutos);
    } catch (error) {
      setErrorConfiguracion(
        "No se pudo leer el tiempo de bloqueo: " + String(error)
      );
    }
  }, []);

  useEffect(() => {
    if (!usuarioActivo || cortinaActiva) return;

    const tiempoLimite = tiempoBloqueoMinutos * 60 * 1000;
    let ultimaActividad = Date.now();
    let temporizador: number;
    const bloquear = () => {
      setFamiliaMapaId(null);
      setVista((vistaActual) =>
        vistaActual === "MapaFamilias" ? "calendario" : vistaActual
      );
      setCortinaActiva(true);
    };
    const programarBloqueo = (demora = tiempoLimite) => {
      window.clearTimeout(temporizador);
      temporizador = window.setTimeout(bloquear, demora);
    };
    const registrarActividad = () => {
      const ahora = Date.now();
      if (ahora - ultimaActividad >= tiempoLimite) {
        bloquear();
        return;
      }
      ultimaActividad = ahora;
      programarBloqueo();
    };
    const revisarAlVolver = () => {
      if (document.visibilityState !== "visible") return;
      const inactivoPor = Date.now() - ultimaActividad;
      if (inactivoPor >= tiempoLimite) {
        bloquear();
      } else {
        programarBloqueo(tiempoLimite - inactivoPor);
      }
    };
    const eventosActividad = [
      "pointerdown",
      "pointermove",
      "keydown",
      "touchstart",
      "wheel",
      "scroll",
    ] as const;

    programarBloqueo();
    eventosActividad.forEach((evento) =>
      window.addEventListener(evento, registrarActividad, { passive: true })
    );
    document.addEventListener("visibilitychange", revisarAlVolver);

    return () => {
      window.clearTimeout(temporizador);
      eventosActividad.forEach((evento) =>
        window.removeEventListener(evento, registrarActividad)
      );
      document.removeEventListener("visibilitychange", revisarAlVolver);
    };
  }, [usuarioActivo, cortinaActiva, tiempoBloqueoMinutos]);

  // Fecha seleccionada por la usuaria
  const [fechaSeleccionada, setFechaSeleccionada] =
    useState(() => new Date());

  // Mes que actualmente muestra el calendario
  const [mesVisible, setMesVisible] = useState(() => {
    const hoy = new Date();

    return new Date(
      hoy.getFullYear(),
      hoy.getMonth(),
      1
    );
  });

  if (!usuarioActivo) {
    return (
      <LoginScreen
        onAuthenticated={iniciarSesion}
        errorSesion={errorSesion}
      />
    );
  }

  function iniciarSesion(nombre: string) {
    setUsuarioActivo(nombre);
    setCortinaActiva(false);
    try {
      sessionStorage.setItem(CLAVE_SESION_ACTIVA, nombre);
      setErrorSesion("");
    } catch (error) {
      setErrorSesion(`No se pudo mantener la sesión al recargar: ${String(error)}`);
    }
  }

  function cerrarSesion() {
    setUsuarioActivo(null);
    setCortinaActiva(false);
    try {
      sessionStorage.removeItem(CLAVE_SESION_ACTIVA);
      setErrorSesion("");
    } catch (error) {
      setErrorSesion(`No se pudo cerrar la sesión guardada: ${String(error)}`);
    }
  }

  function cambiarTiempoBloqueo(minutos: number) {
    try {
      localStorage.setItem(CLAVE_TIEMPO_BLOQUEO, String(minutos));
      setTiempoBloqueoMinutos(minutos);
      setErrorConfiguracion("");
    } catch (error) {
      setErrorConfiguracion(
        "No se pudo guardar el tiempo de bloqueo: " + String(error)
      );
    }
  }

  // Regresa a la fecha y al mes actuales
  function volverAHoy() {
    const hoy = new Date();

    setFechaSeleccionada(hoy);

    setMesVisible(
      new Date(hoy.getFullYear(), hoy.getMonth(), 1)
    );

    setVista("calendario");
  }

  function irASesion(sesion: SesionProgramada) {
    const fecha = new Date(sesion.fecha);
    setFechaSeleccionada(fecha);
    setMesVisible(new Date(fecha.getFullYear(), fecha.getMonth(), 1));
    setVista("calendario");
  }

  function abrirFichaFamilia(familiaId: string) {
    setFamiliaDetalleId(familiaId);
    setVista("FamiliaDetalle");
  }

  function verUbicacionFamilia(familiaId: string) {
    setFamiliaMapaId(familiaId);
    setVista("MapaFamilias");
  }

  function volverAListaFamilias() {
    setFamiliaDetalleId(null);
    setVista("FamiliaList");
  }

  return (
    <div className="flex h-screen flex-col bg-neutral-950 text-white">

      {/* Barra de navegación */}
      <Navbar
        usuarioActivo={usuarioActivo}
        onCerrarSesion={cerrarSesion}
        tiempoBloqueoMinutos={tiempoBloqueoMinutos}
        onCambiarTiempoBloqueo={cambiarTiempoBloqueo}
        errorConfiguracion={errorConfiguracion}
        vistaActual={vista}
        barraLateralAbierta={barraLateralAbierta}
        onAbrirBarraLateral={() => setBarraLateralAbierta(true)}
        fechaSeleccionada={fechaSeleccionada}
        onCambiarVista={setVista}
        onVolverAHoy={volverAHoy}
        onIrASesion={irASesion}
        onIrARecordatorio={(fecha) => {
          setFechaSeleccionada(fecha)
          setMesVisible(new Date(fecha.getFullYear(), fecha.getMonth(), 1))
          setVista("calendario")
        }}
        onSeleccionarFamilia={abrirFichaFamilia}
      />
      <PlanillaLocalSync />
      <GoogleSheetsSync />

      {errorSesion && (
        <p role="alert" className="bg-red-900/40 px-5 py-2 text-sm text-red-300">
          {errorSesion}
        </p>
      )}
      {errorMigracion && (
        <p
          role="alert"
          className="bg-red-900/40 px-5 py-2 text-sm text-red-300"
        >
          {errorMigracion}
        </p>
      )}
      <FamiliasExcelSync />
      {/* Contenido principal */}
      <div className="flex min-h-0 flex-1">
        <BarraLateral
          abierta={barraLateralAbierta}
          vistaActual={vista}
          familiasSeleccionadas={familiasSeleccionadasCalendario}
          onCambiarVista={setVista}
          onCerrar={() => setBarraLateralAbierta(false)}
          onIrASesion={irASesion}
        />
        <main className="min-h-0 min-w-0 flex-1 overflow-y-auto bg-zinc-800 text-white">

        {vista === "calendario" ? (
          <SnippetCalendar
            selectedDate={fechaSeleccionada}
            onSelectDate={setFechaSeleccionada}
            visibleMonth={mesVisible}
            onVisibleMonthChange={setMesVisible}
            familiasSeleccionadas={familiasSeleccionadasCalendario}
            onFamiliasSeleccionadasChange={setFamiliasSeleccionadasCalendario}
            onVerFichaFamilia={abrirFichaFamilia}
            onVerUbicacionFamilia={verUbicacionFamilia}
          />
        ) : vista === "FamiliaList" ? (
          <FamiliaList onVerFicha={abrirFichaFamilia} />
        ) : vista === "FamiliaDetalle" ? (
          familiaDetalleId ? (
            <FamiliaDetalle
              familiaId={familiaDetalleId}
              onVolver={volverAListaFamilias}
              onVerUbicacionFamilia={verUbicacionFamilia}
            />
          ) : (
            <FamiliaList onVerFicha={abrirFichaFamilia} />
          )
        ) : vista === "FamiliaForm" ? (
          <FamiliaForm />
        ) : vista === "MapaFamilias" ? (
          <MapaFamilias
            onVerFichaFamilia={abrirFichaFamilia}
            familiaParaEnfocarId={familiaMapaId}
          />
        ) : vista === "AdministradorEtiquetas" ? (
          <AdministradorEtiquetas />
        ) : vista === "VisitasList" ? (
          <VisitasList
            onSeleccionarSesion={irASesion}
            familiasSeleccionadas={familiasSeleccionadasCalendario}
          />
        ) : null}

        </main>
      </div>
      <BarraInferior />
      {cortinaActiva && (
        <CortinaBloqueo onDesbloquear={() => setCortinaActiva(false)} />
      )}
    </div>
  );
}

export default App;
