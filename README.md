# Editor de flujos para bots

Editor visual para armar la conversación de un bot de atención, probarla en un simulador y exportarla como JSON que ejecuta un motor propio.

Demo: https://luisv15-jpg.github.io/demos/editor-flujos-bot/

## Por qué existe

Hago bots de atención para negocios chicos: pollerías, ferreterías, consultorios. Hasta ahora cada flujo era un JSON escrito a mano, y cada pedido del cliente ("agrega recojo en tienda", "pide el RUC si es factura") significaba editar objetos anidados y enterarme de los errores recién al probar desde el celular: una salida que no llevaba a ningún lado, una variable mal escrita en un mensaje, un bucle que dejaba al bot respondiéndose solo.

Este editor resuelve eso: el flujo se ve como un diagrama, se prueba ahí mismo y el validador marca los problemas antes de exportar. Abre con un ejemplo real: los pedidos de una pollería con delivery (menú, carta, producto, cantidad, total con delivery gratis desde S/ 60, celular, dirección y resumen).

## Qué hace

- **Lienzo** hecho a mano, sin React Flow ni similares: desplazar arrastrando el fondo o con la rueda, zoom con Ctrl + rueda (o pellizco) y con botones, cuadrícula de 16 px, nodos arrastrables y conexiones Bézier en SVG que se crean arrastrando desde una salida.
- **Ocho tipos de nodo**: Inicio, Mensaje, Pregunta con botones (hasta 3), Capturar dato (texto, número, DNI, RUC con dígito verificador, correo, celular peruano), Condición, Asignar variable, Derivar a asesor y Fin.
- **Lenguaje de expresiones** propio para condiciones y asignaciones: `total >= 60 y contiene(minusculas(distrito), 'surquillo')`.
- **Inspector** con validación en línea; los errores de una expresión muestran la columna y subrayan el tramo.
- **Simulador**: chat con botones, modo paso a paso, pasos internos del motor (qué dio cada condición, qué se asignó), variables en vivo y el nodo actual marcado en el lienzo.
- **Validador**: nodos inalcanzables, salidas sin conectar, variables que nadie define (con sugerencia si se parece a una que sí existe), expresiones inválidas y bucles sin pausa. Cada problema lleva al nodo y al campo.
- **Deshacer y rehacer** (Ctrl+Z, Ctrl+Shift+Z o Ctrl+Y), autoguardado en el navegador, exportar e importar JSON validado.
- **Teclado**: los nodos se recorren con Tab, las flechas los mueven, Supr los elimina y cada salida se puede conectar desde una lista en el inspector, sin arrastrar.

## Cómo funciona

El código está en tres capas que no se mezclan:

```
src/engine   motor: expresiones, ejecución, validador y esquema del JSON. TypeScript puro.
src/core     lógica del editor: historial, operaciones sobre el flujo, geometría, guardado.
src/store    estado de la app (Zustand) y acciones.
src/ui       componentes React. Solo consumen lo anterior.
```

### El motor corre fuera del navegador

`src/engine` no usa `window`, `document` ni `localStorage`; su única dependencia es Zod para validar el JSON. Las pruebas del motor corren en Node (`environment: 'node'` en Vitest), así que es el mismo código que pondría detrás del webhook de un canal de mensajería:

```ts
const parsed = parseFlowJson(json);                     // valida antes de ejecutar
if (!parsed.ok) throw new Error(parsed.error.join('\n'));
const flow = parsed.value;
let session = startSession(flow);                       // corre hasta la primera pregunta
session = advance(flow, submitText(flow, session, mensajeDelCliente));
```

La sesión es un objeto plano e inmutable (`status`, `currentNodeId`, `variables`, `transcript`, `retriesUsed`...), así que entre mensaje y mensaje se puede guardar en Redis o en una fila de Postgres sin nada especial. `step` ejecuta un solo nodo y `advance` repite hasta que el bot espera al cliente o termina; el simulador usa `step` para el modo paso a paso. Hay un freno de 1000 pasos automáticos seguidos (más que el tope de 300 nodos) por si un bucle se escapa del validador.

Los botones aceptan el toque, el texto escrito sin importar tildes ni mayúsculas ("ver la carta") o el número de la opción ("2"), porque así responde la gente en los chats.

### Lenguaje de expresiones

Tokenizador → parser Pratt → árbol → evaluador. Nada de `eval` ni `new Function`: el JSON puede venir de cualquiera, los errores tienen que decir en qué columna están y el motor tiene que poder correr en un servidor.

Elegí Pratt sobre descendente recursivo porque la tabla de precedencias queda en un solo lugar y agregar un operador es una línea:

| Precedencia (de menor a mayor) | Operadores |
| --- | --- |
| 10 | `o`, `\|\|` |
| 20 | `y`, `&&` |
| 25 (prefijo) | `no`, `!` |
| 30 | `== != < <= > >=` (no encadenables) |
| 40 | `+ -` |
| 50 | `* /` |
| 60 (prefijo) | `-` unario |

Decisiones que se pueden discutir:

- `no` queda por debajo de las comparaciones, como `not` en Python: `no total > 60` se lee `no (total > 60)`, que es lo que alguien quiere decir al escribirlo en español. `!` es un alias y se comporta igual.
- `a < b < c` es un error con sugerencia ("únelas con y") en vez de comparar un booleano con un número.
- Tipos estrictos: `cantidad == '2'` con `cantidad` numérica es un error, no un `falso` silencioso. `+` entre texto y número concatena, porque `'S/ ' + total` es justo lo que se necesita.
- Los cálculos van con toda la precisión y se redondean a 15 cifras significativas al comparar y al entregar el resultado, como en una hoja de cálculo: `19.90 * 3` da `59.7` y no `59.699999999999996` (en un límite como `total >= 60` eso importa), y `1 / 3 * 3` sigue dando `1`.
- `redondear` usa redondeo comercial (2.5 → 3 y -2.5 → -3) y corrige el caso `1.005`.
- Una captura de tipo número acepta coma o punto decimal, pero hasta dos decimales: "1,500" no se lee como 1.5, se vuelve a preguntar.
- `y` / `o` cortocircuitan: `falso y precio > 5` no falla aunque `precio` no exista.

