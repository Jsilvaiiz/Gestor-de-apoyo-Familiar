# Tauri + React + Typescript

This template should help get you started developing with Tauri, React and Typescript in Vite.

## Recommended IDE Setup

- [VS Code](https://code.visualstudio.com/) + [Tauri](https://marketplace.visualstudio.com/items?itemName=tauri-apps.tauri-vscode) + [rust-analyzer](https://marketplace.visualstudio.com/items?itemName=rust-lang.rust-analyzer)


correr
npm run tauri dev

## Sesión y bloqueo

Después de iniciar sesión, la cortina de inactividad bloquea la pantalla sin
cerrar la sesión. Al deslizarla se vuelve a la app sin pedir la contraseña. La
sesión se conserva al recargar la página con F5. La contraseña se solicita otra
vez al cerrar sesión o cerrar y volver a abrir la aplicación.

## Sincronización local con Excel

En la ruedita de configuración, abre **Planilla local** y selecciona el archivo
`.xlsx`. La app combina las familias por **Id Familia**, importa las filas que
faltan y actualiza la hoja `En Acompañamiento <año actual>` y `EJES`.

La columna `N°` se conserva como correlativo propio de cada hoja; no se usa
como identificador. Se conservan las fechas de sesiones en la ficha familiar.
Las pestañas de otros años y las demás columnas del libro no se sincronizan.
Al marcar una sesión APS o ASL como realizada, se anota la fecha de ese día en
la columna de sesión correspondiente; al desmarcarla, se quita esa fecha. La
sesión APS del Mes 1 se marca en la app, pero no se exporta porque el piloto no
tiene una columna para ella.

Los cambios hechos desde la app se guardan en el archivo local. Los cambios
hechos directamente en Excel se detectan mientras la app está abierta. Si hay
cambios simultáneos, la app permite elegir qué versión conservar. Esta
integración es local y no conecta con Google Drive.

Cuando hay una planilla piloto conectada, la app genera `familias.xlsx` como una
copia en `Escritorio/informaciónFamilias`, conservando sus hojas y formato.
Si Excel u otro programa lo tiene abierto y bloquea la escritura, cierra ese
archivo y pulsa **Reintentar** en el aviso de la app; los datos principales ya
están guardados localmente.

