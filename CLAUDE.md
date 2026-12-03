# Noreste Arq

Portfolio público de norestearq.com + panel privado del estudio en `/admin`.
Requisitos del panel: `docs/alcance-panel-estudio.pdf` y `docs/Noreste_Modificaciones_Web_v1.pdf`; manual para el estudio en `docs/Manual del panel - noreste arq.pdf`. Se entrega por etapas (0 base/seguridad, 1 obras, 2 documentos, 3 archivos y tablero, 4 presupuestador).

## Estructura

- `src/app/(site)/` — sitio público. Root layout propio con `globals.css` (estilos a medida, GSAP). **No usar shadcn acá.**
- `src/app/admin/` — panel del estudio. Root layout propio con `admin.css`. **UI con shadcn/ui** (`npx shadcn@latest add <componente>`; `components.json` apunta a `admin.css`). Componentes del panel en `src/components/admin/`, primitivas en `src/components/ui/`.
  - `admin/login` — login (server action en `admin/actions.ts`).
  - `admin/(panel)/` — secciones con menú lateral (`components/admin/app-sidebar.tsx`).
- Métricas del sitio público: script de Posidonia (`posidoniamedia.com/m.js`, `data-sitio="noreste"`) en `src/app/(site)/layout.tsx`. Mide visitas y clics en WhatsApp, correo e Instagram, sin cookies; el panel, el visor y el portal no lo cargan. «Cotizá tu proyecto» manda eventos propios: `data-metrica="cotizador"` (abrirlo) y `"cotizacion"` (enviarlo); los pasos llevan `data-metrica-no`. Si se agrega CSP, permitir `https://posidoniamedia.com` en `script-src` y `connect-src`.
- Los dos root layouts no comparten CSS: los estilos globales del sitio (tamaños en `p/span/button`, tokens `--color-*`) romperían shadcn.

## Auth y datos

- Supabase Auth, un usuario por persona. Acceso al panel = fila activa en `public.staff`.
- `src/proxy.ts` exige sesión en `/admin/*` y `/api/*`. Las API usan `authorizeApi()` (`src/lib/auth.ts`), que además verifica staff.
- En el panel y las API usar `createClient()` de `src/lib/supabase/server.ts` (sesión del usuario, pasa por RLS). El cliente anónimo `src/lib/supabase.ts` es solo para lecturas del sitio público.
- Toda tabla nueva: RLS activado con políticas `public.is_staff()`. Migraciones en `supabase/migrations/`.
- Usuarios de solo lectura (`staff.rol = 'lectura'`, para demostraciones; se crean con `crear-usuario.mjs … lectura`): la base les rechaza toda escritura (trigger `solo_lectura` + políticas restrictivas, `puede_editar()`). **Toda tabla nueva: terminar la migración con `select public.aplicar_solo_lectura();`**. En las API, `authorizeApi()` los rechaza salvo `{ lectura: true }` (solo en GET).
- No usar la service role salvo del lado del servidor y cuando RLS no alcance.
- No hay proyecto de desarrollo (se dio de baja `noreste-dev`): se prueba en producción, Supabase `aqfbxebcyifaerlripgj` (Vercel Production). Las migraciones nuevas las aplica Claude con `python3 scripts/aplicar-migraciones.py aqfbxebcyifaerlripgj` (API de administración con token en `~/.supabase/access-token` o `SUPABASE_ACCESS_TOKEN`; saltea lo ya aplicado). Tipos: `npx supabase gen types typescript --project-id aqfbxebcyifaerlripgj --schema public > src/lib/database.types.ts`. Usuarios con `scripts/crear-usuario.mjs`.

## Obras (etapa 1)