Descarté librerías como jsep o expr-eval: necesitaba mensajes en español con posición y estas reglas de tipos, y el lenguaje es lo bastante chico para mantenerlo.

### Validador

Recorre el flujo y devuelve una lista de problemas con nodo y campo, que el inspector y la pestaña Problemas muestran en el mismo lugar donde se corrigen. Para los bucles busca componentes fuertemente conexos (Tarjan) en el subgrafo de nodos que no esperan al cliente: si un ciclo no pasa por una pregunta ni por una captura, el bot quedaría respondiéndose solo. Si el ciclo pasa por una condición puede terminar (un contador, por ejemplo), así que ahí es advertencia y no error.

### Lienzo

- Una capa con `translate + scale` hace de "mundo"; los nodos van en posiciones absolutas y las conexiones en un SVG dentro de la misma capa.
- **El tamaño de cada nodo sale de los datos, no del DOM**: cabecera de 32 px, cuerpo de 64 y una fila de 32 por salida con nombre. Con eso las posiciones de los puertos y las curvas se calculan sin medir nada, y la geometría tiene pruebas.
- Las conexiones que avanzan son Bézier cúbicas. Las que vuelven hacia atrás cruzarían los nodos, así que se rutean en tramos rectos con esquinas curvas por un carril libre (el hueco encima del destino, o por debajo de todo si no hay hueco).
- Todos los gestos pasan por un solo manejador en el contenedor (delegación con pointer events): decide si se arrastra el fondo, un nodo, una conexión nueva o si es una pinza de dos dedos. Hay un umbral de 4 px para no confundir clic con arrastre. En táctil, deslizar mueve el lienzo y hay que mantener presionado un nodo 350 ms para moverlo; si no, en el celular cada intento de desplazarse terminaba moviendo un nodo.
- Durante el arrastre la posición vive en un estado provisional y solo se confirma al soltar, así un arrastre es un único paso de deshacer.

### Historial, guardado e importación

El historial guarda versiones completas del flujo, pero como cada operación devuelve un objeto nuevo solo para lo que cambió, las versiones comparten casi todo. Tope de 100 pasos. Los cambios seguidos en un mismo campo se fusionan: escribir "Hola" es un paso, no cuatro.

El flujo se guarda en `localStorage` 400 ms después de cada cambio y al cerrar la pestaña. Lo que viene de fuera (archivo importado o guardado anterior) pasa por Zod (`zod/mini`, con mensajes en español y sin generar código en tiempo de ejecución) y después por reglas que Zod no ve: un solo Inicio, ids únicos, conexiones que apuntan a nodos y salidas reales, una conexión por salida. Si algo falla, el error dice la ruta (`nodes[3].maxRetries: ...`) y el flujo actual no se toca. Importar o restablecer el ejemplo se puede deshacer.

### Enlaces directos

GitHub Pages no reescribe rutas, así que se usa el hash: `#simulador`, `#problemas` o `#nodo=cantidad` (abre con ese nodo elegido y centrado).

## Limitaciones

- El chequeo de variables es por nombre, no por camino: si una variable solo se define en una rama, el validador la da por definida aunque en la otra rama falte. En el simulador se nota porque el marcador `{variable}` queda sin reemplazar.
- Los mensajes solo interpolan `{variable}`, no expresiones. Los números con decimales siempre salen con al menos dos (`S/ 73.80`), porque en estos flujos casi siempre son soles.
- El tipo número acepta negativos y hasta dos decimales; poner límites a una cantidad (de 1 a 10, por ejemplo) requiere una condición aparte.
- El DNI se valida por largo, no contra RENIEC; el RUC por formato y dígito verificador, no contra SUNAT. Las dos consultas necesitan red y credenciales.
- El ruteo de conexiones hacia atrás esquiva nodos pero no otras conexiones: con muchas conexiones de regreso los carriles pueden superponerse.
- Sin selección múltiple, copiar y pegar ni minimapa. En el celular se puede revisar, probar y hacer ajustes, pero armar un flujo grande es trabajo de escritorio.
- Un flujo por navegador; no hay cuentas ni edición compartida. El JSON es un formato propio (versión 1), no el de ninguna plataforma.
- Las pruebas automáticas cubren el motor y la lógica del editor; la interfaz la revisé a mano y con capturas en tres tamaños.

## Cómo correrlo

Requiere Node 20.19 o superior.

```bash
npm install
npm run dev            # servidor de desarrollo
npm test               # pruebas (Vitest)
npm run test:coverage  # pruebas con cobertura de src/engine y src/core
npm run typecheck      # TypeScript estricto
npm run build          # compila a dist/ para /demos/editor-flujos-bot/
npm run preview        # sirve el build
```

## Estructura

```
src/
  engine/
    expr/        tokenizador, parser Pratt, evaluador, funciones
    flow/        tipos del flujo, puertos, validación de datos (DNI, RUC, celular), esquema Zod
    runtime.ts   ejecución de una conversación
    analyze.ts   validador del flujo
  core/          historial, operaciones, geometría del lienzo, guardado, flujo de ejemplo
  store/         estado Zustand y acciones
  ui/            lienzo, inspector, simulador, problemas, barra superior
  styles/        CSS por zona; fuentes Public Sans e IBM Plex Mono (solo latin, woff2)
tests/           pruebas del motor y del núcleo
```
