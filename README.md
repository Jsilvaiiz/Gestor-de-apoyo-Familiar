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

En **Configuración de usuario > Fondo de pantalla** puedes elegir una imagen
JPG, PNG o WebP para la pantalla inicial y la cortina de bloqueo. Se comprime y
se guarda únicamente en el dispositivo; puedes quitarla para restaurar el fondo
predeterminado.

## Mapa de reuniones

En **Mapa de reuniones**, cada ubicación se marca manualmente desde la ficha de
la familia. Las coordenadas se guardan en los datos locales cifrados. El mapa
usa teselas de OpenStreetMap y su atribución; no envía el texto de la dirección
a un geocodificador. El proveedor de mapas sí recibe solicitudes de las teselas
del área que se visualiza. Los grupos sugeridos reúnen familias ubicadas a un
máximo de 3 km entre sí, en línea recta, y no modifican el calendario.
El mapa permite acercar o alejar con la rueda del mouse. Desde la ficha se puede
elegir entre colores recomendados o seleccionar otro color para cada marcador.
Al seleccionar un marcador se muestra la próxima sesión programada; desde el
detalle de una sesión del calendario, el icono de ubicación abre y centra el mapa
en esa familia. Al bloquearse la app mientras se muestra el mapa, vuelve al
calendario para no dejar esa vista abierta detrás de la cortina.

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

## Sincronización con Google Sheets

La app también puede actualizar una hoja de cálculo existente en Google Sheets.
La sincronización es unidireccional (app → Google) y se ejecuta al iniciar la
app, al guardar cambios familiares y al volver a conectarse a Internet. La app
debe estar abierta para sincronizar.

Para configurarla:

1. En Google Cloud crea un proyecto, habilita **Google Sheets API** y configura
   la pantalla de consentimiento OAuth. Si la aplicación está en modo de prueba,
   agrega tu cuenta como usuario de prueba.
2. Crea un cliente OAuth de tipo **Aplicación de escritorio** y copia el Client
   ID. Si Google exige el client secret durante el intercambio OAuth, ingrésalo
   en la configuración de la app; no lo agregues al código fuente.
3. Convierte la planilla Excel a formato Google Sheets si todavía es `.xlsx`.
   La hoja debe incluir `EJES` (encabezados en fila 1) y
   `En Acompañamiento <año actual>` (encabezados en fila 3). Ambas pestañas
   deben tener `Id Familia`, `Nombre Familia` y `Representante de Familia`;
   `EJES` también usa `Teléfono`, `Dirección` y `Fecha eje`, y la pestaña anual
   puede tener `N° Cohorte` y las columnas de sesiones `S…`.
4. En **Configuración > Google Sheets**, pega el Client ID y el enlace o ID de
   la hoja; pulsa **Autorizar y conectar** e inicia sesión en el navegador.

La app actualiza filas por `Id Familia`. Los registros sin ID externo se omiten.
El token de renovación OAuth y, si se ingresó, el client secret se guardan
cifrados con DPAPI de Windows. La conexión puede revocarse desde la configuración
de la app. Google solicitará permiso
para acceder a las hojas de cálculo de esa cuenta; la app solo escribirá en el
ID de hoja configurado. Si el consentimiento está en modo de prueba, Google
puede hacer expirar el token de renovación después de siete días.