- Datos: `clientes`, `obras`, `obra_sectores`, `obra_colaboradores`, `obra_especialidades`. Las listas hijas se reemplazan con la función `reemplazar_listas_obra` (atómica).
- Lógica en `src/lib/obras/` (constantes, esquemas zod, consultas, superficies). Las listas de tipologías/servicios/especialidades están en `constants.ts`, no en la base.
- UI en `src/app/admin/(panel)/obras/`: listado, ficha (`[id]`) y asistente de carga (`[id]/editar?paso=N`, `nueva`). Una obra con `borrador = true` está a medio cargar; la misma pantalla del asistente sirve para editar un paso de una obra terminada.
- Server actions en `obras/actions.ts` (`guardarPaso`, `finalizarCarga`, `eliminarObra`).

## Cronogramas (parte de la etapa 2)

- `cronogramas` (uno de proyecto y uno de obra por obra) + `cronograma_etapas` (inicio/fin, `clave`). Se guardan con la función `guardar_cronograma` (atómica), que además crea/mueve/borra la tarea de cada fecha clave (`tareas.cronograma_etapa_id`).
- Modelo inicial en `src/lib/cronogramas/modelos.ts`: etapas y «qué incluye» del cronograma real de Casa Tots (anteproyecto, proyecto, obra húmeda, terminaciones, equipamiento fijo, semicubiertos), escaladas por m², tipología y plazos de la obra. Cada etapa tiene `detalle` (una línea por ítem).
- UI: pestaña «Cronogramas» de la ficha (`src/components/admin/cronogramas/`: Gantt por mes + editor en tabla).
- Avance: cada línea del `detalle` es un ítem que se tilda en la ficha (`cronograma_etapas.completados`, textos tildados; función `marcar_item_etapa`). % de etapa = tildados / ítems (todos valen igual); % del cronograma pesado por duración (`src/lib/cronogramas/avance.ts`). Editar el texto de una línea la destilda.
- Proyecto de terceros (`proyectoDeTerceros` en `obras/constants.ts`): servicios de obra sin Anteproyecto ni Proyecto ejecutivo → sin fechas ni cronograma de proyecto.

## Documentos (etapa 2)

- Tablas `plantillas` (solo si el estudio editó una; si no, se usa la base de `src/lib/documentos/plantillas-base.ts`), `documentos` (borrador TipTap + `datos`) y `documento_versiones` (congeladas: guardan los `bloques` ya resueltos; se crean con `crear_version_documento`).
- Tipos y campos propios en `src/lib/documentos/tipos.ts`; datos disponibles `{{obra.*}}`, `{{cliente.*}}`, `{{doc.*}}`, `{{bloque.*}}` en `datos.ts`. `resolver.ts` convierte plantilla + datos → `Bloque[]`, que leen la vista previa (`vista-documento.tsx`), el PDF (`pdf.tsx`, @react-pdf, Helvetica) y el Word (`docx.ts`). Todo se genera en el navegador.
- Identidad (material del estudio en `docs/1..8`, fuera de git): diseño de la plantilla NE26 (encabezado fecha/@instagram/correo + logo; pie con teléfonos), colores #181818/#555555/#c0c0c4/#f8f8f8, logo e isotipo en `public/images/marca/`. Tipografía Helvetica: las Neue Haas recibidas son trial (sin tildes ni ñ) y no tienen licencia.
- Datos del estudio (firmantes con DNI, teléfonos, correo, Instagram) en la tabla `estudio_config`, editables en Plantillas → Datos del estudio. **El repo es público: nada de DNI ni datos personales en el código.**
- Contrato para obras en Argentina (`contrato_cpau`): modelo CPAU que mandó el estudio; «el Arquitecto» es el estudio (`{{estudio.firmantes_matricula}}`, `{{estudio.domicilio}}`). Firma digital: link a Firmar.gob.ar en «Descargar» de los contratos; el PDF firmado se sube a Archivos → Contratos firmados.
- Honorarios: `src/lib/honorarios/calculo.ts` (planilla «NE - CAJA»: % del costo de obra por tipo y m², reparto proyecto/dirección, anteproyecto/municipal/ejecutivo, dirección ejecutiva ×2, IVA). Editable en Plantillas → Honorarios (`estudio_config.honorarios`, null = valores del código). Botón «Calcular» en los campos `honorarios*` de los documentos.
- Plantillas base: contrato de proyecto y dirección de obra = texto real NE26 bilingüe (bloque en columnas, `::: columnas` en `markdown.ts`; idioma «solo español» toma la primera columna); propuesta con `{{bloque.etapas}}` (detalle de cada etapa del cronograma) y forma de pago por hitos; nota de presentación de proyecto. Presupuesto y otros contratos siguen provisorios (no se redactan cláusulas).
- Carátula/contratapa negras opcionales (campo `caratula`): bloques `portada`/`contratapa`.
- Números: `parseNumero` (`formato.ts`) acepta formato argentino («3.500.000», «1.250,5»).

