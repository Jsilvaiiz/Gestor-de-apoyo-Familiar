import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  clearSpreadsheet,
  connectGoogle,
  disconnectGoogle,
  getGoogleConnectionStatus,
  getSpreadsheet,
  setSpreadsheetUrl,
} from "../services/google";
import {
  importarFamiliasDesdeGoogle,
  sincronizarFamiliasDesdeGoogle,
} from "../utils/googleFamilias";

export default function GoogleSheets() {
  const [connected, setConnected] = useState(false);
  const [spreadsheetId, setSpreadsheetId] = useState<string | null>(null);
  const [spreadsheetUrl, setSpreadsheetUrlInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const loadInitialState = useCallback(async () => {
    const [status, configuredSpreadsheet] = await Promise.all([
      getGoogleConnectionStatus(),
      getSpreadsheet(),
    ]);
    setConnected(status.connected);
    setSpreadsheetId(configuredSpreadsheet);
  }, []);

  useEffect(() => {
    loadInitialState().catch((cause: unknown) => setError(String(cause)));
  }, [loadInitialState]);

  async function runOperation(operation: () => Promise<void>) {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await operation();
    } catch (cause) {
      setError(String(cause));
    } finally {
      setBusy(false);
    }
  }

  async function handleConnect() {
    await runOperation(async () => {
      await connectGoogle();
      setConnected(true);
      setMessage("Cuenta de Google conectada.");
      window.dispatchEvent(new Event("google-sheets-configurada"));
    });
  }

  async function handleDisconnect() {
    await runOperation(async () => {
      await disconnectGoogle();
      setConnected(false);
      setSpreadsheetId(null);
      setMessage("Cuenta desconectada y planilla eliminada.");
      window.dispatchEvent(new Event("google-sheets-configurada"));
    });
  }

  async function handleSetSpreadsheet(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await runOperation(async () => {
      const id = await setSpreadsheetUrl(spreadsheetUrl);
      setSpreadsheetId(id);
      setSpreadsheetUrlInput("");
      const cantidad = await importarFamiliasDesdeGoogle(id);
      setMessage(
        cantidad > 0
          ? `Planilla configurada. Se cargaron ${cantidad} familias en el archivo local cifrado.`
          : "Planilla configurada. La pestaña Familias está vacía; se mantienen los datos locales."
      );
      window.dispatchEvent(new Event("google-sheets-configurada"));
    });
  }

  async function handleImportFamilies() {
    await runOperation(async () => {
      const cantidad = await sincronizarFamiliasDesdeGoogle();
      setMessage(
        cantidad === null
          ? "Google no está conectado; se mantienen los datos locales."
          : cantidad === 0
            ? "La pestaña está vacía; se mantienen los datos locales."
            : `Se actualizaron ${cantidad} familias desde Google Sheets.`
      );
    });
  }

  async function handleClearSpreadsheet() {
    await runOperation(async () => {
      await clearSpreadsheet();
      setSpreadsheetId(null);
      setMessage("Planilla desconectada.");
      window.dispatchEvent(new Event("google-sheets-configurada"));
    });
  }

  return (
    <section className="mx-auto max-w-6xl space-y-5 p-6 text-white">
      <header>
        <h1 className="text-xl font-semibold">Google Sheets</h1>
        <p className="mt-1 text-sm text-zinc-400">
          Conecta una cuenta y trabaja con una planilla a la vez.
        </p>
      </header>

      {error && (
        <p role="alert" className="rounded border border-red-800 bg-red-950/60 p-3 text-sm text-red-200">
          {error}
        </p>
      )}
      {message && (
        <p role="status" className="rounded border border-emerald-800 bg-emerald-950/50 p-3 text-sm text-emerald-200">
          {message}
        </p>
      )}

      <section className="space-y-3 rounded-lg border border-zinc-700 bg-neutral-900 p-4">
        <h2 className="font-medium">Cuenta Google</h2>
        <p className="text-sm text-zinc-400">
          Estado: {connected ? "Conectada" : "Desconectada"}
        </p>
        {connected ? (
          <button type="button" disabled={busy} onClick={handleDisconnect} className="!border-zinc-600 !bg-zinc-800 px-3 py-2 text-sm disabled:opacity-50">
            Desconectar Google
          </button>
        ) : (
          <button type="button" disabled={busy} onClick={handleConnect} className="!border-cyan-700 !bg-cyan-800 px-3 py-2 text-sm disabled:opacity-50">
            Conectar Google
          </button>
        )}
      </section>

      {connected && (
        <section className="space-y-3 rounded-lg border border-zinc-700 bg-neutral-900 p-4">
          <h2 className="font-medium">Planilla</h2>
          {spreadsheetId ? (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="break-all text-sm text-zinc-300">
                Planilla configurada: <code>{spreadsheetId}</code>
              </p>
              <button type="button" disabled={busy} onClick={handleClearSpreadsheet} className="!border-zinc-600 !bg-zinc-800 px-3 py-2 text-sm disabled:opacity-50">
                Quitar planilla
              </button>
              <button type="button" disabled={busy || !spreadsheetId} onClick={handleImportFamilies} className="!border-cyan-700 !bg-cyan-800 px-3 py-2 text-sm disabled:opacity-50">
                Actualizar calendario desde Google
              </button>
            </div>
          ) : (
            <form onSubmit={handleSetSpreadsheet} className="flex flex-wrap gap-2">
              <label className="sr-only" htmlFor="google-spreadsheet-url">URL de Google Sheets</label>
              <input
                id="google-spreadsheet-url"
                type="url"
                required
                value={spreadsheetUrl}
                onChange={(event) => setSpreadsheetUrlInput(event.target.value)}
                placeholder="Pega la URL de Google Sheets"
                className="min-w-[18rem] flex-1 rounded border border-zinc-600 bg-zinc-800 px-3 py-2 text-sm"
              />
              <button type="submit" disabled={busy} className="!border-cyan-700 !bg-cyan-800 px-3 py-2 text-sm disabled:opacity-50">
                Validar y configurar
              </button>
            </form>
          )}
        </section>
      )}

      {connected && spreadsheetId && (
        <section className="space-y-4 rounded-lg border border-zinc-700 bg-neutral-900 p-4">
          <h2 className="font-medium">Sincronización automática</h2>
          <p className="text-sm text-zinc-400">
            Los cambios del calendario se guardan en la fila de la familia en
            Google Sheets. Las fechas de visitas se actualizan en
            Acompañamientos; usa el botón de actualización para volver a cargar
            los datos de Google en el calendario.
          </p>
        </section>
      )}
      {busy && <p role="status" className="text-sm text-zinc-400">Procesando solicitud…</p>}
    </section>
  );
}
