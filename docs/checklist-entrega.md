# Checklist de entrega (en pausa)

Este checklist lo mandó el estudio (Noreste_Modificaciones_Web_v1.pdf, anexo de la pregunta 18). Hasta diciembre de 2026 era obligatorio para enviar una entrega a revisión; por ahora se sacó del panel. Lo dejamos acá por si se vuelve a usar.

> **Regla de oro:** Una tarea no está terminada cuando yo dejé de trabajar en ella, sino cuando otra persona puede usarla sin tener que preguntarme nada.

## 1. Alcance y consigna

- [ ] **1.1** Releí la consigna original de la tarea (no mi recuerdo de ella) y lo entregado cubre todo lo pedido.
- [ ] **1.2** Incorporé todos los comentarios, mails y WhatsApps posteriores que modificaron el pedido original.
- [ ] **1.3** No quedan ítems «para después» sin registrar: si algo quedó afuera, está creado como tarea nueva o consultado con el responsable.

## 2. Modelo / archivo de trabajo

- [ ] **2.1** El archivo está en la carpeta correcta del proyecto, con la nomenclatura del estudio y la versión/revisión actualizada.
- [ ] **2.2** Purgué elementos no usados, capas/familias/vínculos huérfanos y warnings críticos (Revit: revisé el panel de advertencias; CAD: purge y audit).
- [ ] **2.3** Los vínculos (xrefs, modelos vinculados, topografía, estructura, instalaciones) están cargados desde la ruta del servidor, no desde la máquina local.
- [ ] **2.4** Hice sincronización con el central / guardé copia de seguridad.

## 3. Coherencia técnica

- [ ] **3.1** Cotas, niveles y escalas verificados contra el relevamiento y el último plano aprobado.
- [ ] **3.2** Superficies y cómputos de locales coinciden con el cuadro de áreas y con lo que exige el código de edificación (FOT, FOS, retiros, alturas).
- [ ] **3.3** Cortes, vistas y plantas son coherentes entre sí: lo que se ve en planta se ve igual en corte y fachada.
- [ ] **3.4** Aberturas, carpinterías y locales están numerados y coinciden con las planillas.
- [ ] **3.5** Revisé interferencias con estructura e instalaciones y no hay conflictos pendientes con los especialistas.

## 4. Documentación gráfica

- [ ] **4.1** Rótulo completo: proyecto, comitente, fecha, escala, número de plano, revisión, profesional y firmas donde corresponda.
- [ ] **4.2** Cuadros de referencia, símbolos, norte y escala gráfica presentes y correctos.
- [ ] **4.3** Estilos de línea, espesores, textos y cotas respetan el estándar gráfico del estudio.
- [ ] **4.4** Planillas (locales, aberturas, terminaciones) actualizadas, sin campos vacíos.
- [ ] **4.5** Textos revisados: ortografía, unidades y consistencia de nomenclatura entre planos.

## 5. Control cruzado

- [ ] **5.1** Verifiqué que lo entregado responde a la última decisión del cliente y del director de proyecto, no a una versión anterior.
- [ ] **5.2** Comparé contra la revisión previa y listé qué cambió; ese listado acompaña la entrega.
- [ ] **5.3** Si la tarea tiene destino municipal, comprobé requisitos de presentación vigentes (formatos, carátulas, planillas obligatorias, firmas de profesionales).

## 6. Salida y entrega

- [ ] **6.1** Exporté PDF/DWG/IFC según corresponda, con la configuración de plotteo correcta, y abrí el archivo exportado para verificar que sale bien (no solo el original).
- [ ] **6.2** Los archivos exportados están en la carpeta de entregas con nombre y revisión correctos.
- [ ] **6.3** Los archivos obsoletos fueron movidos a «históricos»/«superados» para que nadie trabaje sobre una versión vieja.

## 7. Autoverificación final

- [ ] **7.1** Imprimí o revisé el plano en pantalla completa como lo vería quien lo recibe, no como lo veo mientras dibujo.
- [ ] **7.2** Me pregunté: si mañana alguien construye o presenta esto sin consultarme, ¿hay algo que lo haga fallar?
- [ ] **7.3** Tengo evidencia de la finalización (archivo, captura o link) para adjuntar en la tarea.

## 8. Registro en el planificador

- [ ] **8.1** Adjunté el link/archivo final y un comentario breve con lo hecho, lo que quedó pendiente y las dudas abiertas.
- [ ] **8.2** Registré las horas reales dedicadas.

## Cómo estaba armado (para volver a activarlo)

- Los ítems estaban en `src/lib/tareas/checklist.ts` (sacado del código: se puede recuperar del historial de git). Los ids de arriba (1.1, 1.2…) se guardaban en `tareas.checklist` como `{ "1.1": true, … }`: si se vuelve a activar, conviene usar los mismos ids.
- La columna `tareas.checklist` y las de `horas_reales` y `evidencia` (link o archivo final) siguen en la base, sin uso; las entregas viejas conservan lo que tenían cargado.
- Los dos últimos ítems de la sección 8 del PDF (avisar al revisor y pasar a «En revisión»; tildar «Completado» solo después de la aprobación) los resuelve el flujo del panel.