## Tablero, archivos y visor (etapa 3)

- Tareas: `tareas` + `tarea_eventos` (historial). Tipo `entrega` = entrega de documentación: se envía a revisión con comentario y revisor (los dos opcionales; sin revisor la aprueba cualquier otra persona) y se cierra con la aprobación de otra persona; la restricción `entrega_aprobada` lo garantiza en la base. El checklist del PDF está en pausa: `docs/checklist-entrega.md` (columnas `checklist`, `horas_reales`, `evidencia` sin uso). Acciones en `admin/(panel)/tareas/actions.ts`; UI en `src/components/admin/tareas/` (el detalle es un Sheet dentro de `TareasProvider`).
- El tablero (`/admin`) agrupa por semana (lunes a domingo, hora de Buenos Aires): `src/lib/tareas/semanas.ts`.
- Archivos: bucket privado `obra-archivos` + tabla `archivos`. Se suben desde el navegador (`src/lib/supabase/client.ts`) y se registran con `registrarArchivo`; se descargan con links firmados cortos.
- Visor IFC: That Open Engine, herramientas al estilo Autodesk Viewer. UI en `src/components/visor/visor-ifc.tsx` + `paneles.tsx` (navegador Categoría → Tipo → Elemento, niveles, vistas y planos, propiedades); todo lo de That Open en `motor.ts` (se carga con `import()`); ficha de propiedades en `propiedades.ts`; nombres de categorías en `categorias.ts`. Worker y WASM se copian a `public/visor/` en `postinstall`. **web-ifc fijado en 0.0.77**: el paquete 0.0.78 trae el JS y el WASM desincronizados. **@thatopen/components, -front y fragments fijados en ~3.4** (probado con esa línea; components-front 3.4.5 exige fragments ~3.4). Notas del motor:
  - El IFC no trae las vistas ni láminas de Revit: las plantas (corte a 1,20 m por nivel), alzados y cortes se generan con `OBC.Views`; el relleno de lo cortado lo hace `OBF.ClipStyler` sobre el grupo «visor/visibles» del Classifier (solo lo visible). En el panel se suman los PDF/imágenes de «Planos» de la obra.
  - Transparencia de la selección: en fragments 3.4 un resaltado transparente no deja ver a través (el tramo se dibuja también con el material original), así que lo no seleccionado se muestra con una **copia fantasma** del modelo con material propio. «Descomponer» también usa copias (una por nivel, desplazadas en altura). `load()` transfiere el buffer al worker: cada copia lleva el suyo (`slice(0)`).
  - El árbol espacial alterna nodos de categoría (sin `localId`) y de elemento (sin `category`). Las partes de un elemento compuesto heredan su categoría (losas de una cubierta → Cubiertas). La cota de los niveles ya viene en metros; los valores de psets vienen en la unidad del archivo (mm en Revit) y se rotulan con `IfcSIUnit`.
  - `scripts/copiar-visor.mjs` (postinstall) parchea `three/examples/jsm/loaders/TTFLoader.js`: three r185+ importa opentype.js de un CDN y components-front lo arrastra. **No usar `turbopack.resolveAlias`** para esto: rompe `next/font/google` en el build de Vercel.
  Links para clientes: `visor_links` (`expires_at` null = sin vencimiento); la página pública `src/app/visor/[token]` (root layout propio) busca el link y genera un acceso de 1 hora al archivo en cada visita con la service role (`src/lib/supabase/admin.ts`, env `SUPABASE_SERVICE_ROLE_KEY`, solo servidor). Revocar = borrar la fila, corta el acceso en el acto.
