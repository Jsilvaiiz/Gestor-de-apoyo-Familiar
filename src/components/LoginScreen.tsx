import { useEffect, useState } from "react";
import { LockKeyhole, X } from "lucide-react";
import { estiloFondoCortina, obtenerFondoCortina } from "../utils/fondoCortina";
import "./LoginScreen.css";

const STORAGE_KEY = "gestor-usuarios-v2";
const MAX_USERS = 5;
const HASH_ITERATIONS = 150_000;

interface Usuario {
  nombre: string;
  passwordSalt: string;
  passwordHash: string;
}

type Pantalla = "seleccion" | "registro" | "contrasena";

function leerUsuarios(): Usuario[] {
  const guardado = localStorage.getItem(STORAGE_KEY);
  if (!guardado) return [];

  const usuarios: unknown = JSON.parse(guardado);
  if (
    !Array.isArray(usuarios) ||
    usuarios.length > MAX_USERS ||
    usuarios.some(
      (usuario) =>
        !usuario ||
        typeof usuario.nombre !== "string" ||
        typeof usuario.passwordSalt !== "string" ||
        !/^[0-9a-f]{32}$/i.test(usuario.passwordSalt) ||
        typeof usuario.passwordHash !== "string" ||
        !/^[0-9a-f]{64}$/i.test(usuario.passwordHash)
    )
  ) {
    throw new Error("Los datos de usuarios guardados no son válidos.");
  }

  return usuarios as Usuario[];
}

function bytesAHex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) =>
    byte.toString(16).padStart(2, "0")
  ).join("");
}

async function calcularHash(
  contrasena: string,
  salHex?: string
): Promise<{ salt: string; hash: string }> {
  const salt = salHex
    ? Uint8Array.from(
        salHex.match(/.{2}/g)?.map((byte) => parseInt(byte, 16)) ?? []
      )
    : crypto.getRandomValues(new Uint8Array(16));
  const clave = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(contrasena),
    "PBKDF2",
    false,
    ["deriveBits"]
  );
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt, iterations: HASH_ITERATIONS, hash: "SHA-256" },
    clave,
    256
  );
  return { salt: bytesAHex(salt), hash: bytesAHex(new Uint8Array(bits)) };
}

interface LoginScreenProps {
  onAuthenticated: (nombre: string) => void;
  errorSesion?: string;
}

