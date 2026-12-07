# Cómo empezar y usar Trove

Trove es una biblioteca y bitácora multimedia local para Windows x64. La interfaz arranca en inglés si todavía no elegiste un idioma. Para seguir esta guía, abrí **Settings → Language**, elegí **Español** y seguí usando Trove sin reiniciarlo. La preferencia se guarda por perfil. La [documentación pública principal](../../README.md) se mantiene en inglés.

Guía revisada para la publicación de correcciones de Novelas ligeras. El número de versión lo asigna Actions; las novedades están en el [historial de releases](../releases/README.md).

## 1. Descargar, ejecutar o desarrollar

### Descargar y ejecutar

1. Abrí [GitHub Releases](https://github.com/Santiparra/Trove/releases) y descargá el ZIP **Windows x64**.
2. Extraelo completo en una carpeta donde tengas permiso de escritura.
3. Abrí `Trove.exe`.

Necesitás [Microsoft WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/), normalmente disponible en Windows moderno. Para usar el portable no necesitás instalar Go, Node ni un servidor SQLite. No hay cuenta de Trove.

La biblioteca habitual se guarda en `data/habitual/`, junto al ejecutable. Para actualizar, cerrá Trove, conservá esa carpeta y reemplazá los archivos de la aplicación. Copiar solo el EXE no transfiere una biblioteca; también podés empezar en otra carpeta y restaurar un respaldo.

### Desarrollo y contribuciones

Instalá Go, Node.js, Git, Wails CLI y WebView2 siguiendo las versiones y pasos de la [guía de desarrollo](../development.md). Después:

```powershell
git clone https://github.com/Santiparra/Trove.git
cd Trove
go mod download
npm --prefix frontend ci
wails3 task dev
```

El frontend se actualiza al editarlo y los cambios de Go reinician el backend. Detené el entorno con Ctrl+C. Desarrollo usa datos separados de los perfiles de prueba y uso habitual.

El trabajo cotidiano se integra en `dev`. Los PR a `main` ejecutan verificaciones Windows; integrar en `main` publica automáticamente si pasan. La documentación técnica publicada está en inglés. Conversaciones, planificación y notas internas siguen en español. Al preparar cada PR se consolida la documentación y se revisa esta guía breve.

## 2. Uso cotidiano

### Libros

- Podés agregar manualmente o buscar por título, autor, serie o ISBN. La búsqueda reúne coincidencias locales y de Hardcover en el mismo flotante; **Ver todos los resultados** abre el listado.
- En **Claves**, **Obtener clave en Hardcover** abre la página oficial para conseguirla. El indicador amarillo avisa cuando falta configurar el acceso.
- La ficha reúne portada, descripción, edición y gestión. Autor y serie son clicables. **Agregar · Por leer** agrega con un clic; elegir otro estado ejecuta el alta directamente.
- La vinculación y el refresco conservan tus datos personales. Hardcover es el principal; Open Library complementa la edición por ISBN seguro.

### Novelas ligeras

- **Añadir novela** crea la entrada principal; cada volumen queda dentro de su ficha. Libros y Novelas mantienen datos y operaciones separados.
- La búsqueda local y de **RanobeDB** está unificada. No hace falta escribir `(Light Novel)`: la desambiguación se realiza detrás. **Hardcover** solo complementa publicaciones verificadas por ISBN; Open Library no interviene en Novelas.
- **Elegir volumen o publicación** permite revisar idioma y formato. Los registros ya vinculados abren su copia local; las coincidencias ambiguas se revisan antes de vincular.
- La galería muestra portadas de volúmenes registrados y futuros disponibles. El círculo indica el estado y se resalta el siguiente pendiente. Navegar no registra ni empieza una lectura.
- Si seleccionás en el catálogo un volumen ya registrado, Trove vuelve a su ficha local con la gestión rápida. Si una importación de StoryGraph dejó el contador desconocido, podés recuperar el progreso consecutivo de los volúmenes guardados sin volver a importar.
- Al empezar o terminar un volumen avanzado, podés marcar los anteriores que faltan como leídos sin agregar fechas, conservar el hueco o cancelar. Si empezás el volumen 15 y completás los anteriores, el 15 queda en curso.
- El portal reúne **Tu biblioteca**, **Leyendo ahora**, **A continuación** y **Últimos volúmenes leídos**. Estos últimos requieren fecha conocida. Los listados muestran miniaturas y **Todas** incluye todos los estados.

### Ajustes y refresco de metadatos

Entrá a **Ajustes** desde la barra lateral para abrir **Respaldos**, **Claves**, **Salud de proveedores** o **Importadores**. Los indicadores del encabezado abren su sección directamente.

En **Metadatos**, marcá **Libros**, **Novelas ligeras**, **Anime**, **Manga** o **Manhwa** y elegí **Refrescar todo**. El lote actualiza las obras vinculadas en segundo plano; en Novelas ligeras incluye cada serie y sus volúmenes ya vinculados. Podés volver a ver el avance o cancelar lo pendiente cuando termine la obra en curso. Los fallos conservan los metadatos guardados y el modo solo local impide iniciar el lote.

### Anime

Buscá en tu biblioteca y en los catálogos de Kitsu y Shikimori. Podés abrir una ficha antes de agregarla. El panel de seguimiento guarda episodios vistos, estado y puntaje personal; la ficha muestra por separado los datos del catálogo.

Para importar, entrá a **Ajustes → Importadores → MyAnimeList · Anime** y abrí tu lista de Anime en `.xml` o `.xml.gz`. Revisá el impacto y elegí si querés conservar, actualizar coincidencias o reconstruir la biblioteca de Anime. La búsqueda por ID se hace por tandas. Las entradas sin coincidencia pueden guardarse con su progreso y su ID de MyAnimeList. Si reconstruís la biblioteca, Trove pide confirmación y crea una copia SQLite previa.

### Importar desde MyAnimeList: Manga y Novelas ligeras

1. En **Ajustes → Importadores → MyAnimeList · Manga y Novelas ligeras**, elegí **Abrir exportación XML** y seleccioná tu archivo `.xml` o `.xml.gz`. Esta opción no importa listas de Anime.
2. Asigná las filas a **Manga**, **Novelas ligeras**, **Ambos** o **Desestimar**. Elegí la política para cada biblioteca.
3. En **Conciliación**, buscá coincidencias y revisá las dudosas. Podés pausar y retomar la cola. Revisá el impacto antes de aplicar; las políticas de conservación permiten dejar filas pendientes y reconstruir crea una copia de seguridad.

En Manga se importan por separado los capítulos y volúmenes leídos. En Novelas ligeras, Trove marca como leídas las primeras posiciones según el contador del archivo, sin inventar fechas ni ediciones.

### Importar desde StoryGraph

1. Exportá tu biblioteca como CSV desde StoryGraph. En Trove, entrá a **Ajustes → Importadores** y elegí **Abrir CSV**. Asigná cada fila a **Libros**, **Novelas ligeras**, **Ambos** o **Desestimar**.
2. Elegí una política por biblioteca y pulsá **Buscar coincidencias**. Podés pausar la cola y volver más tarde. En **Modo solo local**, las consultas remotas quedan en espera.
3. En **Revisar destino**, elegí una coincidencia, añadí sin catálogo o descartá ese destino. Para Novelas ligeras, confirmá el volumen correspondiente.
4. Revisá el impacto antes de aplicar. Las políticas de conservación permiten aplicar las filas resueltas y dejar las demás pendientes. **Reconstruir** exige resolver o descartar todas las filas de ese destino, confirmar el reemplazo y guardar una copia previa.

Reimportar las mismas entradas no debería duplicar obras ni lecturas. Si una fecha del CSV podría corresponder a una lectura local sin fecha de finalización, revisá el historial local o descartá ese destino. Marcar un volumen como leído no completa toda la novela.

### Manga

- Usá la misma búsqueda para fichas locales y de catálogo. Trove consulta primero MangaDex y recurre a MangaUpdates cuando hace falta. Podés revisar la ficha antes de añadirla o vincularla.
- En **Seguimiento**, registrá capítulos enteros y, si querés, volúmenes leídos. Los contadores son independientes y se guardan al salir de los campos. Dejar volúmenes en blanco es distinto de registrar `0`.
- Manga se incluye en los respaldos SQLite y JSON. Podés refrescar su catálogo desde la ficha o desde **Ajustes → Metadatos**.

### Manhwa

- Agregá una obra manualmente o abrí su ficha de catálogo y confirmá el alta o el vínculo. Podés guardar tu puntaje, notas, favoritos, propiedad y **Dónde lo leo**.
- Editá el último capítulo directamente o usá `−1` y `+1`. **Al día** es un estado personal. Al entrar a Manhwa, Trove revisa las obras elegibles si pasaron seis horas desde el último chequeo exitoso. El `!` señala un capítulo nuevo del grupo en inglés que seguís; no cambia tu estado ni tu progreso.
- **¿Qué leo ahora?** compara las obras de **Por leer** y permite filtrar por género, etiqueta, publicación, longitud y propiedad. El original y la traducción se muestran por separado.
- MangaUpdates es la fuente principal. MangaDex puede respaldar la búsqueda, complementar fichas verificadas o mostrar disponibilidad por idioma. Las portadas agregadas a mano se incluyen en el respaldo.

### Progreso y gestión

- En **Historial de lecturas**, agregá o corregí lecturas pasadas. **Releer** empieza un ciclo nuevo. En Novelas, **Recorridos** permite releer varios volúmenes y **Lecturas del volumen** permite releer uno solo.
- Calificá de 1 a 10 en pasos de 0,25. La nota de novela puede ser manual, quedar vacía o usar **Auto** para promediar los volúmenes puntuados. Las notas externas se muestran aparte.
- Agregá géneros y etiquetas con **+**. Pulsá un término de la obra o usá **Filtro** en el listado para combinar categorías dentro de tu biblioteca local. Abrir una ficha y volver conserva los filtros y el orden.
- Los portales muestran actividad por año y favoritos de todos los tiempos. El gráfico usa las fechas de finalización y estima 300 páginas por libro o 250 por volumen cuando falta el dato.

- El progreso cuenta volúmenes terminados, no la numeración impresa. Si leíste 1–6 y 6.5, son **7 completados** y el siguiente puede llamarse **7**. Las partes y etiquetas se muestran por separado.
- En **Editar novela y progreso**, **Voy por el volumen** identifica un libro del catálogo; no calcula X−1 desde una etiqueta decimal. Podés informar un total o dejarlo desconocido.
- **Empezar volumen** pasa a Leyendo y completa el inicio si falta. **Volumen terminado** avanza a A continuación sin iniciar el siguiente. Al llegar a un total conocido se ofrece completar la novela sin crear N+1.
- Las flechas del contador ajustan progreso sin inventar ni cambiar fechas de lectura. Se admiten cantidades desconocidas y novelas Leídas como `?/?` o `n/?`.
- Cada volumen conserva título opcional, datos de edición, sinopsis, notas, propiedad, favorito y fechas. Las notas de novela y volumen son independientes.
- **Identificadores y fuentes**, antes de la galería, contiene origen de los datos y acciones de catálogo. **Refrescar catálogo** conserva el último snapshot válido si falla. Las URLs de las descripciones se pueden abrir o copiar.
- Una advertencia de publicación preferida indica que falta una coincidencia verificable de idioma/formato. No equivale a falta de ISBN: sin ISBN puede funcionar RanobeDB, pero no el complemento Hardcover.
- Los perfiles cargan por etapas con skeletons y consultas espaciadas; no se descargan los detalles de todos los volúmenes al abrir una novela.

En Novelas ligeras, el portal y los listados muestran por defecto **Leyendo → Al día → A continuación → Leído → Pausado → Sin terminar → Por leer**. Usá **Al día** para una serie de la que ya leíste todos los volúmenes publicados; cambiar a ese estado no modifica el progreso ni fija un total. Las fechas desconocidas pueden quedar vacías. Eliminar requiere confirmación; borrar una novela incluye sus volúmenes, sin afectar otros registros.

### Proveedores y modo solo local

**Proveedores** muestra salud, tiempos y pausas de las APIs y permite **Comprobar ahora**. Las claves ausentes o rechazadas se distinguen de una caída. No hay sondeos remotos continuos.

**Modo solo local** bloquea consultas y descargas remotas, cancela las que estén en curso y se conserva al reiniciar el perfil. Siguen disponibles la biblioteca, los snapshots y las portadas ya cacheadas. Es útil para comprobar respaldos sin desconectar Internet.

### Respaldar y restaurar

1. Abrí **Respaldo y restauración** y elegí una carpeta distinta de los datos activos.
2. Trove respalda automáticamente y conserva dos generaciones de SQLite y JSON. **Al día** confirma archivos locales, no su subida a Drive/Dropbox.
3. Elegí **Actual** o **Anterior** por fecha y hora y pulsá **Revisar respaldo seleccionado**. También podés elegir un archivo manualmente.
4. Revisá contenido y perfil, confirmá y pulsá **Restaurar y reemplazar biblioteca**.

Restaurar reemplaza toda la biblioteca del perfil y conserva una copia previa; no mezcla registros ni importa otros servicios. Cerrá otras instancias antes. Los respaldos no incluyen claves, portadas cacheadas ni preferencias. El modo solo local no cambia al restaurar.

**Datos del modelo anterior:** los volúmenes independientes de v0.1.7 no se convierten ni borran; permanecen almacenados y respaldados, pero no aparecen como novelas agrupadas en la nueva vista. Libros se conserva. Las versiones anteriores pueden no entender los nuevos datos o respaldos.

Los éxitos aparecen como avisos flotantes; los errores quedan junto a la operación. Para detalles, consultá la [guía completa](../usage.md), el [formato de respaldo](../backup-format.md) y las [novedades](../releases/README.md).

### Alcance actual

Se admiten CSV de StoryGraph para Libros y Novelas ligeras, y exportaciones de MyAnimeList para Anime, Manga y Novelas ligeras. La gestión avanzada de ejemplares aún no está disponible. La documentación de [metadata de catálogo](../metadata.md) explica las fuentes y cómo se guardan sus datos.