- El correo diario y el reporte semanal a clientes quedan para después de terminar el sistema.
- Portal del cliente: `obra_links` (un link por obra, `expires_at` null = sin vencimiento), botón «Compartir con el cliente» en la ficha. Página pública `src/app/cliente/[token]` (root layout propio); los datos los arma `src/lib/portal/datos.ts` con la service role y eligen qué ve el cliente: resumen, cronogramas con avance, gastos previstos (`pagado = false`) de las próximas 8 semanas, IFC de «Modelos 3D» y PDF/imágenes de «Planos» (panel lateral del visor). Todo de solo lectura.

## Google Calendar y Google Tasks

- Cuenta de Google del estudio conectada por OAuth (`/api/google/conectar` → `/api/google/callback`, env `GOOGLE_CLIENT_ID`/`GOOGLE_CLIENT_SECRET`, permisos `calendar.readonly` + `tasks`). Refresh token en `google_cuenta` (una fila, sin políticas: solo service role); el panel ve el estado con `google_estado()`.
- Página `/admin/calendario`: grilla mensual con los eventos de los calendarios visibles de la cuenta (`src/lib/google/calendario.ts`) + las tareas del panel con fecha (se abren en el Sheet de tareas).
- Tareas → Google Tasks (lista «noreste arq»), un solo sentido: `src/lib/google/tareas.ts`. Triggers marcan `tareas.google_pendiente_desde` y encolan borrados en `google_tareas_borradas`; `programarSincronizacionGoogle()` (con `after()`) manda los cambios tras cada acción que toque tareas. **Toda acción nueva que cree/edite/borre tareas (o renombre obras) debe llamarla.** Repaso diario: cron `/api/cron/google`. Las completadas que nunca se mandaron no se crean.

## Gastos de obra

- `obra_gastos` (fecha, rubro, detalle, monto en ARS o USD, `cotizacion` = pesos por dólar del día, `pagado` false = previsto, `sin_recibo`) y `obra_gremios` (monto acordado → saldo). Pestaña «Gastos» de la obra (`src/components/admin/gastos/`), acciones en `obras/gastos-actions.ts`.
- Cotización: dólar blue compra (`src/lib/gastos/cotizacion.ts`; ArgentinaDatos para fechas pasadas, DolarAPI para hoy). Se completa sola y se puede editar.
- Importar planilla (como «Casa Tots.xlsx»): mapeo de columnas, saltea subtotales; exportar a CSV para Excel.

## Presupuestador (etapa 4)