function LoginScreen({
  onAuthenticated,
  errorSesion = "",
}: LoginScreenProps) {
  const [horaActual, setHoraActual] = useState(() => new Date());
  const [portadaAbierta, setPortadaAbierta] = useState(false);
  const [usuarios, setUsuarios] = useState<Usuario[]>([]);
  const [pantalla, setPantalla] = useState<Pantalla>("seleccion");
  const [usuarioSeleccionado, setUsuarioSeleccionado] = useState("");
  const [nombre, setNombre] = useState("");
  const [contrasena, setContrasena] = useState("");
  const [confirmacion, setConfirmacion] = useState("");
  const [error, setError] = useState("");
  const [cargando, setCargando] = useState(true);
  const [fondoCortina, setFondoCortina] = useState<string | null>(null);

  useEffect(() => {
    const timer = window.setInterval(() => setHoraActual(new Date()), 1000);
    try {
      setUsuarios(leerUsuarios());
    } catch (e) {
      setError(
        "No se pudieron leer las cuentas guardadas: " +
          (e instanceof Error ? e.message : String(e))
      );
    } finally {
      setCargando(false);
    }

    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    try {
      setFondoCortina(obtenerFondoCortina());
    } catch (e) {
      setError(
        "No se pudo leer el fondo guardado: " +
          (e instanceof Error ? e.message : String(e))
      );
    }
  }, []);

  useEffect(() => {
    if (portadaAbierta) return;

    const abrirConTecla = (event: KeyboardEvent) => {
      if (
        !event.ctrlKey &&
        !event.metaKey &&
        !event.altKey &&
        /^\p{L}$/u.test(event.key)
      ) {
        setPortadaAbierta(true);
      }
    };

    window.addEventListener("keydown", abrirConTecla);
    return () => window.removeEventListener("keydown", abrirConTecla);
  }, [portadaAbierta]);

  function volverASeleccion() {
    setPantalla("seleccion");
    setUsuarioSeleccionado("");
    setContrasena("");
    setConfirmacion("");
    setError("");
  }

  async function iniciarSesion(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");

    try {
      const usuario = usuarios.find(
        (cuenta) => cuenta.nombre === usuarioSeleccionado
      );
      if (
        !usuario ||
        (await calcularHash(contrasena, usuario.passwordSalt)).hash !==
          usuario.passwordHash
      ) {
        setError("La contraseña no es correcta.");
        return;
      }
      onAuthenticated(usuario.nombre);
    } catch (e) {
      setError(
        "No se pudo verificar la contraseña: " +
          (e instanceof Error ? e.message : String(e))
      );
    }
  }

  async function registrarUsuario(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    const nombreLimpio = nombre.trim();

    if (!nombreLimpio) {
      setError("Escribe un nombre para la cuenta.");
      return;
    }
    if (contrasena.length < 6) {
      setError("La contraseña debe tener al menos 6 caracteres.");
      return;
    }
    if (contrasena !== confirmacion) {
      setError("Las contraseñas no coinciden.");
      return;
    }

    try {
      const password = await calcularHash(contrasena);
      const cuentasActuales = leerUsuarios();
      if (cuentasActuales.length >= MAX_USERS) {
        setUsuarios(cuentasActuales);
        setError("Ya se alcanzó el límite de 5 usuarios.");
        return;
      }
      if (
        cuentasActuales.some(
          (usuario) =>
            usuario.nombre.toLocaleLowerCase() ===
            nombreLimpio.toLocaleLowerCase()
        )
      ) {
        setError("Ya existe una cuenta con ese nombre.");
        return;
      }

      const nuevaCuenta = {
        nombre: nombreLimpio,
        passwordSalt: password.salt,
        passwordHash: password.hash,
      };
      const cuentasActualizadas = [...cuentasActuales, nuevaCuenta];
      localStorage.setItem(STORAGE_KEY, JSON.stringify(cuentasActualizadas));
      setUsuarios(cuentasActualizadas);
      setNombre("");
      setContrasena("");
      setConfirmacion("");
      setUsuarioSeleccionado(nuevaCuenta.nombre);
      setPantalla("contrasena");
    } catch (e) {
      setError(
        "No se pudo guardar la cuenta: " +
          (e instanceof Error ? e.message : String(e))
      );
    }
  }

  return (
    <div className="login-shell" style={estiloFondoCortina(fondoCortina)}>
      <section className="login-panel" aria-label="Inicio de sesión">
        {pantalla === "seleccion" && (
          <>
            <h1>¿Quién va a iniciar sesión?</h1>
            <p className="login-subtitle">Selecciona tu cuenta para continuar</p>
            {cargando ? (
              <p className="login-subtitle">Cargando cuentas...</p>
            ) : usuarios.length ? (
              <div className="login-users">
                {usuarios.map((usuario) => (
                  <button
                    className="login-user"
                    key={usuario.nombre}
                    type="button"
                    onClick={() => {
                      setUsuarioSeleccionado(usuario.nombre);
                      setContrasena("");
                      setError("");
                      setPantalla("contrasena");
                    }}
                  >
                    <span className="login-avatar">
                      {usuario.nombre.slice(0, 1).toLocaleUpperCase()}
                    </span>
                    <span>{usuario.nombre}</span>
                  </button>
                ))}
              </div>
            ) : (
              <p className="login-empty">Aún no hay cuentas registradas.</p>
            )}
            {usuarios.length < MAX_USERS && (
              <button
                className="login-register-link"
                type="button"
                onClick={() => {
                  setError("");
                  setPantalla("registro");
                }}
              >
                Registrarse
              </button>
            )}
            {usuarios.length >= MAX_USERS && (
              <p className="login-limit">Se alcanzó el límite de 5 usuarios.</p>
            )}
          </>
        )}

        {pantalla === "contrasena" && (
          <>
            <button
              type="button"
              className="login-back"
              onClick={volverASeleccion}
            >
              <X size={15} aria-hidden="true" />
              Cambiar usuario
            </button>
            <div className="login-avatar login-selected-avatar">
              {usuarioSeleccionado.slice(0, 1).toLocaleUpperCase()}
            </div>
            <h1>{usuarioSeleccionado}</h1>
            <p className="login-subtitle">Escribe tu contraseña para iniciar</p>
            <form className="login-form" onSubmit={iniciarSesion}>
              <label htmlFor="login-password">Contraseña</label>
              <div className="login-password-field">
                <LockKeyhole size={17} aria-hidden="true" />
                <input
                  autoFocus
                  id="login-password"
                  type="password"
                  autoComplete="current-password"
                  value={contrasena}
                  onChange={(event) => setContrasena(event.target.value)}
                  required
                />
              </div>
              <button className="login-primary-button" type="submit">
                Iniciar sesión
              </button>
            </form>
          </>
        )}

        {pantalla === "registro" && (
          <>
            <button
              type="button"
              className="login-back"
              onClick={volverASeleccion}
            >
              <X size={15} aria-hidden="true" />
              Volver al inicio
            </button>
            <h1>Crear una cuenta</h1>
            <form className="login-form" onSubmit={registrarUsuario}>
              <label htmlFor="register-name">Nombre</label>
              <input
                autoFocus
                id="register-name"
                autoComplete="username"
                maxLength={40}
                value={nombre}
                onChange={(event) => setNombre(event.target.value)}
                required
              />
              <label htmlFor="register-password">Contraseña</label>
              <input
                id="register-password"
                type="password"
                autoComplete="new-password"
                minLength={6}
                value={contrasena}
                onChange={(event) => setContrasena(event.target.value)}
                required
              />
              <label htmlFor="register-confirm">Confirmar contraseña</label>
              <input
                id="register-confirm"
                type="password"
                autoComplete="new-password"
                minLength={6}
                value={confirmacion}
                onChange={(event) => setConfirmacion(event.target.value)}
                required
              />
              <button className="login-primary-button" type="submit">
                Crear cuenta
              </button>
            </form>
          </>
        )}

        {error && (
          <p className="login-error" role="alert">
            {error}
          </p>
        )}
        {errorSesion && (
          <p className="login-error" role="alert">
            {errorSesion}
          </p>
        )}
      </section>

      <button
        type="button"
        className={`login-cover${portadaAbierta ? " login-cover-open" : ""}`}
        style={estiloFondoCortina(fondoCortina)}
        aria-label="Deslizar para mostrar el inicio de sesión"
        onClick={() => setPortadaAbierta(true)}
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
          <span className="login-cover-hint">Pulsa una tecla para comenzar</span>
        </span>
      </button>
    </div>
  );
}

export default LoginScreen;
