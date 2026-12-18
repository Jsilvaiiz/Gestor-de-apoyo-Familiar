import { useEffect, useState } from "react";
import { estiloFondoCortina, obtenerFondoCortina } from "../utils/fondoCortina";
import "./LoginScreen.css";

interface CortinaBloqueoProps {
  onDesbloquear: () => void;
}

function CortinaBloqueo({ onDesbloquear }: CortinaBloqueoProps) {
  const [horaActual, setHoraActual] = useState(() => new Date());
  const [abierta, setAbierta] = useState(false);
  const [fondoCortina, setFondoCortina] = useState<string | null>(null);
  const [errorFondo, setErrorFondo] = useState("");

  useEffect(() => {
    const timer = window.setInterval(() => setHoraActual(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    try {
      setFondoCortina(obtenerFondoCortina());
    } catch (error) {
      setErrorFondo(`No se pudo leer el fondo guardado: ${String(error)}`);
    }
  }, []);

  useEffect(() => {
    if (abierta) return;

    const abrirConTecla = (event: KeyboardEvent) => {
      if (
        !event.ctrlKey &&
        !event.metaKey &&
        !event.altKey &&
        /^\p{L}$/u.test(event.key)
      ) {
        event.preventDefault();
        event.stopImmediatePropagation();
        setAbierta(true);
      }
    };

    window.addEventListener("keydown", abrirConTecla, true);
    return () =>
      window.removeEventListener("keydown", abrirConTecla, true);
  }, [abierta]);

  useEffect(() => {
    if (!abierta) return;
    const timer = window.setTimeout(onDesbloquear, 950);
    return () => window.clearTimeout(timer);
  }, [abierta, onDesbloquear]);

  return (
    <div
      className="login-shell lock-screen-shell"
      role="dialog"
      aria-modal="true"
      aria-label="Pantalla de bloqueo por inactividad"
    >
      <button
        type="button"
        autoFocus
        className={`login-cover${abierta ? " login-cover-open" : ""}`}
        style={estiloFondoCortina(fondoCortina)}
        aria-label="Deslizar para volver a la aplicación"
        onClick={() => setAbierta(true)}
      >
        <span className="login-cover-content">
          <time className="login-clock">
            {horaActual.toLocaleTimeString("es-CL", {
              hour: "2-digit",
              minute: "2-digit",
              hour12: false,
            })}
          </time>
          <span className="login-date">
            {horaActual.toLocaleDateString("es-CL", {
              weekday: "long",
              day: "numeric",
              month: "long",
              year: "numeric",
            })}
          </span>
          {errorFondo && (
            <span className="login-error" role="alert">
              {errorFondo}
            </span>
          )}
          <span className="login-cover-hint">Pulsa una tecla para continuar</span>
        </span>
      </button>
    </div>
  );
}

export default CortinaBloqueo;