- Datos: `materiales` (catálogo propio, incluye mano de obra; `codigo` = parámetro compartido de Revit), `proveedores` (con lat/lng), `listas_precios`, `precios` (historial con fuente y fecha; vista `precios_vigentes` = último por material y proveedor), `material_equivalencias` (cómo nombra cada proveedor a un material: las listas siguientes se asocian solas), `presupuestos` + `presupuesto_items` (guardan copia de descripción, proveedor y precio).
- Ubicación con Nominatim/OpenStreetMap (`src/lib/presupuestador/geocodificar.ts`, de lo más preciso a la localidad). Radio por presupuesto (25 km por defecto, pregunta 14); proveedores sin ubicar cuentan como dentro.
- Importación en el navegador (`leer-tabla.ts`): .xlsx con read-excel-file, .csv/.txt con papaparse (detecta UTF-16 de Revit y saltea filas de título). Mapeo de columnas en `mapeo-columnas.tsx`. Cantidades de Revit por código (T7, opción A).
- UI: `/admin/presupuestador` (presupuestos, materiales, proveedores, listas) y la pestaña «Presupuestos» de la obra; editor en `obras/[id]/presupuestos/[presId]`. Export PDF/Word con el motor de documentos.
- Revit: `filasComputo` saltea filas de grupo y subtotales («C100: 14», «Total general») del CSV real del estudio.
- Listas en PDF: `leerPdf` (pdf.js, worker copiado a `public/vendor/` en postinstall) arma filas por posición del texto; opción de sumar IVA al importar.
- Precios web: proveedores con `web_dominio` (tiendas VTEX: Easy, Prestigio). En cada material «Buscar en la web» → vincular producto (`material_productos_web`); cron semanal `/api/cron/precios` actualiza. Solo se consultan dominios cargados en un proveedor (`src/lib/presupuestador/vtex.ts`).
- Índice CAC: tabla `indices_cac` (carga mensual a mano en Presupuestador → Índice CAC); el presupuesto se actualiza desde su mes base (`cac_base`).
- Recordatorio mensual a proveedores: cron `/api/cron/recordatorios` (correo + tarea con botones de WhatsApp `wa.me`).
- Lectura con IA (`src/lib/presupuestador/ia.ts`, Claude Opus 5.5 con salida estructurada, env `ANTHROPIC_API_KEY`): separa productos y presentaciones de listas desprolijas y propone el material del catálogo (referencias M1…Mn, nunca ids). Las equivalencias ya guardadas mandan sobre la sugerencia. Los materiales nuevos usan `nombre_catalogo`, unidad y rubro propuestos.
- En el diálogo de precios de un material, «Usar precio» de un resultado web completa el formulario; con «actualizar cada semana» se vincula (`vincularProductoWeb`, el precio se relee en el servidor).

## Sitio público: «Cotizá tu proyecto»

- Botón fijo en la home (`src/components/CotizaProyecto.tsx`): preguntas en `src/lib/consultas/preguntas.ts`, termina en WhatsApp con Josefina (teléfono de Datos del estudio, `src/lib/consultas/telefono.ts`). La consulta se guarda en `consultas_web` (server action `src/app/(site)/actions.ts`, service role) y se ve en el panel → Consultas.

## Correos y tareas programadas

- `src/lib/correo.ts` (Resend). Variables: `RESEND_API_KEY`, `CORREO_DE`, `CORREO_SOLO_A` (modo prueba: solo esas direcciones), `NEXT_PUBLIC_SITE_URL`. Sin clave no se envía nada (solo log).
- Avisos de entregas (correo + push): al revisor al enviar a revisión, y al responsable al aprobar o devolver. El link `/admin?tarea=<id>` abre la tarea.
- Avisos push: el panel es una web app instalable (`public/panel.webmanifest`, scope `/admin`; `public/sw.js` solo muestra avisos, sin caché). Cada persona los activa por dispositivo (menú de usuario → «Avisos en este dispositivo», o la sugerencia del tablero); en iPhone solo con el panel agregado a la pantalla de inicio (iOS 16.4+). Suscripciones en `push_suscripciones` (cada uno las suyas); envío con `enviarPush()` de `src/lib/push.ts` (service role, borra las vencidas). Variables: `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` (opcional). Sin claves no se envía nada (solo log).
- Crons en `vercel.json`, autenticados con `CRON_SECRET` (el proxy deja pasar `/api/cron/*`); usan la service role (`src/lib/supabase/admin.ts`).

## Notas

- `reactCompiler` está activo: en handlers no usar `x!.prop` sobre estado que puede ser null; el compilador puede leer esa propiedad al renderizar. Usar una guardia (`if (!x) return`).

## Comandos

`npm run dev` · `npm run build` · `npm run lint` · `npx tsc --noEmit`
