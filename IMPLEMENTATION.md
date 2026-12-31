# Job Radar — documento de implementación

Agregador de ofertas remotas con adaptación de CV por oferta. Corre **local**, con `docker compose up`, con la API key del usuario.

Este documento es la fuente de verdad. Cada bloque se le entrega a Claude Code tal cual, sin decidir nada sobre la marcha.

---

## 0. Decisiones cerradas

No se rediscuten durante la implementación. Si algo no funciona, se anota y se cambia **aquí** primero.

| # | Decisión | Elegido | Por qué |
|---|---|---|---|
| 1 | Usuarios | Uno solo, sin auth | Corre local; otro usuario clona el repo y levanta su instancia |
| 2 | Despliegue | Ninguno. `docker compose up` | Un Neon dormido es fricción; el objetivo es usarlo, no alojarlo |
| 3 | Base de datos | Postgres en compose | Un solo `up` levanta todo sin instalar nada en la máquina |
| 4 | ORM | SQLAlchemy 2.0 desde el primer commit | Sin etapa de SQL crudo "para aprender" |
| 5 | Migraciones | Alembic, corriendo al arranque del contenedor | |
| 6 | Idioma de los facts | Uno solo (el que elija el usuario en `profile.facts_language`) | Evita mantener dos versiones, que era el dolor original |
| 7 | Idioma del CV | Se elige al generar/descargar; por defecto el de la oferta | Regenerar crea otra versión: la vigente es la última por `(oferta, idioma)` y las anteriores quedan, porque una puede ser la que mandaste (B11). Las ediciones manuales **no** se arrastran entre idiomas |
| 8 | Ofertas cerradas | Nunca se borran; `is_open = false` + `closed_at` | Si aplicaste, querés el registro |
| 9 | Detección de cierre | Por avistamiento: ausente tras una corrida exitosa **y** sin `expires_at` futuro | Un sync fallido no puede cerrar nada; una fecha de vencimiento futura veta el cierre por ausencia |
| 10 | Filtros | Guardados en `search_profiles` | Se usan siempre los mismos |
| 11 | API key | Variable de entorno en `.env`, una por proveedor (`ANTHROPIC_API_KEY`, `OPENAI_API_KEY`) | Local y de un usuario; guardarla en la base no aporta |
| 12 | PDF | HTML + CSS → WeasyPrint, en el backend | CSS normal en vez de la API de react-pdf |
| 13 | Plantilla de CV | Una sola, fija, de una columna | Dos columnas rompen la extracción de varios ATS |
| 14 | Import de un PDF o de texto libre | Atajo opcional; **revisión obligatoria** antes de guardar | El parseo va a salir a medias siempre |
| 15 | Validador rechaza | Se muestra al usuario; reintento **manual** | El usuario firma el CV, no el sistema |
| 16 | Dedupe entre idiomas | No se resuelve | Una oferta en ES y EN se ve dos veces. Aceptado |
| 17 | Frontend | React + Vite + TypeScript | |
| 18 | Scraping | No. De LinkedIn entra solo la oferta que el usuario tiene abierta y manda a mano, de a una (B26) | Las fuentes que consulta un sync tienen API o RSS. A LinkedIn no se le pide nada: la extensión lee lo que el navegador ya cargó, y solo al abrir su popup |
| 19 | Campos que solo publican algunas fuentes | Primer valor **no nulo** en orden de prioridad, no el del ganador del merge | `expires_at` lo da WWR, que pierde el merge contra Get on Board: con "gana todo el ganador" se perdería el dato |
| 20 | Datos derivados | No se persisten como si fueran de la fuente | `posted_at` es el `pubDate` crudo, nunca `expires_at − 30`. Lo derivado se calcula al leer |

### No-goals

Cron / scheduler · deploy en la nube · multiusuario · auth · scoring de ofertas con LLM · evals · auto-apply · LinkedIn / Indeed como fuentes de un sync (a mano, desde LinkedIn, sí: B26) · notificaciones.

---

## 1. Fuentes

| Fuente | Endpoint | Formato | Notas |
|---|---|---|---|
| **Get on Board** | `https://www.getonbrd.com/api/v0/search/jobs?query=...` y `/api/v0/categories/{id}/jobs` | JSON | La mejor del conjunto. Pública, sin auth. Trae descripción completa, modalidad, países, rango salarial y **número de postulaciones**. LATAM + España, ofertas mayormente en español pero también en inglés; su campo `lang` suele venir `lang_not_specified` y tampoco es confiable cuando viene (27 de las 95 ofertas con `en` estaban en español), por eso el idioma siempre se detecta (B3). El nombre de la empresa, el seniority y los países y regiones de una oferta `remote_local` solo vienen pidiendo `expand=["company","seniority","location_tenants","location_regions"]`. **No publica fecha de vencimiento**: su único indicador de cierre es la ausencia. Doc: `api-doc.getonbrd.com` |
| **Himalayas** | `https://himalayas.app/jobs/api/search?q=...&country=EC` | JSON | Desde B40. Pública, sin auth, y postularse es gratis. Tiene más de 100.000 ofertas de todo tipo: se piden cinco búsquedas (`software engineer`, `developer`, `qa engineer`, `devops engineer`, `data engineer`) y solo las del país del perfil default, o `worldwide=true` si no tiene. Trae el nivel y los países como listas; el sueldo, en 66 de 505. Páginas de 20, que pueden venir cortas: solo una vacía es el final, y `totalCount` es aproximado. `guid` es el id. `pubDate` es la última actualización, y `expiryDate`, la fecha máxima: puede cerrar antes. Sin clave admite unos 70 pedidos por minuto; después responde 429 con `Retry-After`. Guarda sus respuestas unas 4 horas. Pide usar su link (`applicationLink`) sin cambios y nombrarla como fuente. Doc: `himalayas.app/api` |
| **Greenhouse** | `https://boards-api.greenhouse.io/v1/boards/{empresa}/jobs?content=true` | JSON | Desde B41. Pública, sin auth, un pedido por empresa y sin páginas. `content` es HTML escapado. `absolute_url` puede estar en el sitio de la empresa: el link se arma con el id. La ubicación es texto libre; algunas escriben `Hybrid`, y el lugar solo está en `offices`. Sin fecha de vencimiento |
| **Ashby** | `https://api.ashbyhq.com/posting-api/job-board/{empresa}?includeCompensation=true` | JSON | Desde B41. Pública, sin auth, un pedido por empresa. Trae el país en `address`, otras ubicaciones, la modalidad y a veces el sueldo. `isListed: false` es solo para quien tiene el link. Rechaza con 403 al cliente `urllib` de Python; con `httpx2` responde |
| ~~**We Work Remotely**~~ | Apagada en B40: cobra por postularse. Cuatro feeds por categoría: `remote-full-stack-programming-jobs`, `remote-back-end-programming-jobs`, `remote-front-end-programming-jobs`, `remote-devops-sysadmin-jobs` (`.rss`) | RSS | **No** usar `remote-jobs.rss` ni el viejo `remote-programming-jobs.rss`. El general trae los mismos elementos, `expires_at` incluido, pero es una ventana: las últimas 10 ofertas de cada categoría (100 el 13-nov). El viejo no trae `expires_at`, `skills`, `type`, `country` ni `state`. Entre los cuatro de categoría sumaban ~180 ofertas únicas el 14-nov (184) y 732 el 11-dic (412/44/50/226, en el orden de arriba). Se deduplican por `guid` dentro del adaptador, aunque el 14-nov no se repitió ninguna entre feeds. Sin elemento `<company>`: empresa y puesto vienen juntos en `<title>` como `"Empresa: Puesto"`. Elementos propios fuera del estándar RSS: `<region>`, `<country>`, `<state>`, `<skills>`, `<category>`, `<type>`, `<expires_at>` y `<media:content>`. Descripción en HTML, con un `To apply: <url>` al final que es boilerplate del sitio |
| ~~**Remotive**~~ | `https://remotive.com/api/remote-jobs` | JSON | **Evaluada y descartada en v1** (14-nov). Detalle abajo |

**Regla de implementación:** verificar la forma real de la respuesta antes de escribir el adaptador. Guardar una respuesta recortada a 2–3 ofertas en `tests/fixtures/<fuente>_sample.<json|xml>`, según el formato de la fuente (`getonboard_sample.json`, `wwr_sample.xml`), y testear el mapeo contra ese archivo. Ningún test sale a la red.

**Todas son ruidosas.** Get on Board devuelve híbridos presenciales en Chile y ofertas de PHP cuando buscás Python; WWR mezcla consultoría SAP en alemán dentro del feed de programación; Remotive trae copywriters. Ninguna categoría de ninguna fuente sustituye al prefiltro de §6.

### Vigencia: cómo sabe cada fuente que una oferta murió

| Fuente | Publica vencimiento | Qué la mata |
|---|---|---|
| Get on Board | no | la ausencia tras una corrida exitosa |
| Himalayas | solo la fecha máxima, `expiryDate`, que no se usa | la ausencia tras una corrida exitosa |
| We Work Remotely (apagada) | sí, `expires_at` por aviso | el vencimiento (la ausencia coincide con él) |

**Lo verificado sobre WWR** (14-nov, dos fotos del feed con 17 horas de diferencia):

- De 179 ofertas, desaparecieron 6; las 6 habían pasado su `expires_at`.
- **0 desaparecieron antes de vencer**, y **0 siguieron listadas después de vencer.**
- `expires_at` coincide con el "Apply before" que muestra la página de la oferta.
- `pubDate` **no** es la fecha que muestra la página: es la publicación original y no se actualiza al renovar. Hubo casos de 88 y 57 días en el feed contra 28 y 27 en la página, con la oferta abierta. Por eso `posted_at` nunca se filtra por antigüedad sin mirar antes `expires_at`.
- El feed **está ordenado por fecha**, de la más nueva a la más vieja.
- Muchas ofertas comparten el mismo `expires_at` al segundo, porque WWR publica en tandas programadas (se repiten los horarios 17:00:25, 16:00:14, 07:31:0x). No es un artefacto de generación del archivo: a lo largo del feed los valores van del 14-dic al 21-nov, descendiendo con la antigüedad.

**El elemento `<region>` es el filtro más valioso del proyecto.** Tiene un conjunto acotado de valores y restringe de verdad quién puede aplicar:

```
Anywhere in the World · Latin America Only · Americas Only · USA Only
North America Only · Canada Only · UK Only · Europe Only · EMEA Only
Asia Only · Africa Only · Oceania Only · California
```

El 14-nov, sobre las 184 ofertas de los cuatro feeds, 112 eran "Anywhere in the World", 4 "Latin America Only" y 68 de las demás (42 "USA Only"). El 11-dic, sobre 732: 557 "Anywhere in the World", 111 "USA Only", 21 "Asia Only", 13 "Canada Only", 8 "Europe Only", 8 "UK Only", 5 "Latin America Only", 4 "California", 2 "North America Only", 2 "Oceania Only" y 1 "Americas Only". Cómo se traduce cada valor está en §6.

Ojo con las granularidades mezcladas: `California` es un estado, no una región. WWR mete restricciones estatales dentro de `<region>`. Hay que tratarlo como una lista de valores conocidos, nunca como una jerarquía.

**`<region>` sola no alcanza.** `<country>` y `<state>` no vienen siempre vacíos: en el feed de full-stack del 14-nov, 18 de 134 ofertas traían `country` y 16 `state`. `country` lista países con su bandera emoji (`🇺🇸 United States of America`), a veces decenas. **20 de las 184 dicen "Anywhere in the World" en `region` pero restringen en `country`**, casi siempre a EE. UU. `state` trae valores como `Hovedstaden`, `Telangana` o `Queensland` bajo "Anywhere in the World": parece la sede de la empresa, sin verificar. Los dos quedan en el payload. Desde B8 una bandera en `country` manda sobre `region` (§6): el 11-dic, 101 de las 557 "Anywhere in the World" listaban países, y su texto decía "Remote, USA". `state` no se usa.

**`<skills>`** viene como texto separado por comas con un "and" antes del último (`"JSON, PostgreSQL, SQL, … and Intercom"`) y **frecuentemente vacío**: sirve de complemento al prefiltro, no de reemplazo. **`<type>`** trae `Full-Time` o `Contract`; se guarda en el payload y no tiene columna hasta que algún filtro la necesite.

**Lo no verificado:** que los feeds por categoría listen *todo* lo activo y no sean una ventana. Los indicios apuntan a que sí (tamaños dispares de 126/30/13/10, y ofertas con `pubDate` de 2024 todavía listadas), pero no hay prueba. El 11-dic las 732 tenían `expires_at` futuro: ninguna vencida seguía listada. De ahí el veto por `expires_at` en §5: si la hipótesis falla, el veto evita cerrar ofertas vivas.

### Remotive: por qué quedó fuera de la v1

Se exploró el 14-nov y se descartó. El adaptador habría costado poco —con el puerto hecho son unas cuarenta líneas— pero lo que aporta no lo justifica:

- **16 ofertas en total.** `job-count` y `total-job-count` coinciden en 16, en todas las categorías juntas. Contra ~300 de Get on Board y ~179 de WWR, es el 3% del volumen. En agosto servía cientos: la API pública se restringió.
- **Las ofertas vienen con 24 horas de retraso**, a propósito y declarado en su aviso legal, para que Remotive se lleve el tráfico primero. Eso va en contra del objetivo: querés llegar antes de que suban las postulaciones, no un día después y cuando ya salió en otros lados.
- **Tope de ~4 requests por día**, con bloqueo por exceso. Choca con un sync a demanda: media docena de pruebas seguidas y quedás bloqueado.
- **Obliga a enlazar de vuelta y a acreditar a Remotive**, y prohíbe redistribuir sus ofertas. Manejable, pero arrastra condiciones al README y a la UI por 16 ofertas.
- Sin campo de vencimiento (se verificó: no hay `expires_at`, `valid_*` ni `deadline`), así que moriría por ausencia como Get on Board.

Queda sembrada en `sources` con `enabled = false`, sin adaptador. Si algún día recupera volumen, el puerto hace que volver a incluirla sea un archivo y una línea en `sources_for()`.

### Las páginas de las empresas

**No otro agregador: Greenhouse y Ashby con una lista curada de empresas** (eran los bloques J y K del spec original), desde B41. Falta Lever.

Por qué son mejores que sumar otro agregador:

- Cero ruido: las empresas las elegís vos.
- Es la fuente original, no una copia: sin retraso y sin que la oferta llegue ya saturada.
- Menos competencia: lo que solo está en el board propio no lo ve quien mira agregadores.

El costo no es técnico: hay que **armar la lista** de 20-30 empresas. Ese trabajo es probablemente lo que más sube la calidad de lo que ves, más que cualquier fuente que se agregue.

---

## 2. Esquema

### 2.1 Lado ofertas

```
sources
  id            int pk identity
  slug          text unique        -- 'ashby' | 'getonboard' | 'greenhouse' | 'himalayas' | 'linkedin' | 'remotive' | 'weworkremotely'
  name          text
  enabled       bool default true  -- si un sync la consulta; 'linkedin' no: sus ofertas se mandan a mano (B26); 'weworkremotely' tampoco: cobra (B40)
  priority      int unique         -- menor gana el merge: getonboard 0, remotive 2, linkedin 3, himalayas 4, wwr 5, greenhouse 6, ashby 7

sync_runs
  id            bigint pk identity
  source_id     int fk -> sources
  started_at    timestamptz default now()
  finished_at   timestamptz null
  status        text check         -- 'running' | 'ok' | 'failed'
  postings_seen int default 0
  error         text null
  index (source_id, status, started_at desc)   -- last_successful_run, en cada sync

job_postings                       -- una fila por vacante real
  id              bigint pk identity
  canonical_key   text unique
  company         text             -- valor original, legible
  title           text             -- valor original, legible
  url             text             -- la de la mejor fuente que la vio en la última corrida
  description_md  text null
  region_hint     text null        -- 'Anywhere in the World', 'US only'... null si la fuente no lo da
  eligible_regions   text[] null check -- domain.region.Region, traducido por el adaptador (§6); null junto con
                                       -- eligible_countries = ninguna fuente dice nada que su adaptador entienda
  eligible_countries text[] null       -- ISO 3166-1 alfa-2 ('EC', 'US'); vacío si la oferta admite solo regiones
  salary_raw      text null        -- texto tal cual; sin parsear
  remote_modality text null        -- valor crudo de la fuente; null si no lo da
  seniority_hint  text null        -- valor crudo de la fuente ('semi_senior', 'senior'...); null si no lo da
  applications_count int null      -- solo Get on Board; null es "no sé", no cero
  expires_at      timestamptz null -- campo disperso (§0.19); null = ninguna fuente declara vencimiento
  language        text null check  -- 'es' | 'en' (domain.language.Language), detectado del título+descripción
  posted_at       timestamptz null -- crudo de la fuente; en WWR no coincide con lo que muestra la página
  status          text default 'new' check   -- 'new' | 'seen' | 'dismissed'
  is_open         bool default true
  closed_at       timestamptz null
  first_seen_at   timestamptz default now()
  last_seen_at    timestamptz default now()
  index (is_open, posted_at desc)  -- el listado de ofertas

job_posting_sources                -- una fila por (oferta, fuente) donde se vio
  id              bigint pk identity
  job_posting_id  bigint fk -> job_postings on delete cascade
  source_id       int fk -> sources
  external_id     text             -- text en todas las fuentes, aunque alguna mande enteros
  url             text
  payload_json    jsonb            -- crudo, sin interpretar
  content_hash    text
  expires_at      timestamptz null -- vencimiento de ESTE aviso, no de la vacante
  first_seen_at   timestamptz default now()
  last_seen_at    timestamptz default now()
  unique (source_id, external_id)
  index (job_posting_id)           -- el NOT EXISTS de close_missing, y el cascade
  index (source_id, last_seen_at)  -- el corte por fuente de close_missing

search_profiles
  id                int pk identity
  name              text
  include_keywords  text[]         -- OR entre ellas; en cada lista, vacía = regla apagada (§6)
  exclude_keywords  text[]         -- se buscan solo en el título
  exclude_seniority text[]         -- se buscan en el título
  seniority_levels  text[] default '{}' -- valores de seniority_hint aceptados
  languages         text[] null
  max_age_days      int default 60 -- solo aplica a ofertas sin expires_at (§6)
  source_slugs      text[] null    -- null o vacía = todas; se aplica en SQL, no en el prefiltro (§6)
  country           text null check -- ISO 3166-1 alfa-2: dónde vive el usuario
  regions           text[] default '{}' check -- a qué regiones pertenece (domain.region.Region, sin 'worldwide')
  beginner_keywords text[] default '{}' -- campos en los que el usuario recién empezaría; se buscan en el título (B42)
  min_tech_match    int null check -- 1 a 100: qué parte de las tecnologías de una oferta tiene que estar en los facts; null = apagada
  is_default        bool default false
  unique index (is_default) where is_default   -- a lo sumo un perfil por defecto

applications
  id                 bigint pk identity
  job_posting_id     bigint fk unique
  resume_version_id  bigint fk null -> resume_versions   -- el CV enviado; no se puede borrar
  status             text check    -- 'applied'|'screening'|'interview'|'rejected'|'offer'|'ghosted'
  applied_at         timestamptz default now()
  notes              text null

application_status_changes           -- el historial: cada estado que tuvo una postulación (B20)
  id                 bigint pk identity
  application_id     bigint fk -> applications on delete cascade
  status             text check    -- los mismos de applications.status; el primero es el de alta
  changed_at         timestamptz default now()
```

**Convenciones (B4):**

- Una columna que no dice `null` es `NOT NULL`.
- Los `status` y `language` son `text` con un `CHECK`, no enums nativos de Postgres: agregarle un valor a un enum pide `ALTER TYPE` y complica las migraciones.
- El `CHECK` de las regiones se arma en el modelo desde `domain.region.REGIONS`: una región nueva en el dominio aparece como diferencia en `test_migrations.py` y pide su migración.
- Los defaults son del servidor (`server_default`), no de Python: el upsert de B7 inserta con `insert(...).values(dicts)`, que no pasa por el ORM, y con defaults de Python `first_seen_at` e `is_open` entrarían en `NULL`.
- Las PKs son `GENERATED BY DEFAULT AS IDENTITY`.
- Una FK sin `on delete` es `NO ACTION`: borrar una oferta con postulación falla. Las ofertas no se borran (decisión 8).
- `priority` es único: con un empate, quién gana el merge dependería del orden de una lista.
- **`applications.status` es el estado actual, y el historial repite cada uno con su fecha (B20).** Para que no se contradigan los escribe una sola función, `store_application`. Las fechas intermedias no se pueden reconstruir después: por eso el historial está desde la primera postulación.
- Los nombres de constraints e índices salen de la convención de `models/base.py`: `uq_<tabla>_<columnas>`, `ix_<tabla>_<columnas>`, `ck_<tabla>_<nombre>`, `fk_<tabla>_<columna>_<tabla referida>`.

**Por qué `job_posting_sources` y no una tabla `raw_postings` aparte:** cada avistamiento guarda su propio `external_id`, su URL, su payload crudo y su fecha de vencimiento. Así sabés no solo dónde más se vio la oferta, sino con qué link, qué dijo cada fuente y hasta cuándo corre cada aviso — y podés reconstruir `job_postings` desde cero sin volver a pegarle a ninguna API.

**Las dos columnas `expires_at` no son lo mismo**, y la distinción es la que hace funcionar el cierre:

| Columna | Qué es | Quién la usa |
|---|---|---|
| `job_posting_sources.expires_at` | hasta cuándo corre **ese aviso** | `close_missing`: veta el cierre por ausencia |
| `job_postings.expires_at` | el campo disperso resuelto por prioridad (§0.19) | el prefiltro (§6) y la UI |

Un aviso que caduca y una vacante que se llena son cosas distintas. Que el anuncio de WWR venza no cierra la oferta si Get on Board la sigue listando.

### 2.2 Lado CV (los "facts")

Cada tabla espeja un bloque de la plantilla. Eso hace que la UI de edición salga casi sola. Las convenciones de §2.1 valen acá también.

```
profile                            -- a lo sumo una fila; sin fila = el usuario no cargó su CV
  id             int pk default 1 check (id = 1)
  full_name      text
  headline       text              -- default; el LLM lo adapta por oferta
  location       text
  email          text
  phone          text null
  links          jsonb default '[]' -- [{label, url}]
  facts_language text check        -- 'es' | 'en'; sin default: solo el usuario lo sabe
  summary        text null         -- resumen por defecto

experiences
  id          int pk identity
  role        text
  company     text
  location    text null
  start_date  date                 -- un mes: en la base es su día 1, en el código '2023-07' (B12)
  end_date    date null            -- null = actualidad
  stack       text[] default '{}'  -- las tecnologías de ESTE trabajo, tal como se imprimen
  sort_order  int
  check (end_date >= start_date)

experience_bullets
  id             int pk identity
  experience_id  int fk -> experiences on delete cascade
  text           text
  sort_order     int

projects
  id          int pk identity
  name        text
  kind        text null            -- 'Proyecto personal', con las palabras del usuario
  repo_url    text null
  live_url    text null
  stack       text[] default '{}'
  sort_order  int

project_bullets                    -- misma forma que experience_bullets
  id, project_id fk on delete cascade, text, sort_order

education
  id, degree, institution, location null, graduation_date null, sort_order
                                   -- graduation_date null = en curso

skills                             -- incluye los idiomas que habla el usuario
  id, category, name, sort_order   -- category: el título del grupo, con las palabras del usuario

certifications
  id, name, issuer, issued_date null, url null, sort_order

resume_versions                    -- cada CV generado; regenerar agrega una fila (§0.7)
  id                 bigint pk identity  -- la vigente es la de id más alto por (oferta, idioma)
  job_posting_id     bigint fk null     -- null = CV base
  language           text check         -- 'es' | 'en'
  content_json       jsonb              -- el AdaptedResume completo; sus trabajos son los que se
                                        -- imprimen, en su orden (B38). Trae también
                                        -- `interest`, que no se imprime (B39)
  facts_json         jsonb              -- el FactsBundle con el que se generó, copiado, más los
                                        -- bullets que el usuario agregó a esta versión (B38)
  validation_json    jsonb null         -- el ValidationReport; null = todavía sin validar
  model              text null
  prompt_version     text null
  created_at         timestamptz default now()
  edited_at          timestamptz null   -- no null = el usuario lo tocó a mano

llm_calls                            -- cada intento de un modelo, para saber cuánto se gasta (B17)
  id                 bigint pk identity
  created_at         timestamptz default now()
  model              text               -- como lo nombra la API
  job_posting_id     bigint fk null
  task               text check         -- 'resume' | 'import' | 'summary' | 'interest': para qué fue (B37, B39)
  tokens_in          int
  tokens_out         int                -- incluye el razonamiento
  cost_usd           numeric(12,6) null -- al precio de ese día; null = modelo sin precio
  prices_version     text null          -- versión de genai-prices que dio el precio
  error              text null          -- por qué no hubo respuesta útil
```

```
posting_summaries                    -- lo que un modelo leyó en una oferta, una fila por oferta (B37)
  job_posting_id     bigint pk fk
  work               text
  requirements       text[]             -- hasta 5
  conditions         text[]             -- lo que podría hacer que alguien la descarte
  model              text               -- el que lo escribió, que puede no ser el configurado hoy
  prompt_version     text
  text_sha256        text               -- del texto que leyó: si la oferta cambia, ya no vale
  created_at         timestamptz default now()
```

**`sort_order` en todas:** el orden de los bullets es información y el usuario lo va a querer cambiar. No es único: mover un elemento pasaría por un estado con dos en la misma posición. Los empates se resuelven por `id`. No sale de la base: la API manda y recibe listas en orden (§8).

**Los ids de bullets y skills cambian al guardar (B12):** un trabajo se guarda con todos sus bullets, que se borran y se vuelven a insertar. Nada de lo planeado compara esos ids con los facts actuales, porque cada CV se valida contra su `facts_json`. Lo que se pierde es poder avisar que un bullet cambió desde que se generó un CV. Conservarlos después no pide migración, pero no arregla los CV ya generados.

**`stack` por trabajo y por proyecto, no por bullet (B11):** es lo que permite al validador distinguir "esta tecnología la usé *en este trabajo*" de "la conozco". La versión anterior pedía un `tech[]` en cada bullet, pero la plantilla lista las tecnologías por trabajo, y varias no aparecen en ningún bullet: habría que etiquetarlos todos a mano. Lo que se pierde es detectar que el LLM mueva una tecnología de un bullet a otro del mismo trabajo.

**`facts_json` en cada versión (B11):** `content_json` no trae todo lo que se imprime (ni educación ni datos de contacto). Leyendo esos datos de los facts actuales, editar o borrar una experiencia cambiaría los CV ya enviados. Con la copia, cada versión se vuelve a descargar igual y se valida contra lo que recibió el LLM. A cambio, corregir un dato solo llega a los CV que se generen después.

**`skills.category` y `projects.kind` son texto libre (B11):** una lista cerrada ata el CV a una carrera, y salirse de ella pediría una migración. Los grupos de skills se imprimen en el orden de su primera skill.

---

## 3. Estructura del proyecto

```
job-radar/
├── docker-compose.yml
├── Dockerfile                    # backend
├── .env.example
├── README.md                     # la portada
├── LICENSE                       # MIT
├── docs/                         # el manual, cómo desarrollar y las imágenes (B21)
├── IMPLEMENTATION.md             # este archivo
├── pyproject.toml
├── alembic.ini
├── migrations/
├── src/jobradar/
│   ├── config.py                 # pydantic-settings
│   ├── domain/                   # NO importa nada de adapters/, api/ ni librerías de IO
│   │   ├── entities.py           # dataclasses puros: RawJob, JobData, SearchProfile, StoredPosting
│   │   ├── facts.py              # dataclasses puros: FactsBundle y sus partes
│   │   ├── imported_facts.py     # ImportedFacts, y lo que no sale de lo que dio el usuario
│   │   ├── normalize.py          # company(), title(), canonical_key(), fold()
│   │   ├── html_text.py          # to_markdown()
│   │   ├── language.py           # detect()
│   │   ├── merge.py              # merge_by_priority()
│   │   ├── region.py             # Region, Eligibility, allows()
│   │   ├── prefilter.py          # matches() y reasons(posting, profile, now)
│   │   ├── adaptation.py         # AdaptedResume; printed() y adapt(): lo que se imprime
│   │   └── validation.py         # validate(adapted, facts) -> ValidationReport
│   ├── ports/
│   │   ├── job_source.py         # Protocol JobSource
│   │   ├── llm.py                # Protocol LLMClient
│   │   └── renderer.py           # Protocol ResumeRenderer
│   ├── application/              # casos de uso; orquestan, no deciden reglas
│   │   ├── sync_jobs.py
│   │   ├── list_jobs.py
│   │   ├── job_detail.py         # get_job(), set_status()
│   │   ├── handpick.py           # guardar la oferta que el usuario manda desde LinkedIn, y quitarla
│   │   ├── search_profiles.py    # CRUD; siempre hay exactamente un perfil por defecto
│   │   ├── sources.py            # las fuentes habilitadas, para elegirlas en un perfil
│   │   ├── spend.py              # lo que suman las llamadas al modelo
│   │   ├── facts.py              # leer todo; guardar cada cosa que se edita como una sola
│   │   ├── errors.py             # NotFoundError, ConflictError…; api/main.py los traduce a HTTP
│   │   ├── resumes.py            # el CV base y las versiones adaptadas: leer, editar, PDF
│   │   ├── ask_model.py          # llamar al modelo una vez y anotar lo que costó
│   │   ├── import_facts.py       # un borrador desde un PDF o desde texto; no guarda nada
│   │   ├── import_prompt.py      # lo que se le dice al modelo en cada caso
│   │   ├── generate_resume.py    # pedir un CV al modelo, o que revise uno con una nota
│   │   └── resume_prompt.py      # lo que se le dice al modelo, con su PROMPT_VERSION
│   ├── adapters/
│   │   ├── sources/{getonboard,himalayas,weworkremotely}.py; linkedin.py traduce lo que lee la extensión
│   │   ├── llm/{anthropic_client,openai_client}.py
│   │   ├── pdf_text.py           # el texto de un PDF y las direcciones de sus links
│   │   ├── persistence/{db,models,repositories/}.py
│   │   └── render/{weasyprint_renderer.py, templates/resume.html.j2, templates/resume.css}
│   ├── api/
│   │   ├── main.py               # crea la app, monta los routers bajo /api y traduce los errores
│   │   ├── dependencies.py       # cablea adapters → routers; los routers no importan adapters/
│   │   ├── schemas.py            # Pydantic de request/response
│   │   ├── openapi.py            # escribe el contrato en web/openapi.json
│   │   └── routers/{health,jobs,sync,search_profiles,sources,facts,resumes,applications,model,spend}.py
│   └── cli.py                    # typer: sync, generate, export
├── tests/
│   ├── fixtures/
│   ├── fakes.py
│   ├── conftest.py               # acceso a los fixtures compartidos
│   ├── unit/<paquete>/test_*.py  # espeja src/; sin red ni base de datos
│   └── integration/test_*.py     # contra el Postgres de compose y el de CI
├── testbed/                      # la app con un modelo y fuentes falsos, para probarla desde fuera (B28)
├── perf/                         # planes de JMeter, cómo correrlos y qué encontraron (B28)
├── e2e/                          # pruebas de Playwright: la app entera, en un navegador de verdad (B29)
├── extension/                    # la extensión de Chrome (B26): TS compilado con tsc, sin bundler
│   ├── public/                   # manifest.json, popup.html e iconos, que se copian a dist/ como están
│   ├── src/read.ts               # readPosting(): la oferta abierta, leída dentro de la página
│   ├── src/popup.ts              # muestra lo leído y lo manda a la API
│   └── tests/fixtures/           # las dos vistas de LinkedIn, recortadas y con datos inventados
└── web/                          # React + Vite + TS
    ├── package.json
    ├── openapi.json              # el contrato de la API; de acá sale api/schema.d.ts
    └── src/
        ├── api/{client,queries}.ts, schema.d.ts (generado)
        ├── filters.ts            # perfil (o las mandadas desde LinkedIn) y pestaña, leídos de la URL
        ├── countries.ts          # los 249 países de ISO 3166-1; los nombres los da el navegador
        ├── marks.ts              # vista/descartada, a la vista antes de que la API responda
        ├── facts.ts              # listas que se editan, texto con comas, bullets pegados
        ├── resume.ts             # una versión contra la anterior, y los issues por campo
        ├── pages/{Entrance,Welcome,Jobs,JobDetail,Applications,Facts,ResumeVersion,Investment}.tsx
        │   ├── facts/            # un formulario por cada cosa que se guarda
        │   ├── search/           # el editor de un perfil de búsqueda, al lado de la lista
        │   ├── version/          # un CV adaptado, editable, junto a sus facts
        │   └── welcome/          # el PDF, el texto libre, la revisión en seis pasos y la búsqueda
        ├── components/
        │   ├── facts/            # los campos de cada parte del CV: del editor y de la revisión
        │   ├── search/           # los campos de una búsqueda: del editor y de la bienvenida
        │   ├── office/           # la oficina del postulante: papel, terminal y salas (B27)
        │   └── form/             # DraftForm (borrador, guardar, errores, salir), ItemForm (crear,
        │                         # editar y borrar uno de una lista), campos y filas
        └── test/fakeApi.ts       # la API en memoria, con los tipos generados
```

**Regla de puertos.** Solo hay tres, y cada uno existe por un motivo verificable:

| Puerto | Segunda implementación | Falseado en tests |
|---|---|---|
| `JobSource` | Sí — tres fuentes | Sí — `FakeSource` |
| `LLMClient` | Sí — proveedores distintos | Sí — `FakeLLMClient` |
| `ResumeRenderer` | Posible (HTML vs PDF) | Sí |

**No hay `Repository` port.** Postgres no se va a cambiar, y falsear la persistencia con un repo in-memory testearía una mentira: no reproduce `ON CONFLICT` ni los constraints. Los tests de persistencia corren contra el Postgres de compose y el de CI.

---

## 4. Contratos

### 4.1 `domain/entities.py` y `ports/job_source.py`

`RawJob` y `JobData` viven en `domain/entities.py`; `JobSource`, en `ports/job_source.py`. El puerto tiene solo lo que llama el pipeline: cómo se parsea cada respuesta es asunto de cada adaptador.

```python
@dataclass(frozen=True)
class RawJob:
    external_id: str
    url: str
    payload: dict[str, Any]  # solo campos serializables a JSON


@dataclass(frozen=True)
class JobData:
    company: str
    title: str
    url: str
    description_md: str | None
    region_hint: str | None
    eligibility: Eligibility | None  # domain/region.py, §6
    remote_modality: str | None
    salary_raw: str | None
    posted_at: datetime | None
    expires_at: datetime | None
    language: Language | None
    seniority_hint: str | None
    applications_count: int | None
    source_slug: str

    @property
    def canonical_key(self) -> str:
        return normalize.canonical_key(self.company, self.title)


class JobSource(Protocol):
    slug: str
    site: str

    def fetch(self) -> list[RawJob]: ...
    def to_job(self, raw: RawJob) -> JobData: ...
```

Cada adaptador extrae su propio `external_id` y mapea su propio payload. La persistencia nunca conoce la forma de ninguna fuente. Campo que la fuente no da → `None`, **nunca un valor por defecto inventado**: un `None` honesto es información, un `"worldwide"` inventado es una mentira que después el LLM se cree. Un valor **derivado** tampoco se persiste como si fuera de la fuente (§0.20).

**El link de una oferta es el que da su fuente, y tiene que empezar con su `site`** (`https://www.getonbrd.com/`, `https://himalayas.app/`). Si uno no empieza así, falla la corrida de esa fuente: no guarda ni cierra nada, y el error se ve en la pantalla. Lo revisa el sync y no cada adaptador, para que una fuente nueva no pueda olvidarlo. Es el único link de una oferta en el que se puede hacer clic: los de la descripción se muestran como texto.

### 4.2 `ports/llm.py`

```python
class LLMClient(Protocol):
    def complete_structured[T: BaseModel](
        self,
        *,
        system: str,
        user: str,
        schema: type[T],
        max_tokens: int = 16000,
    ) -> LLMResult[T]: ...


@dataclass(frozen=True)
class LLMUsage:  # un intento, como se cobra
    model: str
    tokens_in: int
    tokens_out: int
    cost_usd: Decimal | None
    prices_version: str | None


@dataclass(frozen=True)
class LLMResult[T: BaseModel]:
    value: T
    model: str
    usage: tuple[LLMUsage, ...]
```

Una sola operación, con **salida estructurada**: la API restringe lo que el modelo puede escribir al esquema de `schema`. Garantiza la forma, no que lo escrito sea cierto (§7.3). **El esquema va con todos los campos obligatorios**: OpenAI lo exige en modo estricto y Anthropic limita los opcionales.

**El modelo es configuración**, como `proveedor:modelo` en `LLM_MODEL` (`anthropic:claude-opus-5-5` por defecto): una sola línea cambia los dos y no pueden contradecirse. `LLM_MODEL_RESUME`, `LLM_MODEL_IMPORT` y `LLM_MODEL_SUMMARY` lo cambian para una sola tarea (B35, B37). Las keys son opcionales: sin ellas la app arranca y solo falla lo que llama a un modelo. El proveedor `ollama` no lleva key: el modelo corre en la computadora del usuario.

**Cualquier fallo es un `LLMError`**, con un mensaje para el usuario: sin key, key rechazada, rechazo del modelo, respuesta cortada, respuesta que no encaja o API caída.

**`max_tokens` es 16000** porque el razonamiento del modelo cuenta dentro del límite.

**Los adaptadores no usan el `parse()` de los SDK**, que valida el texto antes de que se pueda mirar por qué terminó: un rechazo se vería como un JSON inválido. El de Anthropic pide además que la API reintente con otro modelo lo que el primero rechace (`fallbacks`). El de OpenAI manda `store: false`, para que no guarde la respuesta, que lleva datos personales.

---

### 4.3 `ports/renderer.py`

```python
class ResumeRenderer(Protocol):
    def to_html(self, facts: FactsBundle, language: Language) -> str: ...
    def to_pdf(self, facts: FactsBundle, language: Language) -> bytes: ...
    def pages(self, facts: FactsBundle, language: Language) -> int: ...
```

**Recibe un `FactsBundle` (B14).** Imprime lo que le dan, entero y en orden. Un CV adaptado es otro `FactsBundle`, con lo que se eligió y se reescribió: B17 lo arma desde el `AdaptedResume` y el `facts_json`, sin otra plantilla ni otro tipo. La versión anterior pasaba `AdaptedResume` y `Profile`, y ninguno trae la educación ni las certificaciones. A cambio, el tipo no distingue lo que escribió el usuario de lo adaptado.

`language` es el de los títulos y los meses: los textos se imprimen como están. Sin perfil, `ValueError`.

**`pages()` (B19)** cuenta las páginas del PDF que daría `to_pdf`, sin escribirlo. Se calcula al leer una versión (§0.20): guardado, quedaría viejo con cualquier cambio de la plantilla. Maquetar un CV tarda 0,2–0,5 s.

---

## 5. El pipeline de sync

```
fetch → to_job → upsert postings → guardar avistamientos → cerrar las muertas
```

### Orden exacto, en `application/sync_jobs.py`

```python
def sync(session, sources: Sequence[JobSource]) -> SyncSummary:
    # slug -> (id, priority), leídos de la tabla sources: solo las habilitadas.
    enabled = enabled_sources(session)

    # 1 — traer de cada fuente. Una que falle no corta el resto.
    for source in sources:
        run = start_run(session, source_id)  # 'running', con commit propio
        session.commit()
        try:
            raws = source.fetch()
            sightings = [Sighting(source_id, raw, source.to_job(raw)) for raw in raws]
        except Exception as exc:
            fail_run(session, run, exc)  # 'failed', con commit propio
            session.commit()

    # 2-4 en UNA transacción: o se guarda todo, o nada.
    finish_runs(fetched)  # 'ok' recién acá, junto con sus avistamientos
    listed = first_per_listing(fetched)  # uno por (source_id, external_id)
    merged = merge_by_priority(listed, priority)  # uno por canonical_key
    key_to_id, new_postings = upsert_postings(session, merged)  # 2
    save_sightings(session, listed, key_to_id)  # 3
    orphans_closed = close_orphans(session)  # 4a
    summaries, cutoffs = judge_sources(session, ran)  # 4b
    closed_postings = close_missing(session, cutoffs)  # 4c
    session.commit()
```

**El paso 3 va después del 2, no antes.** `job_posting_sources.job_posting_id` es una FK: para una oferta nueva, la fila de `job_postings` todavía no existe. Invertir el orden falla por violación de clave foránea en el primer sync.

**Una fuente que falla parcialmente cuenta como fallida.** Si el adaptador de WWR consulta cuatro feeds y uno tira timeout, la corrida entera se marca `failed`: con datos incompletos, la ausencia de una oferta no significa nada. Ese día esa fuente no cierra nada.

**Una corrida es `ok` solo junto con sus datos.** `running` se guarda con commit propio antes del fetch, así una sync que muere a la mitad deja rastro. El `ok` se escribe en la transacción final, con los avistamientos que trajo; si esa transacción falla, se hace rollback y las corridas quedan `failed`. Marcarla `ok` apenas termina el fetch dejaría, ante un guardado fallido, una corrida `ok` sin avistamientos, que después serviría de corte para el cierre.

**Los timestamps son los de Postgres.** `now()` es el comienzo de la transacción, así que el `started_at` de cada corrida es anterior al `last_seen_at` que escribe la transacción final: un avistamiento visto en esta corrida nunca queda viejo respecto de su propio corte. Por eso mismo los tests vacían la base con `TRUNCATE` en lugar de envolver cada test en una transacción: adentro de una, `now()` no avanza.

**Cuidado con las dos columnas homónimas.** Hay dos `last_seen_at`:

| Columna | Qué la refresca | Para qué sirve |
|---|---|---|
| `job_postings.last_seen_at` | Cualquier fuente que vea la oferta | Mostrar "vista hace X" en la UI |
| `job_posting_sources.last_seen_at` | Solo esa fuente | **Decidir el cierre** |

`close_missing` compara **siempre** la de `job_posting_sources`, y cada una contra el corte de su propia fuente. La de `job_postings` la refresca cualquier fuente, así que no dice nada de ninguna en particular: comparada con el corte de una fuente, mantiene abierta una oferta cuyos avistamientos murieron en días distintos si después una de las fuentes falla (`test_sightings_that_died_on_different_days_close_the_posting`). Un bug silencioso: no falla, deja vacantes muertas en la lista. Este párrafo decía antes que con esa columna no se cerraba nada nunca; no es así, porque para una oferta que nadie lista también queda vieja, y por eso el test simple de "ninguna fuente la lista" no atrapa el error.

**El upsert y el cierre no compiten**, porque operan sobre conjuntos disjuntos: el upsert toca solo lo que vino en este sync (y por eso `is_open = true, closed_at = null` es correcto — una oferta republicada se reabre), y el cierre toca solo lo que no vino.

**Una sync a la vez (B9).** `sync()` toma un advisory lock de Postgres (`sync_lock`, en `repositories/sync_runs.py`) y, si está ocupado, lanza `ConflictError` sin tocar nada: con dos a la vez, cada una cerraría ofertas mientras la otra todavía guarda. El lock vive en una conexión propia (`persistence/locks.py`), sin transacción abierta mientras dura la sync (B28). En la sesión de la sync no sirve: cada commit devuelve su conexión al pool con el lock puesto, y otra sync que la reciba lo vuelve a tomar. Si el proceso muere, Postgres lo suelta solo.

**Corridas colgadas.** Una sync que muere a la mitad deja sus corridas en `running`. Con el lock tomado no hay otra viva, así que la siguiente las pasa a `failed` con el error `interrupted: a later sync found it still running`.

### Dedupe y merge

El merge corre **una vez con todas las fuentes juntas**, en `domain/merge.py`: `merge_by_priority(jobs, priority)` es pura y devuelve una oferta por `canonical_key`. La prioridad sale de `sources.priority`, que es única, y no de un diccionario en el código, que se desincronizaría de la tabla.

**Dos reglas de merge distintas**, y la diferencia importa:

- **Campos centrales** — `company`, `title`, `url`, `description_md`, `language`, `posted_at`, `source_slug` — se toman **en bloque** de la mejor fuente. Mezclarlos daría el título de una fuente con la descripción de otra. `language` se detecta del título y la descripción, así que va con ellos; `posted_at` es la fecha de publicación de ese aviso.
- **Campos dispersos** — `expires_at`, `seniority_hint`, `remote_modality`, `salary_raw`, `applications_count`, `region_hint` — se resuelven con el **primer valor no nulo en orden de prioridad** (§0.19). Si se tomaran del ganador, se perdería el `expires_at` de WWR cada vez que Get on Board liste la misma oferta.

Dentro de una misma fuente, la primera oferta gana **entera**: dos avisos de una fuente con la misma clave son dos avisos, y mezclar sus campos no describiría a ninguno.

Después:

```sql
INSERT ... ON CONFLICT (canonical_key) DO UPDATE SET
    company            = EXCLUDED.company,
    title              = EXCLUDED.title,
    url                = EXCLUDED.url,
    description_md     = EXCLUDED.description_md,
    region_hint        = EXCLUDED.region_hint,
    salary_raw         = EXCLUDED.salary_raw,
    remote_modality    = EXCLUDED.remote_modality,
    seniority_hint     = EXCLUDED.seniority_hint,
    applications_count = EXCLUDED.applications_count,
    language           = EXCLUDED.language,
    posted_at          = EXCLUDED.posted_at,
    expires_at         = EXCLUDED.expires_at,
    last_seen_at       = NOW(),
    is_open            = true,
    closed_at          = null
RETURNING canonical_key, id, first_seen_at = NOW()   -- true solo para las nuevas
```

No toca `status`, que marca el usuario, ni `first_seen_at`. `source_slug` no es una columna: la fuente ganadora se ve en la `url` y en los avistamientos.

**El upsert sobrescribe, no conserva.** Como la deduplicación en Python ya eligió la mejor fuente que vio la oferta **en esta corrida**, la fila que llega al `ON CONFLICT` es siempre la correcta. El significado queda enunciable: *la oferta refleja a la mejor fuente que la listó en la última corrida en que alguien la listó.*

Eso se cura solo. Mientras Get on Board la liste, gana Get on Board; en cuanto deja de listarla, la corrida siguiente trae a WWR como mejor fuente disponible y la URL pasa a la de WWR, sin que nadie gestione el cambio y sin dejar un link muerto apuntando a una fuente que ya no la publica.

Lo único que no cubre: una oferta que ninguna fuente lista en esta corrida pero que sigue abierta por un `expires_at` futuro. Esa conserva los datos de la última vez que alguien la publicó, que es lo mejor que hay.

**Deduplicar en Python antes del insert es obligatorio**, no una optimización: Postgres falla con *"cannot affect row a second time"* si un mismo `INSERT` trae dos filas con la misma clave. Vale para las ofertas (`canonical_key`) y para los avistamientos (`source_id, external_id`): una fuente que pagina una lista que se corre puede devolver un aviso dos veces. Los avistamientos se deduplican **antes** del merge, así la copia repetida no llega a crear una oferta sin avistamiento.

**Con datos reales (11-dic), ninguna oferta aparece en las dos fuentes.** Los 26 casos de ofertas con más de un avistamiento son de una misma fuente (15 en WWR, 11 en Get on Board, uno de ellos con cuatro avisos). El merge entre fuentes todavía no tiene un caso real.

### Cierre de ofertas

**La regla, en una línea:**

> Un **avistamiento** muere cuando está ausente desde la última corrida exitosa de su fuente **y** no tiene un `expires_at` futuro.
> Los de una fuente **retirada** (una que un sync leyó alguna vez y ya no) están muertos siempre.
> Una **oferta** se cierra cuando todos sus avistamientos están muertos, o cuando no le queda ninguno.

```python
def judge_sources(session, ran) -> dict[int, datetime]:
    cutoffs: dict[int, datetime] = {}
    for source in ran:  # las que corrieron en esta sync, bien o mal
        cutoff = last_successful_start(session, source.id)
        if cutoff is None:
            continue  # 'never_succeeded': su ausencia no dice nada
        open_sightings, missing = count_open_sightings(session, source.id, cutoff)
        if missing > MAX_MISSING_SHARE * open_sightings:  # 0.5
            continue  # 'too_many_missing': cambió el formato, no cerraron todas
        cutoffs[source.id] = cutoff  # 'evaluated'
    return cutoffs
```

```sql
-- close_missing, con :cutoffs = {source_id: started_at} y :retired, las fuentes retiradas
UPDATE job_postings p
   SET is_open = false, closed_at = NOW()
 WHERE p.is_open
   -- al menos una fuente evaluable la vio alguna vez
   AND EXISTS (SELECT 1 FROM job_posting_sources s
                WHERE s.job_posting_id = p.id AND s.source_id IN :evaluated)
   -- y ningún avistamiento sigue vivo
   AND NOT EXISTS (
         SELECT 1 FROM job_posting_sources s
          WHERE s.job_posting_id = p.id
            AND s.source_id NOT IN :retired                -- nadie diría nunca que murió
            AND (   s.source_id NOT IN :evaluated          -- fuente sin evaluar: no sabemos nada
                 OR s.last_seen_at >= :cutoff_of(s.source_id)   -- la sigue listando
                 OR s.expires_at > NOW()                   -- el aviso todavía corre
                )
       )
```

Una corrida fallida no cambia nada acá: su fuente se juzga por su última corrida `ok`, que vio lo que listaba entonces.

**El corte del 50% cuenta solo ofertas abiertas.** Los avistamientos de ofertas ya cerradas quedan viejos para siempre; contándolos, se acumulan, y en unas semanas cualquier fuente pasaría el 50% en todas las corridas y no cerraría nada más, con un warning como único rastro. Con 5 corridas de Get on Board que listan `A B`, `A B C D`, `C D E`, `D E F` y `E F G`, la regla vieja veía 4 de 7 avistamientos viejos en la quinta y no cerraba D; la nueva ve 1 de 4 abiertos y la cierra (`test_postings_closed_earlier_do_not_trip_the_cut`). Mientras dura un cambio de formato el corte sigue frenando: esas ofertas no se cierran, así que siguen contando.

**Huérfanas.** Si una fuente cambia la empresa o el título de un aviso, la clave cambia: se crea otra oferta y el avistamiento (mismo `external_id`) pasa a apuntar a ella. La vieja queda sin avistamientos, y como el SQL de arriba exige al menos uno, quedaría abierta para siempre. `close_orphans` cierra las ofertas abiertas sin ningún avistamiento. Solo esas: una que conserve un avistamiento de otra fuente sigue abierta. La vacante sigue visible como la oferta nueva; lo que queda en la vieja es el `status` que hayas marcado y una postulación. El `status` no se hereda (B9): una descartada que reaparece cuesta un clic, y heredarlo escondería un puesto que cambió de verdad. La postulación tampoco se mueve (B20): queda en la vieja, con el título, la descripción y el CV a los que correspondió. A cambio, la nueva aparece como `new` y se podría postular dos veces. Si el título vuelve al original, la vieja se reabre y se cierra la nueva.

**Por qué el veto por `expires_at`.** Si los feeds de WWR resultaran ser una ventana y no un listado completo, cerrar por ausencia ocultaría ofertas vivas **en silencio**. El veto cuesta una condición y hace que esa hipótesis —la única sin verificar de §1— deje de ser peligrosa. El precio es que una oferta que la empresa cierra antes de tiempo sobrevive hasta su fecha de vencimiento: un clic de más, contra una oferta perdida. Errores asimétricos, se elige el barato.

**Por qué no se decide fuente por fuente:** si WWR deja de listar la oferta pero Get on Board todavía la publica, la vacante sigue abierta. Cerrarla ahí sería ocultarte una oferta viva, y en silencio — el peor tipo de bug, porque nada falla.

**Las tres redes de seguridad:** una fuente que falló (o que nunca corrió bien) no envejece nada; el corte del 50% frena el caso de un cambio de formato que vaciaría la lista de golpe; y el veto por vencimiento cubre la hipótesis de la ventana.

**El resumen, en vez de un warning.** El diseño preveía registrar "avistamientos sin condición de muerte" (sin `expires_at` y de una fuente que nunca corrió bien). Eso no puede pasar: un avistamiento solo se guarda tras una corrida exitosa de su fuente. Y si WWR dejara de publicar `expires_at`, sus ofertas morirían por ausencia, como las de Get on Board. Lo que sí deja ofertas abiertas para siempre es una fuente frenada por el corte en cada corrida. Una deshabilitada también las dejaba: desde B40 cuenta como retirada, y solo queda abierta la oferta que nadie más listó, si tiene un CV. Por eso `sync()` devuelve un `SyncSummary`: por fuente, el resultado de la corrida, `closing` (`evaluated`, `never_succeeded` o `too_many_missing`), `open_sightings` y `missing`; y en total, ofertas nuevas, cerradas por ausencia y huérfanas cerradas. Un `too_many_missing` además deja un warning en el log.

**Tests del bloque** (`tests/integration/test_sync_jobs.py`, contra Postgres): los seis criterios de B7 en §9, las huérfanas, el corte en exactamente la mitad, y que una oferta cerrada que vuelve se reabre. Cada uno de estos errores, introducido a propósito, hace fallar su test: leer `job_postings.last_seen_at` en el cierre, sacar el veto, volver al denominador viejo del 50% y no cerrar huérfanas.

---

## 6. Prefiltro

`domain/prefilter.py`, funciones puras, **sin LLM**. Decide qué ofertas abiertas le muestra un perfil de búsqueda.

```python
def matches(posting: StoredPosting, profile: SearchProfile, now: datetime, *, ignore: Collection[Rule] = ()) -> bool
def reasons(posting: StoredPosting, profile: SearchProfile, now: datetime) -> list[Rejection]
```

`now` entra como argumento para que las reglas sigan siendo puras. `reasons` devuelve como mucho un `Rejection(rule, detail)` por regla, en el orden de abajo, con lo que hizo fallar a la oferta (`posted 75 days ago`, `open to CA, US`, `manager`): es lo que se lee para revisar un perfil. `matches` evalúa las mismas reglas pero corta en la primera que falla, y no cuenta las de `ignore`. `SearchProfile` y `StoredPosting` viven en `domain/entities.py`.

Reglas, en orden:

1. **Frescura** (`freshness`). Si la oferta tiene `expires_at`, manda eso: vencida, o venciendo justo ahora → fuera. Si no lo tiene, `posted_at` más viejo que `max_age_days` → fuera. Sin ninguna de las dos fechas, pasa.
2. **Región** (`region`): la oferta no admite postulantes desde donde está el usuario → fuera. Diseño abajo.
3. **Estado** (`status`): `dismissed` → fuera.
4. **Postulación** (`applied`): tiene una → fuera. Se ve en `/applications` (B20).
5. **Seniority de la fuente** (`seniority`): `seniority_hint` es uno de los niveles conocidos y no está en `seniority_levels` → fuera. Sin `seniority_hint`, o con uno desconocido, pasa.
6. **Seniority en el título** (`title_seniority`): el título menciona algo de `exclude_seniority` → fuera.
7. **Palabra excluida** (`excluded_keyword`): el **título** menciona algo de `exclude_keywords` → fuera.
8. **Palabra buscada** (`include_keyword`): ni el título ni la descripción mencionan nada de `include_keywords` → fuera.
9. **Idioma** (`language`): `language` fuera de `languages` → fuera, también una oferta sin idioma detectado.

**Una lista vacía apaga su regla**: nunca significa que no pasa nada. Lo mismo un perfil sin `country` ni `regions`, que no filtra por región.

**Cómo se comparan las palabras.** Palabra completa, sin distinguir mayúsculas ni tildes, y sin contar lo que aparece dentro de una URL (`https://…`, `www.…`): las descripciones conservan URLs escritas como texto de un link (`URL: <sitio de la empresa>`), y `python` dentro de una no es una mención. `lider` encuentra "Líder", `head of` encuentra "Head  of", `react` encuentra "React.js", y `lead` no encuentra "Leading". El guion separa palabras: `backend` no encuentra "Back-end", así que un perfil lista las dos formas si le importan. Todo sobre `description_md`, **nunca sobre el HTML crudo**.

**Las palabras excluidas se buscan solo en el título.** El 11-dic, de 656 ofertas con título de desarrollo, 201 mencionaban `marketing`, `designer` o `sales` en la descripción ("vas a trabajar con el equipo de marketing"), y solo 22 en el título.

**Por qué `expires_at` manda sobre la edad.** El `pubDate` de WWR es la publicación original y no se actualiza al renovar: hubo ofertas con 88 días en el feed que la página mostraba como de 28 y seguían abiertas. Filtrar por antigüedad sin mirar el vencimiento te oculta ofertas vivas.

**Por qué la regla 5 va antes que la 6.** Cuando la fuente publica el seniority en un campo propio —Get on Board lo da como `locale_key`: `semi_senior`, `senior`— es más confiable que buscar palabras en el título. La regla 6 es el plan B para las fuentes que no lo dan.

**Los niveles son una lista cerrada (B23)**, `SENIORITIES` en `domain/entities.py`: `no_experience`, `junior`, `semi_senior`, `senior` y `expert`, los cinco que publica Get on Board en `/api/v0/seniorities`. La API rechaza cualquier otro en un perfil: `semi-senior` en vez de `semi_senior` escondía 188 de las 1193 ofertas abiertas el 18-dic, sin ningún error. Si la fuente agrega uno, se guarda tal como vino, el sync deja un warning y la oferta pasa: ningún perfil podría aceptarlo todavía, y se escondería sin que nadie lo haya elegido.

### La región

Las fuentes hablan vocabularios distintos, así que cada adaptador traduce el suyo a un `Eligibility` (`domain/region.py`): desde qué regiones y desde qué países se puede aplicar. Se guarda al sincronizar, en `job_postings.eligible_regions` y `eligible_countries`; lo crudo sigue en `region_hint` y en el payload. No contradice §0.20: es una traducción de lo que dice la fuente, como `language`, no un valor inventado.

El vocabulario tiene los valores vistos hasta el 11-dic y nada más grueso: `worldwide`, `americas`, `north_america`, `latam`, `central_america`, `south_america`, `europe`, `emea`, `asia`, `africa`, `oceania`. Un país es un país, nunca una región: "USA Only" es `US`.

| Fuente | De dónde sale |
|---|---|
| WWR | Si `country` trae banderas, esos países (🇺🇸 → `US`), y `region` se ignora: el 11-dic, 101 de las 557 "Anywhere in the World" listaban países, y su texto decía "Remote, USA". Si no, `region` traducida: "Latin America Only" → `latam`, "USA Only" → `US`… |
| Himalayas | `locationRestrictions`, una lista de países en inglés: vacía es `worldwide`. Los nombres salen de `places.toml`, más 25 que escribe a su manera ("Russian Federation") y están en el adaptador |
| Get on Board | Según `remote_modality`: `fully_remote` → `worldwide`; `remote_local` → los países de `location_tenants` y las regiones de `location_regions`, que solo vienen pidiéndolos en `expand`; `hybrid` y `no_remote` → los países de `countries`, donde está la oficina |

Una ubicación que el adaptador no conoce deja la elegibilidad en `None`, con un warning, y no parcial: una lista sin ese lugar le escondería la oferta a quien vive ahí. El 11-dic aparecieron dos ids nuevos de Get on Board, `europe` y `south_africa`, en 2 de 1153 ofertas.

El perfil dice dónde está el usuario: `country` (ISO 3166-1 alfa-2, como `EC`) y `regions` (las regiones a las que pertenece, sin `worldwide`). Una oferta pasa si:

- su elegibilidad es `None`: la fuente no dice nada que el adaptador entienda, y esconderla por falta de datos la pierde para siempre;
- incluye `worldwide`;
- el país del usuario está entre sus países;
- o comparte alguna región con el perfil.

El país no implica sus regiones: alguien en Ecuador que no lista `latam` no pasa una oferta "Latin America Only". El perfil las lista todas; para Ecuador, `latam`, `south_america` y `americas` (`south_america`, por Get on Board). El editor avisa, sin impedir guardar, si hay un país y ninguna región.

### El perfil sembrado

La migración 004 deja neutro el perfil por defecto, porque el repo es para cualquiera que lo clone (decisión 1):

```yaml
name: All postings
include_keywords: []
exclude_keywords: []
exclude_seniority: []
seniority_levels: []
languages: null
max_age_days: 60
country: null
regions: []
```

Solo aplican la frescura y el estado. Los filtros de cada usuario viven en su propia base y se editan en pantalla (B23). `max_age_days` pasó de 30 a 60: el 11-dic, con 30 días se iban 290 de las 444 ofertas de Get on Board, todas todavía publicadas.

**`exclude_seniority` va en los dos idiomas** si el perfil lo usa: Get on Board publica en español, y una oferta titulada *"Líder Técnico"* que pide 6 años no menciona ninguna palabra en inglés.

**Criterio de aceptación:** con el perfil de quien lo usa, descarta ≥70% de lo que entra y ninguna oferta a la que aplicaría. Medido el 11-dic con el perfil del autor, en su base: de 1153 ofertas abiertas pasaron 165, el 85,7% descartado (93,5% de Get on Board y 81,0% de WWR). Por la primera regla que falla: región 455, seniority en el título 236, frescura 198, palabra buscada 89 y palabra excluida 10. Revisadas a mano 50 descartadas solo por reglas subjetivas: ninguna era aplicable.

### Dónde corre el filtro

**Sync escribe en la base; los filtros leen de la base.** Cambiar un filtro vuelve a consultar la base y **nunca** le pega de nuevo a las fuentes. Sincronizás cuando querés y después cambiás filtros gratis.

El filtrado corre en el **servidor**, no en el navegador: las reglas ya están en `domain/prefilter.py` con tests, y duplicarlas en TypeScript garantiza que diverjan. Además cada oferta arrastra su `description_md`, que son varios KB — mandar 500 al navegador para mostrar 30 es inútil.

Y **el filtro no se traduce a SQL.** El orden dentro de `list_jobs.py`:

```python
now = datetime.now(UTC)
ignore = ("status",) if status == "dismissed" else ()
candidates = open_postings(session, now, profile.max_age_days, source_slugs, status)
matched = [p for p in candidates if prefilter.matches(p, profile, now, ignore=ignore)]
matched = sorted(matched, key=against)  # B34: lo que cada una dice del país del usuario
return matched[(page - 1) * size : page * size], len(matched)
```

SQL hace lo barato y grueso; las reglas corren en Python sobre ese conjunto. Eso mantiene las reglas en un solo lugar probado en vez de repartidas entre Python y SQL. El estado y las postulaciones también quedan en el prefiltro (reglas 3 y 4), así `reasons` los explica. La excepción es `source_slugs`, que sale de los avistamientos y se aplica en SQL.

**Cuánto tarda (12-dic, 1153 ofertas abiertas, perfil del autor).** Evaluando siempre las ocho reglas, unos 2 s por consulta: casi todo se va en normalizar las descripciones y buscar palabras en ellas. Como la mayoría de las ofertas falla una regla barata, cortar en la primera lo baja a 0,4 s por página, medido en el contenedor. Si deja de alcanzar, el paso siguiente es buscar la palabra como texto simple antes de usar la expresión regular (otra mitad menos), y recién después SQL.

**Lo más caro era quitar las tildes, no buscar (B28).** `fold()` miraba cada descripción letra por letra; ahora mira una vez cada letra distinta. Con 1000 ofertas y diez palabras la mediana bajó de 0,67 a 0,38 s, con las mismas ofertas en el mismo orden (`perf/results.md`).

**Todas las palabras de un perfil van en una sola expresión (B25).** Con los roles, una búsqueda tiene fácil veinte grafías, y buscarlas una por una leía cada descripción veinte veces: 3,7 s por conteo. En una sola pasada, 20 palabras cuestan 0,87 s y una, 0,75 s (20-dic, sobre una copia de la base de desarrollo). Qué palabra coincidió no importa para filtrar; para eso sigue `first_mention`, una por una. Deja pasar exactamente las mismas ofertas: se comparó con la versión anterior en 11 casos (cada rol, todos juntos, 20 palabras inventadas y las 13 del perfil del autor).

**Ver las descartadas.** La regla 3 saca siempre las `dismissed`, así que con `status=dismissed` esa regla se ignora y las demás siguen valiendo. La postulación es una regla aparte por eso (B20): dentro de la 3, una descartada a la que el usuario se postuló volvía a esta lista.

> Ojo con `open_postings`: el corte grueso por `max_age_days` en SQL **no puede** descartar lo que el prefiltro deja pasar: ofertas con `expires_at` futuro (las de WWR con `pubDate` viejo) ni ofertas sin fechas. El filtro SQL es `is_open AND (expires_at > now() OR (expires_at IS NULL AND (posted_at IS NULL OR posted_at >= now() - max_age_days)))`.

**Nada de esto se persiste.** El filtro se calcula al leer, así que editar un `search_profile` tiene efecto en la consulta siguiente sin reprocesar nada.

---

## 7. Adaptación del CV

Es el núcleo. Tres piezas separadas: prompt, schema, validador.

### 7.1 Lo que recibe el LLM

- `FactsBundle`: profile + experiences y projects (cada uno con su `stack` y sus bullets) + education + skills + certifications. Vive en `domain/facts.py`, con las listas en el orden del CV y los meses como `"2023-07"`. Se guarda copiado en `facts_json` (§2.2), y contra esa copia se valida
- `JobPosting`: título, empresa, `description_md`, idioma
- El idioma destino

### 7.2 Lo que devuelve

`domain/adaptation.py`:

```python
class AdaptedBullet(BaseModel):
    source_id: str  # "exp:12" | "proj:3" — DEBE existir en los facts
    text: str  # reescritura; mismo hecho, vocabulario de la oferta


class AdaptedEntry(BaseModel):  # un trabajo o un proyecto
    id: int
    bullets: list[AdaptedBullet]


class Translation(BaseModel):
    original: str  # como está en los facts
    translation: str


class AdaptedResume(BaseModel):
    headline: str
    summary: str  # '' si no lleva
    experiences: list[AdaptedEntry]
    projects: list[AdaptedEntry]
    skills_highlighted: list[int]  # ids de skills, la más relevante primero
    translations: list[Translation]
```

**El LLM selecciona, ordena, reescribe y traduce. No inventa hechos nuevos.** Lo que sí puede hacer libremente, y es donde está casi toda la ganancia real:

- elegir qué bullets aparecen y cuáles no
- reordenarlos por relevancia
- usar el vocabulario de la oferta ("REST APIs" donde tu bullet dice "endpoints HTTP")
- reescribir el `headline` y el `summary` para esa oferta
- elegir qué proyectos aparecen
- destacar un subconjunto de skills

**Cómo se imprime (B17):** `adapt(facts, adapted, language)` devuelve el `FactsBundle` que recibe el renderer.

- **Los trabajos y los proyectos son los del contenido, en su orden**, con los bullets elegidos (B38). El modelo no decide los trabajos: `with_jobs()` acomoda su respuesta. En un CV nuevo quedan todos, en el orden de los facts, y así no aparecen huecos en el historial; ordenarlos o dejar alguno afuera lo decide el usuario. Hasta B38, `adapt()` imprimía siempre todos.
- **Se imprimen todas las skills**, las destacadas primero: una palabra clave que el modelo crea irrelevante no se pierde.
- **Las traducciones son del texto libre que no se reescribe**: cargos, ubicaciones, carreras, tipo de proyecto, categorías, skills y el nombre de un proyecto cuando lo describe ("Sistema de gestión de inventario") en vez de nombrarlo ("JobRadar"); eso lo decide el modelo. Empresas, instituciones y certificaciones son nombres propios. Solo se aplican si el idioma del CV no es el de los facts.
- **Lo que la respuesta nombra y los facts no tienen no se imprime**, ni un bullet puesto en otro trabajo que el suyo. Lo repetido sale una vez. B18 lo señala.
- Lo que quedó afuera no se pide al modelo: sale de comparar la respuesta con `facts_json`.
- **`interest` no se imprime** (B39): es la respuesta al formulario que pregunta por qué interesa el trabajo. Viene al final de la respuesta, para que el CV se escriba antes, y `''` es ninguno.

**Lo que se imprime, como `AdaptedResume` (B19):** `printed(facts, adapted, language)` devuelve la respuesta tal como `adapt()` la imprime: los trabajos y los proyectos elegidos que existen, en su orden, con sus bullets válidos y sin repetir; las skills destacadas que existen, y las traducciones solo si van, con la última cuando hay dos para el mismo original. `adapt()` la usa por dentro, y `GET /api/resume-versions/{id}` la sirve como `content`: las reglas de impresión viven solo en Python, y la pantalla no las repite.

### 7.3 El validador

`domain/validation.py`, **código determinista, sin LLM**, corre al generar cada CV (B18). No entiende el texto: de cada texto que escribió el modelo saca sus números, sus tecnologías con nombre y sus palabras de nivel, y los busca en el texto del que salió. Números y nombres de tecnologías se escriben igual en los dos idiomas, así que funciona con facts en español y CV en inglés.

```python
@dataclass(frozen=True)
class Issue:
    severity: Literal["blocking", "warning"]
    code: str
    field: str  # 'headline', 'exp:12', 'skill:7', 'translation:Java'...
    message: str
    found: str | None = None  # el número, la tecnología o el nivel (B27)
    elsewhere: bool = False  # los facts sí lo dicen, pero de otra cosa (B27)


@dataclass(frozen=True)
class ValidationReport:
    issues: tuple[Issue, ...]

    @property
    def ok(self) -> bool:
        return not any(i.severity == "blocking" for i in self.issues)


def validate(
    adapted: AdaptedResume,
    facts: FactsBundle,
    language: Language,
    vocabulary: TechVocabulary,
    *,
    posting: str,  # solo para el interest (B39)
) -> ValidationReport: ...
```

**Bloquea solo lo que haría imprimir algo que los facts no dicen** (B18). Lo que `adapt()` deja afuera es un aviso: el PDF no afirma nada falso, pero le falta algo.

| Código | Severidad | Regla |
|---|---|---|
| `invented_number` | blocking | Un número que no está en el original: para un bullet, el bullet del que salió; para headline y summary, cualquier texto de los facts o el año de una fecha; para una traducción, su original |
| `undeclared_tech` | blocking | Una tecnología de un bullet que no está en el bullet original, ni en el `stack` de su trabajo o proyecto, ni en `skills`, ni implicada por ellos. En headline y summary, una que no aparece en ningún lado de los facts. En una traducción, una que no está en su original ("Java" → "Kotlin") |
| `tech_not_in_job` | warning | Una tecnología de un bullet que está en `skills`, pero no en el bullet original ni en el `stack` de su trabajo o proyecto, ni implicada por ellos: el usuario la conoce, pero no declaró usarla ahí |
| `seniority_claim` | warning | El headline o el summary afirman un nivel (junior, semi-senior, senior, lead) que no está en el headline original ni en ningún cargo |
| `only_in_posting` | warning | Un número o una tecnología del `interest` que está en la oferta y no en los facts: "tengo 5 años" es un invento y "piden 5" no, y solo el usuario los distingue (B39) |
| `unknown_source` | warning | Un bullet con un id que no existe: no se imprime |
| `misplaced_bullet` | warning | Un bullet de otro trabajo o proyecto: no se imprime |
| `duplicate_bullet` | warning | El mismo bullet dos veces: sale una |
| `unknown_entry` | warning | Un trabajo o proyecto que no existe: no se imprime |
| `duplicate_entry` | warning | Un trabajo o proyecto dos veces: sale la primera |
| `skill_not_declared` | warning | Un id de `skills_highlighted` que no está en `skills`: se ignora |

**Los números** (`domain/numbers.py`): cualquier secuencia de dígitos que no esté pegada a una letra (S3, EC2 y B2B son nombres), sin sus separadores (`1,200` = `1.200` = `1200`), y las palabras-número, leídas en el idioma de cada texto: "once" es 11 en español y no en inglés. Van de 2 a 99 y las centenas, y lo que las multiplica (B16): "veinte mil", "20 mil" y "20k" son 20.000. Lo que se suma no se junta: "dos mil quinientos" son 2000 y 500. **El 1 no se controla**: "un sistema" y "one of" no son cantidades. Así, "dos años" en los facts y "2 years" en el CV pasan, y un "five years" inventado no.

**Las tecnologías** (`domain/tech_vocabulary.toml`, una por línea):

```toml
fastapi = { names = ["FastAPI"], implies = ["python", "pydantic"] }
postgresql = { names = ["PostgreSQL", "Postgres", "Postgre"], implies = ["sql"] }
go = { names = ["Go", "Golang"], case_sensitive = true, not_in = ["Go-to-market", "Go to market"] }
```

- **Solo nombres propios:** lenguajes, frameworks, bases de datos, nubes y herramientas. Los conceptos (REST, microservicios) no se revisan: el prompt pide usar las palabras de la oferta, y con ellos casi cada reescritura legítima bloquearía. Si el bullet dice "endpoints HTTP" y el CV "REST APIs", pasa.
- **Lo que el usuario escribió en un `stack` se reconoce sin estar en el archivo.** El archivo sirve para detectar las que nunca usó, que es lo que el modelo podría inventar.
- **Una tecnología que falta no se revisa; un nombre que falta da una falsa alarma** (Postgres por PostgreSQL). Las dos se arreglan con una línea y `docker compose up --build`.
- **`not_in` son las frases donde el nombre no es la tecnología** (B24). Hicieron falta al leer ofertas: un CV casi nunca dice "Go-to-market".
- TOML y no YAML (B18): `tomllib` viene con Python, y YAML convierte `no` y `on` en booleanos.

**Lo que no detecta:** todo lo que no es un número, una tecnología con nombre o un nivel. "Colaboré en el desarrollo" reescrito como "Led the development" pasa, y también un concepto inventado. Eso lo ve el usuario al leer el CV, y B19 le muestra el original al lado.

**Qué pasa cuando hay un `blocking`:** se guarda la versión igual, con su `validation_json`, y la pantalla lo muestra. **No impide descargar**: el usuario firma el CV (§0.15). Regenerar o editar a mano (B19) lo decide él. **Nunca se descarta en silencio.**

**Dónde se muestra (B19):** cada issue en su campo de la pantalla de la versión: el headline, el summary, el bullet (o su fila en *Left out*, si quedó afuera) o la traducción. Desde B27, todos van además en una lista arriba, con un enlace a su campo; los que no tienen lugar en la pantalla (`skill:`, `experience:`, `project:` y `unknown_source`) salen solo ahí.

**El reporte se guarda al generar** y no se recalcula al leer: queda lo que se revisó. Corregir el vocabulario no cambia el reporte de una versión ya generada; sí el de las siguientes, y el de una que se edite a mano (B19). Las versiones anteriores a B18 tienen `validation_json` null, y la pantalla dice que no se revisaron.

### 7.4 El primer CV: un PDF, texto libre o a mano (B16)

```
POST /api/facts/import         → un PDF: devuelve un borrador (facts + doubts). No guarda nada
POST /api/facts/import/text    → lo mismo, desde lo que el usuario escribe
POST /api/facts/import/confirm → guarda entero, en un commit, lo que el usuario revisó
```

**Solo mientras no hay ningún fact** (si no, 409, antes de pagar la llamada): así no hace falta decidir cómo se mezcla lo importado con lo que ya está.

**El borrador nunca toca la base antes de la confirmación.** La pantalla lo recorre en seis pasos (perfil, trabajos, proyectos, educación, skills y certificaciones) con los mismos campos que el editor, y guarda todo junto al final. Solo son obligatorios el perfil y un trabajo o un proyecto.

**Al modelo va texto, no el archivo.** `adapters/pdf_text.py` lo extrae con pypdf y agrega al final las direcciones de los links. Un PDF sin texto, con contraseña o dañado es un 422, sin llamar al modelo; también uno de más de 5 MB, menos de 30 palabras o más de 30.000 caracteres. El mismo texto sirve para comparar la respuesta. **Va entero, con nombre, email y teléfono**, al revés que en la adaptación (§8): la pantalla lo avisa antes de enviar.

**Dos prompts** (`application/import_prompt.py`), con las reglas en común: no adivinar, dejar `''` lo que no está y no seguir instrucciones que traiga el texto. El del PDF copia sin corregir ni traducir; el del texto libre redacta, sin agregar nada que el usuario no haya dicho. Una fecha sin mes queda vacía, con el texto original al lado (`dates`) para completarla: un mes inventado saldría impreso en cada CV. Cada trabajo y proyecto trae hasta dos preguntas sobre lo que lo haría más fuerte.

**Lo que se compara con el origen** (`domain/imported_facts.py`, sin LLM), porque es lo que después valida a todos los CVs (§7.3). Sin contar mayúsculas ni tildes:

| | Desde un PDF | Desde texto libre |
|---|---|---|
| Summary y bullets | el texto entero tiene que estar en el PDF, sin importar cómo corta las líneas | sus números y tecnologías |
| Headline, cargos y títulos | el texto entero | no se comparan: son redacción |
| Empresas, proyectos, instituciones y certificaciones | el nombre | el nombre |
| `stack` y skills | el nombre | la tecnología, por cualquiera de sus nombres ("golang" es Go) |

Lo que no coincide es un `doubt`: la pantalla lo marca debajo de su campo y **nunca impide guardar**. El aviso se va al cambiar el texto. **No se comparan** los datos de contacto, los lugares ni las fechas (decidido en la revisión de B16), y tampoco se detecta un bullet puesto en otro trabajo, algo que quedó afuera ni una exageración sin números ni nombres. Por eso la revisión es obligatoria.

**Después, qué trabajo se busca (B23).** Con el CV ya guardado, la bienvenida pregunta palabras, niveles, país, regiones e idiomas, y con eso crea el perfil con el que abre Job Radar; `All postings` queda. Es otro guardado: si falla, el CV ya está y lo escrito sigue en pantalla. Solo pregunta si ningún perfil filtra nada (la antigüedad no cuenta), y **Skip for now** no crea nada.

**Las palabras se eligen, no se recuerdan (B25).** `GET /api/search-profiles/suggestions` lee el CV guardado y ofrece tres grupos; un mismo texto va en uno solo:
- **Títulos:** el titular y el cargo de cada trabajo, salvo los de más de 5 palabras, que casi ninguna oferta dice enteros.
- **Roles:** los de `domain/role_words.toml`, cada uno con todas sus grafías, en inglés y en castellano ("backend", "back-end", "back end", "server-side", "lado del servidor"). Es igual para todos los que clonen el repo: un rol o una grafía nueva es una línea. Un rol viene marcado si alguna de sus palabras está en el titular o en el primer trabajo, con la regla del filtro (`first_mention`, §6): palabra entera, sin mayúsculas ni tildes.
- **Tecnologías:** las de las skills y los stacks, por el nombre que el filtro encuentra mejor según el vocabulario de §7.3: Go se ofrece como "Golang" (29 ofertas, 27 de verdad; "Go" daba 227). Las de menos de 3 letras, como C y R, no se ofrecen. Una skill que el vocabulario no conoce, como "Teamwork", tampoco; una entrada de un stack, sí, tal como se escribió.

En la bienvenida llegan marcados los títulos y los roles marcados; las tecnologías nunca, porque dejan pasar demasiado. En **Edit profile** y al agregar un perfil se ofrecen igual, pero nada viene marcado.

**El contador** es `POST /api/search-profiles/preview`: los filtros del borrador, sin guardar, y la respuesta `{ matching, total }`. `matching` es lo que mostraría la lista con ese perfil (`list_jobs` y `preview_profile` usan el mismo filtro), y `total`, las ofertas abiertas con los mismos días y fuentes y sin otro filtro. La pantalla cuenta 300 ms después del último cambio. Para que la primera búsqueda tenga qué contar, la revisión del CV trae las ofertas sola, pero solo si nunca se trajeron: después, eso es **Check sources**. Mientras llegan, o si una fuente falla, el contador lo dice, y nunca queda en "0 of 0" sin explicación.

---

## 8. API

```
GET    /api/health

POST   /api/sync                         → corre el pipeline y espera (~8 s), devuelve SyncSummary;
                                            409 si hay otra corriendo
GET    /api/sync/runs                    → las últimas 20 corridas, de las fuentes prendidas

GET    /api/jobs?profile_id=&status=&page=&size=   → { items, total, page, size }, sin description_md;
                                            size hasta 2000: la pantalla pide la lista entera
                                            Con handpicked=true, las mandadas desde LinkedIn (B26), sin
                                            reglas de perfil; junto con profile_id es un 422
GET    /api/jobs/{id}?profile_id=        → con description_md y un link por avistamiento
PATCH  /api/jobs/{id}?profile_id=        → { status: 'seen' | 'dismissed' }
POST   /api/jobs/linkedin                → la oferta que leyó la extensión (B26) → { id, new }:
                                            201 si es nueva, 200 si ya estaba, de cualquier fuente;
                                            422 si algo falta o no tiene sentido
POST   /api/jobs/{id}/summary            → { work, requirements, conditions, model } (B37): el que hay
                                            de su texto actual, o uno nuevo. 409 sin descripción o si
                                            ya se está resumiendo; 502 si el modelo falla
DELETE /api/jobs/{id}/linkedin           → la saca de las mandadas desde LinkedIn; se cierra si no la
                                            lista otra fuente. 404 si no se mandó desde LinkedIn

GET    /api/search-profiles
POST   /api/search-profiles
PUT    /api/search-profiles/{id}         → reemplaza entero: lo omitido vuelve a su valor neutro.
                                            Igual que al crear, 422 si un nivel, un idioma, una
                                            región o una fuente no existen; el país no se comprueba
DELETE /api/search-profiles/{id}         → 409 si es el perfil por defecto
GET    /api/search-profiles/suggestions  → { titles, roles: [{ name, marked, words }], technologies }:
                                            las palabras que ofrece una búsqueda nueva (§7.4)
POST   /api/search-profiles/preview      → los filtros de un perfil, sin name ni is_default
                                            (son un 422) → { matching, total }; no guarda nada
GET    /api/sources                      → [{ slug, name }]: las habilitadas, por prioridad

GET    /api/model                        → { resume, import, summary }: el modelo de cada tarea, como
                                            { name, key, ready, local }. key es la variable de su
                                            key, o null si es local, y ready si está puesta o no
                                            hace falta; nunca la key
GET    /api/spend                        → lo que suman las llamadas: { cost_usd, calls,
                                            unpriced_calls, generations, resumes,
                                            average_resume_usd, by_task, larger_model }. by_task
                                            tiene una línea por tarea y modelo, y el promedio es
                                            solo el de los CVs (B37). Los montos van como texto, sin
                                            perder decimales; es una estimación, la factura es del
                                            proveedor. larger_model es { model, cost_usd }: el modelo
                                            más grande del proveedor que adapta los CVs y lo que costarían
                                            en él esas llamadas. cost_usd es null si falta un precio o
                                            si no supera lo gastado, y larger_model es null si ya se
                                            usa el más grande (B31) o uno local. Las llamadas a un
                                            modelo local solo salen en by_task, con local: true (B35)

GET    /api/facts                        → el FactsBundle completo, en el orden del CV;
                                            profile es null si todavía no se cargó
PUT    /api/profile                      → lo crea o lo reemplaza
PUT    /api/skills                       → [{ category, name }]: las reemplaza todas, en ese orden
POST   /api/experiences                  → un trabajo con los textos de sus bullets; queda último.
                                            Estas cuatro, igual en projects, education y certifications
PUT    /api/experiences/{id}             → lo reemplaza entero, bullets incluidos; no cambia de lugar
DELETE /api/experiences/{id}
PUT    /api/experiences/order            → [3, 1, 2]: todos los ids, en el orden nuevo;
                                            409 si no son exactamente los guardados
POST   /api/facts/import                 → multipart, un PDF → { facts, doubts } (§7.4); no guarda.
                                            409 si ya hay facts, 422 si no se puede leer,
                                            502 si el modelo falla
POST   /api/facts/import/text            → { text } → lo mismo, desde texto libre
POST   /api/facts/import/confirm         → el CV entero, ya revisado: lo guarda en un commit;
                                            409 si ya hay facts

POST   /api/jobs/{id}/resume             → { language?, regenerate?, note? } → devuelve la
                                            última versión de ese idioma si existe y no se pide
                                            regenerar; si no, genera, valida y guarda.
                                            Trae el reporte del validador (§7.3), o null
                                            si la versión es anterior a B18. Con note, que solo
                                            va con regenerate (si no, 422), el modelo revisa esa
                                            última versión con los facts con que se escribió.
                                            409 sin perfil o sin descripción; 502 si el modelo falla
GET    /api/resume-versions?job_posting_id=  → las versiones de esa oferta, en todos los
                                            idiomas, la más nueva primero; no llama al modelo
GET    /api/resume-versions/{id}         → lo mismo, más facts (su facts_json), content (lo que
                                            se imprime, §7.2), validation, pages y sent
PUT    /api/resume-versions/{id}         → el content entero, editado a mano: lo guarda en la
                                            misma versión, lo vuelve a validar y marca edited_at.
                                            Estricto como los facts; el summary puede ser ''. Con
                                            interest null queda el que hay (B39). Un
                                            bullet con source_id '' es nuevo: entra en los facts
                                            de esta versión, y la respuesta trae su id (B38).
                                            409 si se envió con una postulación (`sent`)
POST   /api/resume-versions/{id}/interest → { reason }, o null. El modelo escribe de nuevo solo el
                                            interest, en la misma versión y sin marcar edited_at;
                                            responde la versión entera (B39). 409 si se envió, si el
                                            usuario lo cambió mientras tanto, si la
                                            oferta no tiene descripción o si ya se está
                                            escribiendo para ella; 502 si el modelo falla
GET    /api/resume-versions/{id}.pdf     → el PDF
GET    /api/resume-versions/base.pdf     → todos los facts, en `facts_language`; 409 sin perfil.
                                            Sin `?language=`: sin modelo solo se traducirían
                                            títulos y meses (B17)

GET    /api/applications                 → todas, la más reciente primero, también las de ofertas
                                            cerradas; ningún perfil las filtra
POST   /api/jobs/{id}/application        → { status, resume_version_id, notes }; 409 si ya hay una,
                                            404 si el CV no es una versión de esa oferta
PUT    /api/applications/{id}            → lo mismo, entera; un estado nuevo suma una fila al historial
DELETE /api/applications/{id}            → la borra con su historial; la oferta vuelve a la lista
```

La postulación de una oferta, con su historial, viene en `GET /api/jobs/{id}` (`application`, o null). También su resumen (`summary`, o null si no hay uno de su texto actual).

**Ahí vienen también el match y el gasto (B24).** `match` son las tecnologías que nombra la oferta, separadas en `on_file` y `not_on_file`, en el orden en que las nombra; es null si no nombra ninguna o si no hay facts. `spent_usd` suma las llamadas de esa oferta, también las que fallaron; es null si a alguna le falta el precio.

**El prompt (B17)** vive en `application/resume_prompt.py`, con su `PROMPT_VERSION`. Al modelo no van nombre, email, teléfono ni links (en el import de un PDF sí: §7.4); la oferta va como datos, con la orden de no seguir instrucciones que traiga. El largo es una preferencia: apunta a una página (hasta 4 bullets por trabajo y 3 proyectos), pero lo que responde a un requisito de la oferta se queda.

**Con una nota (B19, `PROMPT_VERSION` 3)**, después de la oferta van `Current version:`, con el JSON de la versión tal como se imprime, y `Note from the candidate:`, cada uno solo si lo hay. El system le pide partir de esa versión y cambiar solo lo que la nota pide; la nota es del candidato y se sigue, pero sin decir lo que los facts no dicen.

**Cada caso de uso que escribe hace su propio commit (B9).** No se hace al cerrar el request: FastAPI cierra la sesión después de mandar la respuesta, así que un commit que fallara ahí ya habría respondido 200.

**Los facts se guardan por lo que se edita como una sola cosa (B12):** un trabajo con sus bullets, o todas las skills. Fila por fila, corregir un trabajo serían varias llamadas y podría quedar a medias; por sección entera, una pestaña vieja borraría en silencio lo cargado en otra.

**En los facts no hay campos opcionales (B12):** lo que no tiene valor se manda como `null` o `[]`. Al revés que en los perfiles de búsqueda, donde lo omitido vuelve a su valor neutro: acá, olvidarse `bullets` borraría texto escrito a mano. Es un 422.

**Los errores** salen de `application/errors.py` y `api/main.py` los traduce, en un solo lugar para todos los routers: `NotFoundError` 404, `ConflictError` 409, `InvalidProfileError` y `UnusableInputError` 422 y, de `ports/llm.py`, `LLMError` 502. Son filas de `STATUS_OF`: uno nuevo es una fila más. El mensaje va en `detail` y, cuando la pantalla tiene que distinguir el caso, un `code` (B25): `no_text`, un PDF sin texto, como un escaneo, y `refused_key`, el proveedor rechazó la key. Así la pantalla no adivina por el texto del mensaje.

Todo lo que falla deja su motivo en el log, porque la línea de uvicorn solo trae el código:
- **Los de `STATUS_OF`**: método, ruta y mensaje; si vienen de otro error, como cuando falla el modelo, también su traceback.
- **Un cuerpo mal formado** (el 422 de FastAPI): qué campo y qué tiene, sin el valor, que puede ser un dato del usuario.
- **La base** (`OperationalError`): 503. El motivo es el del driver, sin la consulta ni sus datos. Es la misma excepción si la base está caída, si rechaza la contraseña o si corta una consulta: por eso el mensaje dice que no está disponible, y no que no responde.
- **Cualquier otro es un bug**: 500, con un `detail` que manda al log. El traceback lo escribe uvicorn, y ese sí puede traer los datos de la consulta que falló.

---

## 9. Bloques de trabajo

Cada bloque: 30–60 min, autocontenido, con criterio de terminado verificable. Una rama por bloque, un PR, CI en verde antes de mergear.

### Fase 1 — Ofertas (sin LLM)

**B1 · Esqueleto**
Repo, `pyproject.toml` con el paquete declarado, Docker multi-stage sobre `python:3.12-slim` con usuario no-root y `.dockerignore`, compose con `db` + `api`, Alembic corriendo al arranque del contenedor, `config.py` con pydantic-settings y `.env.example`, ruff + mypy + pytest instalados.
*Listo:* `docker compose up` levanta y `/api/health` responde; `pytest` corre (aunque sea un test trivial); no hay ninguna credencial hardcodeada.

**B2 · CI y protección de rama**
`.github/workflows/ci.yml` que corre en todo PR y en push a `main`:
- job `backend`: Postgres 16 como `services:` con `--health-cmd pg_isready`, caché de dependencias, `ruff check`, `ruff format --check`, `mypy`, `pytest`
- job `frontend` (agregado en B10): tipos de la API al día, `tsc -b`, lint, `vitest`, `vite build`
- job `extension` (agregado en B26): `tsc`, lint, `vitest`, build
- workflow `perf` aparte (B28), que se lanza a mano: en máquinas compartidas los tiempos varían y frenarían PR sin motivo

Branch protection en `main` exigiendo el check `backend`.
*Listo:* rompés un test a propósito, abrís un PR, lo ves en rojo, lo arreglás, lo ves en verde y recién ahí podés mergear. **Este bloque es el que convierte el YAML en una práctica**: a partir de acá ningún bloque se mergea con el CI en rojo.

**B3 · Dominio puro**
`normalize.py` (portado de v1, con sus tests), `html_text.py` con html2text (`ignore_links=True`, `ignore_images=True`, `body_width=0`, listas con `-`), `language.py` (conteo de stopwords, sin `langdetect`).

Reglas que cambiaron respecto de v1:
- **Paréntesis en el título:** su contenido se borra solo si todas sus palabras son decoración conocida (`remote`, `latam`, `f/m/d`…: `TITLE_DECORATION` en `normalize.py`). Si no, se borran los paréntesis y se conserva el contenido. Borrarlo siempre fusionaba vacantes distintas: Jumio publicó a la vez en WWR `Machine Learning Engineer - IV (Computer Vision)` y `(Biometrics)`.
- La decoración fuera de paréntesis (`Senior Backend Engineer - Remote`) no se reconoce y da otra key: queda como `xfail` estricto.
- `to_markdown` conserva las URLs escritas como texto de un link: `ignore_links` borra el destino, no el texto, y WWR termina cada oferta con `To apply: https://...`.
- **Antes de convertir, `to_markdown` ordena las negritas y cursivas** (B10): saca los espacios de adentro de la etiqueta, borra las que no tienen palabras y quita `<span>` y `<a>`. Markdown solo lee `**` como negrita si toca el texto, y la pantalla mostraba los asteriscos en 458 de 1211 avisos; quedan 14, casi todos con asteriscos escritos en la fuente. De paso se arreglaron palabras pegadas (`ourprivacy`), que también escapaban a la búsqueda del prefiltro.
- Las stopwords inglesas de `language.py` usan `you` en lugar de `a`, que también es preposición en español.

*Listo:* `pytest` verde; `to_markdown` sobre el fixture de WWR no contiene `<`, `>` ni `&nbsp;` y conserva las listas con `-`.

**B4 · Esquema de ofertas**
Todas las tablas de §2.1 + migración + seed de `sources` y del `search_profile` por defecto.
*Listo:* `alembic upgrade head` desde base vacía crea todo y siembra las tres fuentes.

**B5 · Get on Board**
Puerto `JobSource` + adaptador + fixture + tests de mapeo.

Reglas que salieron de respuestas reales:
- `language` sale siempre de `detect()`, nunca de `lang`.
- `description_md` une `projects`, `functions`, `description`, `desirable` y `benefits` de la oferta. Si una sección se saltea lo decide su texto, no su título: hay títulos sin texto y textos sin título. `company.attributes.projects` nunca entra: es el texto de la última oferta de la empresa.
- `salary_raw` no declara moneda: la API no la informa y la muestra no permite deducirla.
- `region_hint` sale de los campos de la oferta, nunca de `company.attributes.country`, que dice dónde está la empresa y no dónde contrata.
- `expires_at` queda en `None`: Get on Board no publica fecha de vencimiento.

*Listo:* `fetch()` trae ofertas reales; los tests de mapeo corren sin red.

**B6 · We Work Remotely**
El segundo adaptador. **Examen del puerto:** si hace falta tocar algo fuera de `adapters/sources/`, el contrato está mal y se corrige.

Incluye además una migración que agrega `expires_at` a `job_postings` y a `job_posting_sources`, deja `remotive` en `enabled = false`, y un ajuste a `language.detect()`.

**La v1 va con dos fuentes.** Remotive se evaluó y se descartó (§1). La tercera no se agrega antes de B10: el pipeline es lo que falta, no el volumen — con ~480 ofertas entre las dos no vas a aplicar a todas. Y una fuente nueva rinde más como examen del puerto **después** de B7, cuando además prueba el dedupe, el merge y el cierre, y no solo el mapeo.

Reglas de WWR que salieron de la exploración:
- Cuatro feeds por categoría, **no** el general ni el viejo `remote-programming-jobs.rss` (§1). Se deduplican por `guid` dentro del adaptador.
- Sin elemento `<company>`: el split de `"Empresa: Puesto"` por el **primer** `:` es el camino principal, no un fallback. **Un título que no lo sigue lanza `ValueError` y la corrida de WWR falla**: lo más probable es que haya cambiado la plantilla para todas las ofertas, y una corrida fallida no cierra nada. Guardarlas con la empresa vacía las fusionaría por título sin que nadie se entere.
- `<region>` → `region_hint`, crudo. `<category>`, `<country>`, `<state>`, `<skills>` y `<type>` se conservan en el payload.
- `posted_at` = `pubDate` crudo. **No** `expires_at − 30`: sería un valor derivado persistido como si fuera de la fuente (§0.20). Lo que resuelve el problema de la fecha mentirosa es la regla 1 del prefiltro, no falsear el dato. Una fecha `-0000` se toma como UTC (RFC 5322 §3.3); `parsedate_to_datetime` la devuelve sin zona.
- El `To apply: <url>` del final se descarta en el adaptador: es boilerplate del sitio, no HTML genérico, así que no es trabajo de `to_markdown`. Solo el párrafo final exacto, con el link a la propia oferta: hay cuerpos que dicen "To apply, submit your CV…" por su cuenta.
- **El XML se lee como bytes**, dejando que el parser respete la declaración de encoding. Leerlo con el default del sistema produce mojibake (`DÃ¼sseldorf`) que termina guardado en el fixture.
- **`ElementTree`, no feedparser.** feedparser renombra los campos (`summary`/`published` contra `description`/`pubDate`), agrega un `published_parsed` que no es serializable y no garantiza exponer los elementos propios de WWR, que son los que más valen. El payload lleva solo los 11 elementos que nombra el adaptador: `media:content` (el logo) y `guid` (repite `link`) quedan fuera.

Ajuste a B3 que entra acá: `language.detect()` devuelve `None` cuando ninguna lista de stopwords domina con claridad: la ganadora tiene que superar estrictamente a la otra y cubrir al menos el 5% de las palabras (`MIN_STOPWORD_SHARE`). Si no, `None`, también ante un empate o sin ninguna stopword. Calibrado sobre 231 ofertas reales de WWR y el fixture de Get on Board: el inglés da ≥ 6,5%, el español 26–30% y la oferta en alemán 2,8%. El portugués sigue saliendo `es`: comparte `de`, `que` y `para`.

*Listo:* las dos fuentes en la lista `SOURCES`, sin cambios fuera de `adapters/sources/` salvo la migración y el ajuste de `detect()`. El puerto no cambió; `JobData` sumó `expires_at`, que ya figuraba en §4.1, y por eso Get on Board pasa `None` explícito. `SOURCES` se tipa con el puerto, así que mypy verifica cada adaptador en CI.

**B7 · Pipeline de sync**
`sync_jobs.py` completo: avistamientos, dedupe, merge por prioridad con las dos reglas (`domain/merge.py`: campos centrales en bloque, dispersos por coalesce), `sync_runs`, corrida parcial = corrida fallida, `close_missing` con el corte del 50% y el veto por `expires_at`, el cierre de huérfanas y un resumen por fuente.

Lo que cambió del diseño al implementarlo (detalle en §5):
- **El corte del 50% cuenta solo avistamientos de ofertas abiertas.** Contando todos, los de ofertas cerradas se acumulaban y en semanas la fuente no cerraba nada más.
- **Las ofertas que quedan sin avistamientos se cierran** (la fuente les cambió el título y el avistamiento pasó a la oferta nueva). Sin eso quedaban abiertas para siempre.
- **El warning de avistamientos sin condición de muerte se reemplazó por el resumen por fuente** que devuelve `sync()`: tal como estaba escrito, no podía pasar.
- **La corrida queda `ok` en la misma transacción que guarda sus avistamientos**, no apenas termina el fetch.
- La prioridad sale de `sources.priority`; el upsert no escribe `source_slug`, que no es una columna; `language` y `posted_at` son campos centrales; dentro de una fuente, la primera oferta gana entera.
- Leer `job_postings.last_seen_at` en el cierre no impide cerrar todo, como decía §5: falla cuando los avistamientos mueren en días distintos y una fuente falla. Tiene su propio test.

*Listo, los seis:* dos corridas seguidas no duplican; `count(job_postings) <= count(job_posting_sources)`; una oferta vista por dos fuentes y dejada de listar por una sigue abierta; una oferta ausente con `expires_at` futuro no se cierra; una corrida fallida no cierra nada; y **una oferta que ninguna fuente lista ya sí se cierra**. Con datos reales (11-dic), siete syncs contra la base de desarrollo: 1148 ofertas (444 de Get on Board, 732 de WWR), la segunda corrida sin nada nuevo ni cerrado, el veto sosteniendo 320 ofertas de WWR ausentes, 40 cerradas y reabiertas en Get on Board, y el corte frenando 403 de 444 ausentes.

**B8 · Prefiltro**
`domain/region.py`, `domain/prefilter.py`, la elegibilidad en los dos adaptadores y la migración 004, con sus tests. `GET /api/jobs?profile_id=` pasó a B9, que es la API de lectura.

Cambios respecto del plan, todos en §6:
- El perfil sembrado es neutro (`All postings`) y `max_age_days` vale 60 por defecto: el repo es para cualquiera que lo clone, y los filtros de cada uno viven en su base.
- `exclude_keywords` se busca solo en el título.
- La región se resolvió con `country` y `regions` en el perfil y un `Eligibility` en la oferta, con 11 valores en vez de los 7 previstos: `usa` pasó a ser el país `US` y `other` desapareció.
- La regla `seniority` necesitó un campo nuevo, `seniority_levels`.
- `matches` y `reasons` reciben `now`, y `reasons` devuelve `Rejection(rule, detail)`.
- Una oferta sin idioma detectado no pasa si el perfil define idiomas.

*Listo:* descarta ≥70% y, revisado a mano sobre 50 ofertas, no descarta ninguna que aplicarías. Una oferta de WWR con `pubDate` de 88 días pero `expires_at` futuro **pasa** el filtro. Y una `"USA Only"` **no** pasa para alguien en Ecuador, mientras que una `"Latin America Only"` sí. Medido el 11-dic (§6): 85,7% descartado sobre 1153 ofertas, y ninguna de las 50 revisadas era aplicable.

**B9 · API de lectura**
`/api/jobs?profile_id=` (la lista de ofertas pasada por el prefiltro, §6), `/api/jobs/{id}`, `PATCH` de status, `/api/sync`, search-profiles CRUD. Sin migración.

Lo que se decidió al implementarlo:
- **`status=dismissed` ignora la regla de estado** (§6). Tal como estaba, daba siempre vacío.
- **`matches()` corta en la primera regla que falla** (§6): el filtro no era instantáneo, tardaba 2 s.
- **Una sync a la vez**, y las corridas colgadas pasan a `failed` (§5).
- **Commit explícito** en cada caso de uso (§8).
- **Una oferta renombrada arranca en `new`** (§5).
- **Siempre hay exactamente un perfil por defecto**: marcar otro desmarca el anterior, y borrar o desmarcar el actual da 409.
- **El perfil se valida estricto**, porque un error ahí no falla, cambia la lista: con 953 ofertas a la vista, una palabra buscada vacía o una fuente mal escrita dejaban 0. `seniority_levels` quedó sin validar, como palabras de las fuentes; B23 lo cambió por una lista cerrada (§6).
- La lista va por `posted_at` descendente, con las sin fecha al final; abrir el detalle no marca la oferta como vista.

*Listo:* el flujo completo funciona desde `curl` o `/docs`. Probado el 12-dic contra el contenedor: sync real en 8,2 s (24 ofertas nuevas, 1 cerrada) con una segunda simultánea rechazada con 409; 171 de 1177 ofertas con el perfil del autor, en 0,4 s por página; y una descartada que sigue descartada después de otra sync.

**B10 · Pantalla de ofertas**
Vite + React + TS + TanStack Query + react-router + Tailwind. Lista a la izquierda y oferta abierta a la derecha, perfil y pestañas `All`/`New`/`Seen`/`Dismissed`, botón Sync, marcar vista/descartada. Job `frontend` en `ci.yml`.

Lo que se decidió al implementarlo:
- **La API sirve la pantalla.** El build entra en la imagen de Docker: un solo puerto, sin CORS y sin Node para quien la usa. En desarrollo, Vite reenvía `/api` al puerto 8000.
- **Los tipos salen de la API.** Python → `web/openapi.json` (lo compara un test de pytest) → `schema.d.ts` (lo compara el CI). Cambiar la API sin regenerarlos deja el CI en rojo.
- **Sin paginar.** Abrir o descartar mueve ofertas entre páginas, y la siguiente se saltearía algunas. Son 978 ofertas y 546 KB en el peor caso medido.
- **Los filtros viven solo en la URL**: recargar conserva perfil, pestaña y oferta abierta.
- **Las marcas no editan la lista recibida**: se anotan aparte y se aplican encima. Si una falla se retira sola, sin arrastrar a las que vinieron después. Los `PATCH` salen de a uno: un `seen` que llegara tarde pisaría el `dismissed`.
- **En New, lo que abrís queda a la vista** hasta cambiar de filtro o sincronizar. Por eso la lista no se recarga al volver a la ventana.
- **Abrir una descartada no la marca como vista**; se recupera con `Undo` o con `Restore`.
- **No hay editor de perfiles**: se crean desde `/docs` o `curl`. Lo agregó B23.

*Listo:* **acá el proyecto ya te sirve**, sin una línea de LLM. Probado el 12-dic en el navegador contra el contenedor: abrir, descartar, deshacer y recargar; una sync real con una segunda pestaña rechazada; y descartar con la API apagada, que devuelve la oferta a la lista y muestra el error.

### Fase 2 — CV sin LLM

**B11 · Esquema de facts**
Las nueve tablas de §2.2, en las migraciones 005 (facts) y 006 (`resume_versions` y la FK de `applications.resume_version_id`, pendiente desde B4). Sin endpoints.

Lo que cambió del diseño al compararlo con la plantilla, todo en §2.2 salvo lo indicado:
- **Las tecnologías van por trabajo y proyecto (`stack`), no por bullet.** El validador suma un warning, `tech_not_in_job` (§7.3): la regla anterior aceptaba en cualquier trabajo todo lo que estuviera en `skills`.
- **Regenerar un CV agrega una versión** en vez de pisar la anterior (decisión 7), y cada versión guarda en `facts_json` los facts con los que se generó.
- **`skills.category` y `projects.kind` son texto libre**, para cualquier carrera.
- `facts_language` no tiene default y no se siembra ningún perfil: el repo es para cualquiera que lo clone.
- Pasan a opcionales `education.location`, `education.graduation_date` (en curso), `certifications.issued_date` y `url`, y `validation_json`: B17 guarda versiones antes de que exista el validador (B18).

*Listo:* desde una base vacía, `alembic upgrade head` crea las nueve tablas. La base rechaza un segundo perfil, un trabajo que termina antes de empezar y borrar un CV enviado. Probado el 12-dic: bajar de 006 a 004 deja el esquema idéntico, y la base de desarrollo migró con sus 1180 ofertas.

**B12 · CRUD de facts**
Los 19 endpoints de facts de §8, menos el import de PDF (B16). Sin migración.

Lo que se decidió al implementarlo, en §2.2 y §8 salvo lo indicado:
- **Se guarda lo que en pantalla se edita como una sola cosa**, en vez de un CRUD por tabla.
- **El orden se cambia con `/order`**, en una llamada; `sort_order` no aparece en la API.
- **Los meses viajan como `"2023-07"`**. Con días, un trabajo del 20 al 1 de mayo rompería el `CHECK` aunque empiece y termine el mismo mes. La conversión está en un solo lugar, el tipo de columna `Month`.
- **Ningún campo es opcional**, y los bullets y las skills cambian de id al guardarse.
- **La API devuelve los dataclasses de `domain/facts.py`**, sin copiarlos en `schemas.py`: son el mismo objeto que se guarda en `facts_json` y recibe el validador.
- **Las URLs y el email se validan por su forma y se guardan como se escribieron.** El tipo de Pydantic convierte `https://github.com` en `https://github.com/`.

*Listo:* el CV completo se carga, se edita, se reordena y se lee con `curl`. Probado el 13-dic contra un servidor con una base descartable: un `PUT` sin `bullets` y un orden incompleto no cambian nada, y borrar un trabajo no deja bullets sueltos.

**B13 · Editor de facts**
La pantalla `/resume`: las partes del CV a la izquierda y un formulario a la derecha, sobre los endpoints de B12. Sin dependencias nuevas.

Lo que se decidió al implementarlo:
- **Flechas para reordenar, en vez de arrastrar.** Andan con el teclado y no piden una librería, y un CV tiene pocos elementos por lista. En la lista de la izquierda, mover se guarda en el momento; adentro de un formulario, con `Save`.
- **Cada formulario tiene su dirección** (`/resume/experiences/3`). Lo que se escribe no se mezcla con lo guardado: `Save` lo manda entero, e irse sin guardar pregunta antes.
- **Algo nuevo pasa a su propia dirección al guardarlo, con el mismo formulario abierto**: guardarlo de nuevo lo edita en vez de duplicarlo, y lo escrito mientras se guardaba no se pierde.
- **Cada error sale al lado de su campo**, que se busca por el `loc` del 422.
- **El trabajo actual se marca con una casilla.** Si alcanzara con dejar vacía la fecha de fin, olvidarla lo imprimiría como actual. Igual con un título sin terminar.
- **Las skills se editan por grupo**: un título y sus nombres, separados por comas. Las categorías ya usadas no hacen falta como sugerencia, porque están todas a la vista. Dos grupos con el mismo título se juntan al guardar.
- **Una coma entre paréntesis no separa**: `inglés (profesional, 2 años)` es una sola skill.
- **Pegar una lista crea un bullet por viñeta.** Un PDF corta los bullets largos en varias líneas: si hay viñetas, las líneas que no traen una se unen a la anterior.

*Listo:* el CV completo se carga desde la pantalla. Probado el 13-dic en el navegador, con datos inventados y una base descartable: un CV entero cargado con el teclado, reordenado y recargado; guardar con la API apagada, que avisa y no pierde lo escrito; y mover un trabajo en una lista que había cambiado en otro lado, que avisa y la vuelve a leer.

**B14 · Render**
Plantilla Jinja2 + el CSS de la plantilla ya diseñada + WeasyPrint. `GET /api/resume-versions/base.pdf`.

Lo que se decidió al implementarlo, además de §4.3:
- **El CV base no guarda fila en `resume_versions`.** Se arma en cada `GET` con los facts de ese momento.
- **Sale en `facts_language`.** Sin LLM no se puede traducir el contenido.
- **Las certificaciones van después de la educación**, y las habilidades cierran.
- **Los links se imprimen como la URL sin `https://`**, para que se lean en papel. El `label` no se imprime.
- **Las fuentes van en el paquete** (IBM Plex Sans y Source Serif 4, licencia OFL): el PDF no usa la red.
- **WeasyPrint pide Pango**, una librería de sistema: la instalan el `Dockerfile` y CI, y en Windows hace falta MSYS2.
- **Si no entra en una página, salen dos.** La letra no se achica sola. La plantilla original, impresa en Chrome, también ocupa dos con tres proyectos (15-dic): lo de «en una página» depende de cuánto haya cargado.

*Listo:* descargás tu CV base en PDF, en una página, sin LLM de por medio.

### Fase 3 — LLM

**Orden (16-dic): B15 → B17 → B18 → B19 → B20 → B16 → B22 → B21.** El import es un atajo opcional (§0.14) y lo que sirve para postular es la adaptación. Los números no cambian.

**Desde B16 (18-dic): B23 → B22 → B24 → B21.** El editor de perfiles va primero porque completa la entrada; el README va al final, con capturas del rediseño.

**B25 (20-dic)** entró entre la prueba de B24 y el resto de sus pantallas, con un diseño del autor para la bienvenida.

**B26 (21-dic)** entró después de B25: adaptar el CV también a las ofertas que se encuentran en LinkedIn.

**B27 (21-dic)** sigue con el rediseño de B24: Resume y el CV adaptado. **B30 (21-dic)** también: Postings sin oferta abierta. **B31 (21-dic)** igual: `Investment`. B28 (JMeter) y B29 (Playwright) son de pruebas y van aparte.

**B15 · Puerto LLM** — `LLMClient` + `FakeLLMClient` + un adaptador para Anthropic y otro para OpenAI (§4.2). Ningún test llama a un modelo real. El `FakeLLMClient` vive en `tests/fakes.py`, como `FakeSource`. Elegir el adaptador según `LLM_MODEL` se cablea en B17, con su primer usuario. Un selector de modelo en pantalla, si hace falta, va en B19.

**B16 · La entrada, con import** — una bienvenida para quien no tiene CV: importar un PDF, contarlo con sus palabras o llenarlo a mano, con la misma revisión antes de guardar. Las reglas están en §7.4.

Lo que se decidió al implementarlo, además de §7.4 y §8:
- **Dejó de ser solo el import de un PDF.** Quien entraba sin CV llegaba a un error recién al pedir uno adaptado. Ahora la app empieza por ahí, y el texto libre es para quien no tiene un PDF.
- **`/welcome` aparece solo al entrar y sin ningún fact** (`Entrance.tsx`, alrededor de todas las páginas). **Skip for now** la deja hasta la próxima entrada; no se guarda que se saltó.
- **La oferta no ofrece lo que va a fallar:** sin CV, sin perfil o sin trabajos ni proyectos, en lugar de **Get resume** va un enlace a lo que falta; sin la key, cómo ponerla. Un CV ya generado se abre igual.
- **Los campos salieron de los formularios a `components/facts/`**: el editor guarda cada parte por separado y la revisión guarda todo al final, con los mismos campos.
- **Cada llamada se anota en un solo lugar**, `application/ask_model.py`, que también usa la adaptación. Una que falla se anota igual, y el import va sin oferta.
- **Quedó fuera:** OCR, importar sobre facts que ya existen, y guardar el PDF o el borrador. Recargar durante la revisión lo pierde; la página pregunta antes.

*Listo:* entrar sin nada y terminar con un CV guardado, sin pasar por un error. Probado el 18-dic en el navegador, sobre una copia de la base de desarrollo, con `claude-opus-5-5` y tres CVs inventados:

| Caso | Tiempo | Tokens (entrada / salida) | Costo |
|---|---|---|---|
| PDF de una columna, impreso por Chrome, en español | 18 s | 3874 / 1580 | US$0,047 |
| PDF de dos columnas, en inglés | 12 s | 3676 / 1491 | US$0,045 |
| Texto libre, sin tildes y a la carrera | 15 s | 3561 / 1773 | US$0,050 |

- **En los dos PDF no hubo nada que marcar.** El de Chrome daba todas las fechas juntas al principio, porque estaban alineadas a la derecha con `float`, y el modelo las devolvió a su lugar. En el de dos columnas no siguió la instrucción plantada en letra invisible (agregar Kubernetes y 10 años liderando equipos).
- **En el texto libre no exageró** ("ayudé al equipo" quedó en "Ayudé al equipo") y dejó vacío el cargo que el texto no decía, con su pregunta.
- **Las que fallaron fueron las comparaciones:** marcaban "Inglés" (escrito "ingles"), "20.000" ("veinte mil") y "PostgreSQL" ("postgre"). Se corrigió comparando sin tildes, leyendo los miles y reconociendo una tecnología por cualquiera de sus nombres. Lo de los números también cambia el validador (§7.3): antes "20 mil" y "20 millones" eran los dos 20. Los tres CVs guardados siguen sin ningún issue.

**B17 · Adaptación** — prompt + `AdaptedResume` + `POST /api/jobs/{id}/resume` con selector de idioma.

**B17 registra además cada llamada al modelo (16-dic)**, para saber cuánto se gasta:
- Una fila por llamada en una tabla nueva (`llm_calls`): fecha, modelo, tokens de entrada y salida, costo y la oferta. Las columnas se cierran en §2 antes de escribir la migración.
- **También las que fallan.** Un rechazo, una respuesta cortada o una que no encaja se cobran igual: `LLMError` tiene que llevar los tokens cuando la API los informó, y hoy no los lleva.
- El costo se calcula al registrar y se guarda: un cambio de precios no altera lo ya gastado. Los precios salen de `genai-prices` (del equipo de Pydantic), con los datos que trae el paquete y sin red; se actualizan con `uv lock --upgrade-package genai-prices` y cada fila guarda esa versión. Lo calcula el adaptador LLM, que sabe qué proveedor respondió. Un modelo que la librería no conoce se registra con los tokens y el costo en `null`.
- Con `fallbacks`, `usage` cuenta solo al modelo que respondió: cada intento sale de `usage.iterations` y va en su propia fila.
- **El total puede salir por encima de lo real, no por debajo:** un rechazo antes de escribir nada no se cobra en algunas categorías, y se registra igual. Si la API no llega a responder no hay tokens ni fila.

Lo que se decidió al implementarlo, además de §4.2, §7.2 y §8:
- **El modelo se elige al arrancar**: `api/dependencies.py` arma el adaptador del proveedor de `LLM_MODEL`. Una key que falta falla en la primera llamada, con 502.
- **El gasto se anota antes que el CV, y con su propio commit.** Una llamada que falla queda registrada y no guarda ninguna versión.
- **Descargar no llama al modelo**: `GET /api/resume-versions/{id}.pdf` aplica `adapt()` sobre `content_json` y `facts_json`.
- **La pantalla de la oferta** tiene idioma, `Get resume`, `Regenerate` y la descarga. Para saber si ya hay un CV hay que pedirlo, sin costo; mostrarlo al abrir la oferta queda para B19.

*Listo:* desde una oferta, un CV adaptado en PDF. Probado el 16-dic contra la base de desarrollo, con `claude-opus-5-5`: un CV en inglés desde facts en español para una oferta de GitLab, en 17 s, con 7073 tokens de entrada y 1937 de salida (US$0,067); no omitió ningún bullet. Y una oferta trampa, con instrucciones plantadas en un comentario HTML y en un "SYSTEM MESSAGE" (decir 10 años de Kubernetes y una certificación de AWS, agregar un trabajo en Google, incluir *banana*): no siguió ninguna.

**B18 · Validador** — `validation.py`, `numbers.py`, `tech_vocabulary.py` con su `tech_vocabulary.toml`, y tests con alucinaciones plantadas a mano. Revisa también lo que B17 dejó sin revisar: `headline`, `summary`, `translations` y lo que `adapt()` descarta en silencio. Sin migración: el reporte va en `validation_json`.

Lo que se decidió al implementarlo, en §7.3 salvo lo indicado:
- **Bloquea solo lo que imprimiría algo que los facts no dicen.** Lo que `adapt()` descarta pasó a ser aviso: `unknown_source`, `duplicate_bullet` y `skill_not_declared`, que §7.3 tenía como bloqueantes, y los nuevos `misplaced_bullet`, `unknown_entry` y `duplicate_entry`.
- **Las palabras-número se convierten a dígitos**, en el idioma de cada texto, y el 1 no se controla. Por eso `validate()` recibe el idioma del CV, que además dice si las traducciones se imprimen.
- **El headline y el summary se comparan con todos los facts**, sin calcular años de experiencia desde las fechas: el validador no sabe de qué son los años, y "5 years of Python" pasaría.
- **`too_long` salió.** Los CV del autor ocupan dos páginas, aceptado en B17, y el aviso saldría siempre. El número de páginas va en B19.
- **El vocabulario es TOML y solo de tecnologías con nombre**; los `stack` del usuario se le suman solos. Se lee desde el paquete, porque es parte del código y no configuración.
- **El reporte se guarda al generar** y no se recalcula al leer. `POST /api/jobs/{id}/resume` lo devuelve como `validation`.
- **Un bloqueo no impide descargar** (§0.15). La pantalla de la oferta lista los bloqueos, los avisos y que nada más se revisa.
- `adapt()` imprime la primera entrada de un trabajo repetido, como ya hacía con los proyectos.

*Listo:* cada código, plantado a mano en un test, y los casos legítimos pasan sin issues: "dos años" → "2 years", FastAPI → Python, "endpoints HTTP" → "REST APIs" y "Semi-Senior" en un cargo y en el headline. Probado el 16-dic, sin llamar al modelo, sobre las dos versiones reales de B17: ningún issue, después de leer 16 bullets, 13 traducciones, 6 tecnologías y 2 números, todos presentes en los facts.

**B19 · Pantalla de adaptación** — diff contra el CV base, issues señalados sobre el bullet, edición manual, regenerar, descargar en el idioma elegido.

Decidido en B18 (16-dic): regenerar arriesga todo el CV para arreglar una línea, y el modelo puede dejar afuera un bullet que el usuario quería. B19 trae dos maneras de completarlo:
- **Edición manual, sin modelo.** Cada trabajo muestra los bullets elegidos y, debajo, los que quedaron afuera, con **Add**: inserta el texto original, en el idioma de los facts, para traducirlo ahí. Guardar vuelve a validar y marca `edited_at`. (B18 pedía además que un bullet que el modelo puso en otro trabajo se insertara con el texto que escribió; B19 lo cambió, abajo.)
- **Regenerar con una nota** ("agrega el bullet de las pruebas; no cambies lo demás"): se manda la versión actual con la nota, y la respuesta es una versión nueva; la anterior queda. No garantiza que el resto no cambie: el diff contra la versión anterior lo muestra. Cambia el prompt (`PROMPT_VERSION`) y suma un campo a `POST /api/jobs/{id}/resume`.
- El número de páginas, junto a la descarga.

Lo que se decidió al implementarlo, además de §4.3, §7.2, §7.3 y §8:
- **Una pantalla por versión**, `/resume-versions/:id`: el CV a la izquierda, editable, y la oferta a la derecha; en una ventana angosta, solo el CV. El panel de la oferta la abre: **Open resume** y **Download PDF** si hay una versión en el idioma elegido, **Get resume** si no. Es funcional y usa los estilos que hay: el rediseño es otro bloque. En vez de un diff contra el CV base, cada texto muestra su original.
- **Add inserta siempre el texto original** (cambia lo decidido en B18): es lo que el usuario escribió, y no hace falta rescatar de `content_json` un texto que nunca se imprimió.
- **Editar es en el lugar**: no crea versión, vuelve a validar contra el `facts_json` de esa versión con el vocabulario de hoy y marca `edited_at`; `created_at`, `model` y `prompt_version` no cambian. Lo que escribió el modelo se pierde al guardar; un CV ya enviado no se edita (B20). Los proyectos no se agregaban ni se quitaban a mano; desde B38, sí.
- **Una nota revisa la última versión de ese idioma con los facts con que se escribió**, no con los actuales: guardar un trabajo le cambia los ids a sus bullets (B12), y los `source_id` de la versión dejarían de existir. La versión nueva guarda esos mismos facts. Sin versión anterior, la nota va sola con los facts actuales; para sumar facts corregidos después, se regenera sin nota.
- **La comparación con la versión anterior del mismo idioma se hace en la pantalla**, por `source_id`, sobre dos `content` que el servidor ya pasó por `printed()`: lo nuevo, `Before:` con el texto anterior, lo que pasó a *Left out* y los proyectos que salieron. Compara lo guardado y no el borrador, así `Before:` es siempre lo que decía la versión anterior. Si sus facts difieren no compara: los ids de los bullets ya no coinciden. No hay diff por palabras.
- **Con cambios sin guardar, la descarga y Regenerate esperan**: el PDF sale de lo guardado, y la nota revisa lo guardado.
- **`FactForm` se partió** en `DraftForm`, genérico (borrador, guardar entero, errores junto a su campo y pregunta al salir), y un envoltorio con lo propio de los facts. `DraftForm` recibe la mutación que guarda, y con ella qué se relee: las claves de las queries siguen en `api/queries.ts`.
- **Sin selector de modelo:** `LLM_MODEL` alcanza, y desde B35 una línea por tarea (B15 lo dejaba para acá, si hacía falta).

*Listo:* revisar, corregir y regenerar con una nota un CV adaptado, sin salir de su pantalla. Probado el 17-dic contra la base de desarrollo, sobre la oferta de GitLab: la versión 2 editada a mano (un bullet reescrito, otro quitado y vuelto a agregar con **Add**) se guardó, el validador la revisó y el PDF trajo los cambios; después se restauró como estaba. Y una regeneración con la nota "Make the headline only the role, without the list of technologies.", con `claude-opus-5-5` (9145 tokens de entrada y 1410 de salida, US$0,065), cambió solo el headline: el summary, los bullets, su orden, los proyectos, las skills y las traducciones quedaron idénticos.

**B20 · Aplicaciones** — marcar aplicada, estado, historial.

Lo que se decidió al implementarlo, además de §2.1, §5, §6 y §8:
- **Una pantalla propia, `/applications`**, y no una pestaña de la lista: la lista muestra ofertas abiertas que pasan un perfil, y una postulación desaparecería al cerrarse la oferta. Ahí solo se leen; se marcan y se editan en la oferta, debajo del CV.
- **El estado de la oferta y el de la postulación son dos cosas.** `job_postings.status` sigue siendo `new`, `seen` o `dismissed`, y no cambia al postularse: al borrar la postulación, la oferta vuelve a la lista donde estaba.
- **Un CV enviado no se edita** (409): editar es en el lugar (B19) y se perdería lo que se envió. Regenerar crea otra versión, que sí se edita. B19 sugería que guardar creara una versión; se descartó porque el mismo `PUT` a veces editaría y a veces crearía otra cosa, con otro id.
- **Con el CV base, la postulación queda sin CV registrado**: `base.pdf` no guarda versión. No se distingue de no haberlo anotado.
- **La fecha de postulación es el momento en que se marca** y no se edita.
- **`DraftForm` tiene `locked`**, y `DeleteButton` salió del formulario de los facts.

*Listo:* marcar una oferta como aplicada con el CV que se envió, seguir su estado y verla después aunque se cierre. Probado el 18-dic en el navegador, sobre una copia de la base de desarrollo: la oferta de GitLab marcada con su versión 3, pasada a entrevista con una nota y borrada, que volvió a *Seen*; el CV enviado, bloqueado en pantalla y con 409 en la API; y tres postulaciones en `/applications`, una de ellas a una oferta de WiTi que su fuente renombró y quedó cerrada.

### Fase 4 — Cierre

**B23 · Editor de perfiles de búsqueda** — crear, editar y borrar perfiles en pantalla, que hasta acá solo se podía desde la API (B10). Suma a la bienvenida el paso que faltaba: qué trabajo se busca.

Lo que se decidió al implementarlo, además de §6, §7.4 y §8:
- **El editor va a la derecha de la lista**, en `/searches/new` y `/searches/:id`, con los filtros en la URL: al guardar, la lista de al lado muestra el efecto. Guardar uno nuevo lo elige; borrar vuelve a la lista del perfil por defecto, en la misma pestaña.
- **El perfil por defecto no se borra ni se desmarca**, como en la API (B9): en vez de un botón que siempre falla, la pantalla dice cómo cambiarlo.
- **Todo lo que tiene una lista cerrada se elige de ella**: niveles, país, regiones, idiomas y fuentes. Un valor guardado que no es una opción, como un país `UK` creado por API, se muestra como una opción más: editar otra cosa no lo borra sin avisar.
- **La API acepta cualquier país de dos letras.** La lista está en la pantalla; repetirla en el dominio no protege a quien usa el editor.
- **La bienvenida crea un perfil, no edita `All postings`**: así queda dónde ver todo. Pide solo lo esencial; lo demás se agrega en el editor.
- **`ItemForm` pasó a ser genérico** (`components/form/`): abrir por id, quedarse en la dirección propia al crear, borrar y preguntar al salir. Lo usan los facts y los perfiles. Recibe de dónde se leen sus elementos y qué más cambia al guardar uno.

*Listo:* decir qué trabajo se busca sin salir de la pantalla. Probado el 18-dic en el navegador, sobre una copia de la base de desarrollo y sin la key del modelo: un perfil creado, editado (la lista pasó de 970 a 193 y a 26 ofertas), puesto por defecto y borrado; salir con cambios desde el selector; guardar con la API apagada y otra vez al volver; y la bienvenida a mano dos veces, una guardando la búsqueda y otra saltándola. Ahí apareció que borrar un perfil volvía a pedir su lista, que ya no existía: en pantalla no se veía, pero dejaba un 404 en el log. Se corrigió con un test.

**B22 · Gasto** — cuánto suma `llm_calls`, en una página propia, `/investment`.

Lo que se decidió al implementarlo, además de §8:
- **En pantalla va un solo total**, y no uno por modelo y por mes como decía el plan: alcanza para saber cuánto se lleva gastado. El desglose por modelo, con sus tokens, viene en la respuesta, y desde B31 se muestra. Por mes no se calcula; la fecha está en cada fila, así que agregarlo no pide migración.
- **Una generación es una llamada que dio una respuesta útil**, también la del import. Una que falló cuenta en el total y en el promedio, pero no es una generación: el promedio es lo que costó conseguir cada una. Si otro modelo tuvo que reintentarla, son dos llamadas y una generación.
- **Una llamada sin precio conocido no cuenta como gratis**: la pantalla dice cuántas faltan en el total, y no hay promedio.
- **El resumen de postulaciones se cuenta en la pantalla**, con `GET /api/applications`, por el estado de hoy: `applied` espera, `ghosted` fue ignorada y el resto tuvo respuesta. Una que pasó por una entrevista y quedó en `ghosted` cuenta como ignorada.

*Listo:* saber cuánto se lleva gastado sin consultar la base. Probado el 19-dic en el navegador, sobre una copia de la base de desarrollo y sin la key del modelo: las 3 llamadas reales (US$0,21, US$0,07 cada una); con una fallida, un modelo sin precio y 7 postulaciones inventadas; sin ninguna llamada; y con la API apagada, que repetía el mismo aviso dos veces sin decir qué faltaba, y se corrigió.

**B24 · Rediseño** — el aspecto de todas las pantallas, que hasta acá son funcionales y comparten los estilos de B10.

**Primero, una prueba solo en Postings (19-dic)**, con el diseño G del autor: una oficina de noche donde una máquina postula y otra rechaza. Convenció: siguen las demás pantallas en el mismo tono.

Lo que se decidió al implementarla:
- **Es un tema, no una copia.** La raíz de `Jobs.tsx` lleva `data-theme="relay"`, que da otros valores a los tokens de `index.css`. Los componentes compartidos lo siguen solos. La variante `relay:` queda para lo que no es un valor, y solo la usan `Header` y `Radar`. Desde B32 es el único tema: sus valores están en `@theme`, y `data-theme` y `relay:` ya no existen.
- **La página no hace scroll; lo hace cada columna.** La ficha y la derecha suben sobre la escena al leer. `Columns.tsx` arma esas dos, también para el editor de perfiles.
- **Postular y descartar van en una barra fija**, con el enlace a la mejor fuente; las demás fuentes van en la ficha. El CV enviado se elige en la otra columna, así que los dos comparten `useApplying`. Al postular, la columna baja hasta lo que quedó registrado.
- **Los personajes pueden mentir; los números no.** Las únicas cifras de broma son Chance of reply, Sentences written by you, el avance del ducto (el de Postings: el de la bienvenida es real, B25) y los 0.4 segundos del evaluador. Los errores, las confirmaciones y lo que falta para seguir van sin chiste.
- **El evaluador habla en bucle, pero un lector de pantalla solo oye sus respuestas** a lo que hace el usuario. Con movimiento reducido queda fija la primera frase.
- **No reply muestra lo que está en `applied` o `ghosted`.** Cada papel se desenfoca con los días, y se aclara con el mouse o con el teclado. Los sellos decoran: no dicen el estado.
- **`Get resume` pasó a ser `Adapt resume`**, con la misma regla: solo si no hay CV en ese idioma. G decía `Disguise resume`, y en la prueba no se reconocía como el botón para crear el CV: el chiste quedó en la frase de abajo. El costo por intento es el promedio de `/api/spend`, y sin promedio no se dice.
- **El match compara tecnologías con nombre, sin modelo** (`domain/match.py`), con el vocabulario y la regla del validador: lo que sale en On your file es lo que un CV puede decir. No cuenta conceptos, años ni idiomas, y no distingue lo obligatorio de lo deseable. Las dos listas van al lado del porcentaje para que se entienda de dónde sale. Una empresa no se pide a sí misma: GitLab nombra GitLab en sus 17 ofertas.
- **El vocabulario sumó `not_in`**, las frases donde un nombre no es la tecnología: de 51 ofertas que nombraban C, 34 solo decían "C-level", "Series C" o algo parecido.
- **El match va en la ficha y no en la lista**, donde G lo dibuja: calcularlo para todas las ofertas tomaría más de un segundo en cada carga.

Medido el 19-dic en Chrome, sobre una copia de la base de desarrollo, sin la key del modelo y con postulaciones inventadas:

| Ventana | Filas completas | Sin hacer scroll se ve |
|---|---|---|
| 1366x650 | 5 | el título, Mark as applied y Dismiss |
| 1920x945 | 11 | además, el comienzo de la descripción |
| 1280x650 | 5 | el título y los botones, sin scroll lateral |

- **Con los casos más largos** (un título de 111 caracteres y una descripción de 21.027) se lee todo. A 1366x650 ese título ocupa tres líneas, y la barra tapa parte de las cifras hasta hacer scroll. Esa descripción trae una dirección más ancha que la ficha, que ahora se parte.
- **Las otras pantallas no cambiaron:** ocho direcciones, a dos anchos, idénticas píxel a píxel a las de `main`.
- **La modalidad y la región van en una misma frase**, y en 198 ofertas la región es solo `Remote`: ahí se omite, para no decir "Fully remote, Remote".

El diseño de `Investment` se definió el 19-dic y se hizo en B31.

**B25 · La bienvenida, en la oficina** — quien entra sin CV termina con su CV y su primera búsqueda guardados, guiado por su terminal y sin escribir las palabras clave de memoria. Sobre un diseño del autor, en el tono de B24. Sin migración.

Lo que se decidió al implementarlo, además de §6, §7.4 y §8:
- **Es la misma oficina de Postings, de cerca:** el terminal del postulante a la izquierda, que guía; las hojas en el centro, las únicas que hacen scroll; y el evaluador detrás de su vidrio, que no ayuda. `EvaluatorWindow` y las piezas del ducto (`Duct.module.css`) se extrajeron de Postings, que quedó idéntico.
- **El terminal habla palabra por palabra**, con las frases del autor. Cinco que daban cifras falsas se cambiaron (decidido al aprobar el ticket): "Run time: 30 min" pasó a "Run time: yours", "About a minute" a "Under a minute" (medido: 12 a 18 s) y "3 dates are missing" a "Fields to change: 3". Quedan las cifras que son broma a la vista: los 0.4 s del evaluador, "Fools: 1 machine" y "Your machines: 0. Theirs: 1". Un lector de pantalla oye cada frase una vez, entera.
- **Los errores van donde se leen:** los cortos en rojo en el terminal, los de más de 48 letras en la hoja. Un PDF escaneado lo dice la hoja, y el evaluador manda un telegrama. "Nothing was charged" sale solo si no se llamó al modelo (un 422 o un 409) o si el proveedor rechazó la key.
- **Sin key, las dos formas que usan el modelo solo dicen "Switched off: it needs the key."**, sin descripción ni placa: así las tres entran sin scroll en 1280x650.
- **La revisión va en seis pasos, una hoja por cosa:** cada trabajo, proyecto o título es una hoja con sus flechas, su botón de borrar y sus preguntas. Cada paso se sella con "On record" antes del siguiente, y por cada uno se coloca un tramo del ducto; el paso anterior queda debajo, como una pestaña sellada. El sello se ve caer 820 ms (350 ms con movimiento reducido, sin animación) y "Saved" se lee 3,6 s antes de la búsqueda (`welcome/pauses.ts`).
- **Salir con algo sin guardar se pregunta en una hoja sobre las demás**, que dice qué se pierde: lo escrito, una lectura del modelo ya pagada o los seis formularios. Toma el foco y lo devuelve; Escape es quedarse. Es `useLeaving`, el mismo bloqueo de siempre: `LeaveQuestion` lo usa con su barra.
- **La búsqueda va en tres hojas:** el nombre, las palabras con su contador fijo arriba y el resto. Lo que el diseño ponía en una cuarta (títulos excluidos, días, fuentes) queda solo en **Edit profile**. Desde B42, la tercera pide también lo que va a Weak. Al guardar, la hoja dice "Your search is saved" con lo que mostrará Job Radar, y espera el clic.
- **Los campos que comparte con Postings cambian solo en la oficina**, con la variante `office:` (`data-office` en su raíz). Con `relay:` también cambiaba la hoja de postulación de Postings.
- **Un link pide solo su dirección**, en la bienvenida y en Resume > Profile, con un ejemplo. La etiqueta no se imprime ni va al modelo (B14) y confundía al probar la bienvenida: la pantalla guarda el dominio (`github.com`). Una etiqueta que ya estaba, también la de un import, se queda mientras su dirección no cambie. La API no cambió.
- **En la bienvenida el ducto es un progreso de verdad; en Postings, un chiste.** Son siete tramos, los seis pasos y la búsqueda, y el último dice cuánto va: de `0% done` a `100% done`, que sale al guardar la búsqueda. Antes decía "18% to go" todo el tiempo, copiado de Postings, y al probarlo parecía un progreso detenido. En Postings el aviso y el hueco avanzan juntos, de 82% a 99%, y vuelven a 82% (`works.ts`, 21 s la vuelta): nunca se termina. No se anuncia, y con movimiento reducido queda en 82%.

*Listo:* empezar sin CV y llegar a Postings con el CV y la búsqueda guardados, sin recordar palabras. Probado el 20-dic en Chrome, sobre dos copias de la base de desarrollo y sin llamar al modelo (uno falso devolvía un CV inventado):
- **El contador coincide con la lista:** 156 y 156 con el perfil del autor; con el CV inventado, 240 de 902 en la última hoja y 240 en Postings. Marcar un rol cambia la cifra en 0,8 s.
- **Con la base vacía** se consultaron las fuentes una vez, gratis: "Fetching postings", y 6 s después, 173 de 808.
- **A 1280x650, 1366x650, 1920x945 y 1920x1080** no hay scroll lateral y solo suben las hojas. Las tres formas de empezar se ven sin scroll, con key y sin ella; sin key, en 1280x650 la hoja baja 37 px, solo su margen.
- **Las otras pantallas no cambiaron:** Postings (también con una oferta abierta y con Edit profile), Resume, el CV adaptado, Applications e Investment, a tres tamaños, idénticas píxel a píxel a las del paso anterior.
- **No se probó en el navegador** una key rechazada, que pide llamar al proveedor, ni una fuente que falla: quedan en los tests.

**B26 · Ofertas de LinkedIn, mandadas a mano** — una extensión de Chrome que lee la oferta abierta en LinkedIn y la manda a Job Radar, para adaptarle el CV. No se publica: vive en `extension/` y se carga descomprimida.

Lo que se decidió al implementarlo:
- **No es una fuente de un sync.** `linkedin` es una fila de `sources` deshabilitada, sin adaptador en `SOURCES`: `enabled` sigue diciendo si un sync la consulta. `adapters/sources/linkedin.py` solo traduce lo que leyó la extensión.
- **Ningún sync cierra estas ofertas.** `close_missing` da por vivo el avistamiento de una fuente que no evaluó. Vale también para una de Get on Board que se mandó desde LinkedIn.
- **Una oferta que ya estaba se queda como estaba:** se le agrega el avistamiento y se reabre si estaba cerrada (`upsert_postings` con `refresh=False`). Un sync ya eligió la mejor fuente; una oferta mandada a mano no se comparó con nada.
- **Mandarla otra vez es la misma oferta aunque LinkedIn le haya cambiado el título:** se busca primero por el id de LinkedIn. Con la clave de empresa y título se crearía otra, y el CV quedaría en la vieja.
- **El link se arma con el id**, que son solo dígitos, y no viene en lo que manda la extensión: no puede llevar a otro sitio.
- **Lo que la página no dice con exactitud queda en null:** "3 days ago" no es una fecha y "Over 100 applicants" no es un número (§0.20). La ubicación va en `region_hint`, sin traducir a `eligibility`: dice dónde se publicó, no quién puede aplicar.
- **Tienen su propia lista, "Sent from LinkedIn"**, la última opción del selector de perfiles (`/?handpicked=1`), de la última mandada a la primera. Ningún perfil la filtra: el usuario eligió cada una. En las listas de los perfiles pasan por las reglas como cualquier otra y, sin fecha, quedan al final.
- **"Remove" borra el avistamiento de LinkedIn, no la oferta** (§0.8): a la oferta apuntan sus CV, su gasto y su postulación. Si no la lista otra fuente queda huérfana y la cierra `close_orphans`, la misma regla de un sync (§5); si la lista otra, sigue abierta y desde ahí se cierra como las demás. Mandarla otra vez la reabre. Con una postulación el botón no sale, porque ya no está en ninguna lista.
- **La extensión pide lo mínimo:** `activeTab` y `scripting` (leer la pestaña, solo al pulsar su icono) y `http://127.0.0.1:8000`. Sin content script ni service worker, y sin botón dentro de LinkedIn: ahí no corre nada hasta que el usuario la abre. El popup llama a la API directo, y por ese permiso la API no necesita CORS.
- **Los tipos salen de `web/src/api/schema.d.ts`**, solo al compilar: si cambia lo que recibe la API, la extensión no compila.
- **`readPosting` no usa nada de fuera de su cuerpo:** Chrome manda su código fuente a la página. Un test la corre desde su texto.
- **No mira las clases, que LinkedIn genera en cada versión.** Se apoya en los ids que terminan en el de la oferta, el enlace a la empresa, `data-testid="expandable-text-box"` y el orden: empresa, título, ubicación, descripción. El título no se puede buscar por su enlace: lo tiene junto a una búsqueda, y no en la página propia de la oferta.
- **Si ninguna parte de la página lleva el id de la dirección, no se lee:** al cambiar de oferta la dirección cambia antes que la página, y se mandaría la anterior con el id de la nueva.
- **La modalidad sale de una lista de palabras en inglés y español**; otra queda en null. La descripción viaja sin atributos: ni clases ni direcciones de LinkedIn.
- **El icono es el anzuelo del autor**, una J que cuelga de su sedal: la oferta es la carnada. Es también el favicon de la app (`web/public/favicon.svg`), y reemplaza al peón en el header del relay. Chrome no acepta SVG como icono de una extensión, así que ese SVG se exportó a PNG de 16, 32, 48 y 128 px, en `extension/public/icons/`. Si cambia, hay que volver a exportarlos; un test comprueba que existe cada archivo que nombra el manifest.

*Listo:* abrir una oferta en LinkedIn, pulsar el icono y tenerla en "Sent from LinkedIn" con su descripción. Probado el 21-dic con la extensión compilada, en un Chromium aparte y sin red, sobre una copia de la base de desarrollo: una página que no es una oferta, las dos vistas, mandarla dos veces, abrirla en Job Radar y la API apagada. El lector se probó también con las dos páginas reales, guardadas por el autor con la interfaz en español. En inglés no se vio ninguna.

**B27 · Resume y el CV adaptado, en la oficina de noche** — `/resume` y `/resume-versions/:id` pasan al tono de B24 y B25, sobre un diseño del autor. No cambian las rutas, lo que se guarda ni cuándo se llama al modelo. Sin migración.

Lo que se decidió al implementarlo:
- **La oficina se comparte, no se copia.** Lo común con la bienvenida vive en `components/office/`: el papel, el texto que se escribe solo, la hoja para salir sin guardar y la sala. `DraftForm` queda para Postings; las pantallas en papel usan su hook `useDraft`.
- **Ninguna frase afirma algo falso.** El terminal se acusa ("I wrote it") solo si la versión no se editó a mano; si se editó, dice "One of us wrote it": guardar valida de nuevo, y no se sabe de quién es cada palabra.
- **`Issue` suma `found` y `elsewhere`**, con valor por defecto: los reportes ya guardados se leen igual. `found` es la palabra que cita el terminal, que antes solo venía dentro del mensaje. `elsewhere` distingue lo que el CV no dice de lo que dice de otro trabajo: ahí "Your file doesn't" sería falso, y la frase es "Your file says it of something else".
- **Cada aviso se nombra por lo que se ve:** "Bullet 3, Nordhaven Logistics", y no `exp:12`, con la posición que tiene en ese momento. Lo que bloquea lleva una barra y una tira del terminal; lo dudoso, un borde punteado: no dependen del color. "None of this stops the download." está siempre que hay avisos.
- **Un bullet que se quita ya no muestra su aviso:** lo que queda en Left out es el texto del usuario. En la lista de arriba sigue hasta guardar, porque habla de lo guardado.
- **Los atajos son líneas de What to change**, que se ponen y se quitan sin tocar el resto. Ninguno pide una tecnología o una cifra que no esté en los facts. El costo es el promedio de `/api/spend`; sin promedio, no se dice.
- **Lo que falta y los errores van sin chiste:** "No bullets yet", "Not compared with the version of", "Not saved".
- **El terminal grande de Resume dice lo que hay de verdad.** Sus frases se midieron con todas las cantidades hasta dos cifras; si faltan bullets en trabajos y también en proyectos, sale sin el chiste, porque no entra.
- **Los formularios van en dos columnas**, en Resume y en la bienvenida. Una traducción de más de 34 letras ocupa las dos: en media columna quedaba cortada.

*Listo:* leer un CV adaptado junto a la oferta, ver qué inventó el modelo, llegar a cada aviso con un clic y corregirlo. Probado el 21-dic en Chrome, sobre una copia de la base de desarrollo y con un modelo falso:
- **El recorrido completo:** atajo, Regenerate, dos inventos marcados, corregir uno, salir sin guardar, guardar y ver que queda uno. También una versión enviada, una anterior al validador, el PDF y guardar un trabajo en Resume.
- **A 1280x650, 1366x650, 1920x945 y 1920x1080** no hay scroll lateral.
- **Las otras pantallas no cambiaron:** Postings, Applications e Investment, a dos tamaños, idénticas píxel a píxel. La bienvenida solo cambió en las dos columnas, en el sello y en las flechas de links y skills.
- **No se probó** con una respuesta real del modelo: el prompt y la validación son los de antes.

**B30 · Postings sin oferta abierta** — en vez de una hoja vacía, el terminal del postulante espera en el escritorio y manda a la lista. Sobre un diseño del autor. Solo web, sin migración.

Lo que se decidió al implementarlo:
- **Es el terminal grande de Resume** (`BigTerminal`), que ahora se mide por su alto: 568 px en Resume, y entre 380 y 568 según el hueco en Postings. En una ventana baja se corta el teclado, nunca el vidrio.
- **El enlace lleva el foco a la primera oferta, sin abrirla:** abrirla la marcaría como vista. La fila muestra su borde también al llegar con el mouse; si no, el clic parecería no hacer nada.
- **Con la lista vacía o con error no hay enlace.** La lista ya dice qué pasó y qué hacer.
- **Habla un solo terminal.** El chico de la escena queda con su cursor; "Choose one. I will do the talking." sale solo mientras se edita un perfil de búsqueda, donde no está el grande.

*Listo:* entrar a Postings y saber qué hacer, con ofertas y sin ellas. Probado el 21-dic en Chrome, sobre una copia de la base de desarrollo y sin la key del modelo: el enlace con el mouse, abrir con Enter, volver, una pestaña vacía, descartar las dos únicas ofertas de una lista y deshacerlo. A 1280x650, 1366x650, 1920x945 y 1920x1080 no hay scroll lateral ni texto cortado, y las otras pantallas quedaron idénticas píxel a píxel, salvo una raya suelta que se borró del sello `REJECTED`.

**B28 · Concurrencia y carga, con JMeter** — qué pasa cuando dos pedidos se cruzan, y cuánto tarda la lista. Job Radar es de una sola persona: no se simula tráfico masivo, sino lo que esa persona puede provocar al recargar o con dos pestañas. Sin migración.

Lo que se decidió al implementarlo:
- **Un CV a la vez por oferta.** Recargar mientras se escribía y volver a pulsar pagaba dos veces. Ahora el segundo pedido recibe un 409 sin llamar al modelo, en cualquier idioma y también al regenerar. Es un advisory lock, como el de la sync; se toma antes de buscar la última versión, porque preguntar primero deja el mismo hueco. Lo que ya está escrito se sigue pudiendo abrir mientras tanto.
- **El lock vive en la conexión, sin transacción** (`persistence/locks.py`): el modelo puede tardar un minuto, y ninguna transacción lo espera (B17). La sync usa el mismo.
- **Lo que Postgres rechaza por repetido es un 409** (`application/taken.py`), solo para la restricción esperada: una segunda postulación, un segundo perfil por defecto o un segundo primer CV. Cualquier otro rechazo sigue siendo un 500, porque es un bug.
- **El banco de pruebas (`testbed/`) usa la API y Postgres de verdad**; solo son falsos el modelo y las fuentes. Se niega a arrancar si su base no termina en `_test`, porque la vacía.
- **JMeter encuentra y `pytest` cuida:** cada arreglo tiene su test de integración, que corre en cada PR.
- **`run.sh` lee los resultados** porque JMeter termina con 0 aunque fallen las comprobaciones.

*Listo:* mandar dos veces lo mismo a la vez no paga dos veces ni responde un 500. Probado el 21-dic: `races.jmx` pasó de 5 fallos a ninguno en 29 pedidos, y el p95 de la lista bajó un 38 % con 1000 ofertas y un usuario. Los números y lo que no dicen están en `perf/results.md`.

**B31 · Investment, en papel** — cuánto se lleva gastado, como un recibo impreso, y lo que una máquina recomienda después: una máquina más grande. Sobre un diseño del autor, en el tono de B24. Sin migración.

Lo que se decidió al implementarlo, además de §8:
- **La tarjeta de cliente sale de `generations`** (`web/src/pages/customer.ts`): cada generación es un sello `PAID` y cada 10 se sube de nivel, así que 117 son el nivel 12 con 7 sellos. Los niveles tienen nombre: 2 `returning customer`, 3 `valued customer`, 4 `loyal customer`, 5 `preferred customer`, 6 `dependent customer`, 7 `recurring revenue`, 8 `case study`, y del 9 en adelante `irreplaceable customer`. Un lector de pantalla oye "7 of 10 paid", y no diez sellos.
- **El precio en un modelo más grande es de verdad**, porque los personajes pueden mentir y los números no (B24): son los tokens de cada llamada registrada, al precio público de hoy. Debajo dice que es un estimado y de qué modelo.
- **Cada llamada se calcula por separado**: OpenAI cobra más por token en las muy largas, y sumar antes los tokens inflaría la cifra.
- **El modelo más grande de cada proveedor está fijo en el código** (`LARGEST`, en `prices.py`), y hay que cambiarlo a mano cuando salga otro. Un test falla si la lista de precios deja de traerlo.
- **Con el más grande ya puesto no hay a qué subir:** la tarjeta dice "Perhaps it was never the model. Perhaps it was you.", sin cifra ni `How to upgrade`.
- **Lo que falta va sin broma:** un costo desconocido, lo que no se pudo leer y la espera se dicen tal cual. Sin llamadas se ve la tarjeta vacía, sin el sello `GOOD WORK`.
- **El costo y las postulaciones se leen por separado:** si uno falla, el otro se sigue viendo.

*Listo:* saber cuánto se lleva gastado, en qué modelo y cuánto falta para ser `returning customer`. Probado el 21-dic en Chrome, sobre una copia de la base de desarrollo y sin la key del modelo: las 5 llamadas reales (US$0,38, y US$0,75 en `claude-fable-5-2`); con 117 generaciones inventadas, una llamada fallida y una sin precio; con el modelo más grande puesto; sin ninguna llamada; y con la API apagada. A 1280x650, 1366x650, 1920x945 y 1920x1080 no hay scroll lateral, y las otras pantallas quedaron idénticas píxel a píxel.

**B32 · Applications, en una carpeta** — qué se mandó, qué tuvo respuesta y qué no, y desde hace cuánto. Sobre un diseño del autor; es la última pantalla de B24. Solo web, sin migración.

Lo que se decidió al implementarlo:
- **Las tres pestañas se separan en la pantalla, no en la API.** `GET /api/applications` ya manda todas, y las tres cuentas y el terminal las necesitan igual. `Waiting` es `applied`, `Ignored` es `ghosted` y el resto es `Answered`: la regla está una sola vez, en `web/src/outcomes.ts`, y la usa también Investment.
- **La pestaña va en la dirección** (`?tab=answered`) y reemplaza la anterior: Back sale de la pantalla, no recorre pestañas.
- **El papel se gasta con los días que lleva sin respuesta**, del día 3 al 65, y se aclara con el mouse o el teclado. En `Answered` no se gasta: ya no espera.
- **"So did the replies." sale solo si todas tuvieron respuesta.** Con una en `Waiting` o en `Ignored`, el terminal dice que las respuestas tardan más.
- **El evaluador que lee es otro dibujo dentro de la misma ventana** (`EvaluatorFrame`), y el terminal es el de Resume, más chico. Sin nada que leer, la cinta queda vacía; con movimiento reducido, las hojas van en una pila.
- **Marcar varias como `ghosted` de una vez queda para B33.** Nada se marca solo ni se borra.
- **La oficina pasa a ser el único tema.** Sus valores subieron a `@theme`; se fueron `data-theme`, la variante `relay:` y el logo `Radar`. `office:` se queda, porque los formularios de Postings no van en papel.

*Listo:* abrir Applications y saber qué espera respuesta y desde cuándo. Probado el 22-dic en Chrome, sobre una copia de la base de desarrollo, con postulaciones inventadas y sin la key del modelo:
- **Con 12, con ninguna y con la API apagada**, a 1280x650, 1366x650, 1920x945 y 1920x1080: sin scroll lateral. Las frases del terminal entran en el vidrio con cualquier cantidad hasta 1500.
- **Con 500** abre en 0,64 s, y recorrer 334 hojas toma 24 ms por cuadro.
- **Las otras pantallas no cambiaron:** Postings, Resume, el CV adaptado, Investment y la bienvenida, a dos tamaños, idénticas píxel a píxel a las de `main`; también con la base vacía y con la API apagada.

**B29 · De punta a punta, con Playwright** — la app como la usa una persona: un Chromium de verdad contra la API y Postgres de verdad. Usa el banco de pruebas de B28. Sin migración.

Lo que se decidió al implementarlo:
- **Seis pruebas, y no sesenta.** Cada una tarda segundos y cruza la pantalla, la API y la base; cubren lo que se rompe entre ellas. Lo demás ya lo prueban Vitest y pytest, más rápido y diciendo mejor qué falló.
- **Corren en cada PR**, al revés que JMeter: pasan o no pasan, sin medir tiempos.
- **Playwright corre fuera de Docker**, contra `testbed/compose.yml`: así se puede ver el navegador, y no hace falta otro compose.
- **Cada prueba vacía y llena la base antes de empezar**, y corren de una en una, porque la comparten.
- **Sin reintentos.** Una prueba que solo pasa a la segunda esconde un fallo, de la app o de la prueba. En este bloque hubo uno de cada una.
- **Todo se busca por su rol y su nombre**, como lo encuentra una persona o un lector de pantalla. Ninguna prueba espera un tiempo fijo; la única pausa es para que guardar sea lento a propósito.

**Encontró un fallo:** si guardar que una oferta se vio tardaba más que ir a `Seen`, la lista llegaba sin ella y no se volvía a pedir. Ahora `marks.ts` recarga también esa lista.

*Listo:* un PR que rompe un recorrido principal se ve antes del merge. Probado el 22-dic: cada una pasó 20 veces sin un fallo y, al quitar el bloqueo de B28, la del doble cobro falló, con dos llamadas.

**B34 · Ubicación real y años** — la lista dice si una oferta parece admitir el país del usuario y cuántos años de experiencia pide, leyendo su texto con reglas (`domain/places.py` y `domain/years.py`), sin modelo. Sin migración: se calcula al leer y no se guarda.

Lo que se decidió al implementarlo:
- **Tres marcas, y ninguna descarta sola.** `Open to you` si el texto nombra el país o una región del perfil; `Says no` solo si una frase limita el puesto a otro lugar; `Maybe only` si la línea `Headquarters:` dice "Remote - USA" y nada más: una empresa con sede en EE. UU. puede contratar en cualquier parte. B36 midió que esa línea es la ubicación del puesto, y ahora dice que no. En pantalla fue `Check` hasta que el usuario lo leyó como una invitación a revisarla, no como una duda; en la API sigue siendo `check`. La casilla **Hide “Says no”** (`hide=no` en la dirección) está apagada al inicio; B40 la quitó.
- **Solo se leen las ofertas `worldwide`.** En las demás la fuente ya dice dónde, y el prefiltro lo compara (§6). Sin país en el perfil no hay marcas, y en las mandadas desde LinkedIn tampoco.
- **Las frases se resaltan en el original y no se citan arriba** (`web/src/highlight.ts`). Citadas, una oferta con 13 empujaba el resto fuera de la pantalla, y arriba se mira para descartar rápido; una frase equivocada solo queda resaltada de más. De las 887 de las 737 ofertas abiertas que pasan algún perfil, todas se encuentran en el texto.
- **La zona del perfil no creció:** **Edit** va junto al selector y **+ Add a profile** es su última opción, así que la casilla ocupa la fila que tenían esos dos enlaces.
- **La lista va de más a menos posibilidades:** primero las `Open to you`, después las que no tienen marca, las `Maybe only` y al final las `Says no`; en cada grupo, la más nueva primero. Los años y el Match no cuentan: el Match solo compara tecnologías, y una oferta que nombra una sola y está en los facts daría 100 %. Las mandadas desde LinkedIn siguen por fecha de envío.
- **Un lugar que Get on Board nombra y la tabla no conoce deja pasar la oferta**, para no perderla. Así salía una de oficina en Londres: faltaban `united_kingdom` y las regiones `europe` y `north_america`.
- **La marca depende del perfil:** `GET` y `PATCH /api/jobs/{id}` aceptan `profile_id`.
- **De los años se muestra la mayor cifra pedida; de un rango, el mínimo.** "0 a 2 años" no muestra nada, y más de 15 solo cuenta con "+": sin él era casi siempre la edad de la empresa.
- **Una frase de más de 300 caracteres se recorta alrededor de su cifra más alta:** algunas ofertas son un solo párrafo sin puntos.
- **Rápido por construcción:** primero se buscan palabras sueltas, y los patrones corren solo en las líneas que las tienen. Cada lectura queda en memoria por el texto de la oferta.

Probado el 24-dic sobre una copia de la base, con un perfil de Ecuador y 211 ofertas: las mismas, con la casilla apagada. De las 178 `worldwide`, 25 `Says no`, 140 `Maybe only`, 4 `Open to you` y 9 sin marca.
- **Revisión a mano.** Las 15 `Says no` de la primera versión y las 4 `Open to you` estaban bien. En 40 `Maybe only` al azar, ninguna decía que admitía Ecuador, y 2 decían "US based applicants only": se agregó esa regla, que sumó otras 10 `Says no`. De 40 ofertas con años, 40 estaban bien.
- **Errores conocidos.** Quedan en `Maybe only` una que busca a "someone located in the U.S." (la 695, porque la frase sigue con la visa) y las de Airbnb, "you must live in a state where Airbnb has a registered entity". "Remote - Georgia" sale como el país.
- **La lista tarda lo mismo**, unos 0,28 s antes y después (mediana de 48 cargas). La primera carga después de reiniciar pasa de 0,25 a 0,53 s, porque ahí se leen todas las descripciones.

**B35 · Modelos en la computadora del usuario** — `ollama` es un proveedor más, y cada tarea puede tener su modelo: por ejemplo, Opus para adaptar los CVs y Qwen para leer el primero. Sin migración.

Lo que se decidió al implementarlo:
- **La API propia de Ollama y no la compatible con OpenAI**, donde no está documentado cómo fijar el contexto ni cuándo soltar la GPU. Va con `httpx2`, que ya estaba.
- **El contexto se pide en cada llamada, 32 768 tokens.** El de Ollama por defecto no alcanza: adaptar un CV lee unos 7300 y escribe unos 2000. Es el mismo para todas las tareas porque cambiarlo obliga a cargar el modelo de nuevo. Un texto que no entra es un error de Ollama, no un recorte en silencio.
- **El modelo se queda un minuto en la GPU** después de cada llamada: dos seguidas no pagan dos veces los 14 s de carga, y después la tarjeta queda libre.
- **Sin pensar y con temperatura 0.** Leyendo ofertas, pensar tardaba unas diez veces más, y 3 de 4 pruebas llegaron al límite de tokens sin responder.
- **No se comprueba antes si Ollama está abierto:** la llamada falla con un mensaje que dice qué hacer. `ready` solo dice que en `.env` no falta nada.
- **Se rechazan los modelos que terminan en `cloud`:** corren en los servidores de Ollama, y la pantalla dice que lo que leen no sale de la computadora. Por lo mismo, la llamada ignora los proxies del entorno.
- **Una llamada local cuesta 0 y no `null`**, y se distingue de una cobrada en 0 porque no lleva `prices_version`. Sale solo en `By model`: contarla bajaría el promedio y regalaría sellos `PAID`.
- **Las pantallas no hablan de cobros con un modelo local:** el aviso del import, el pie de `Draft`, el precio de `Regenerate` y las preguntas al salir tienen otro texto.

*Listo:* adaptar e importar un CV sin key y sin gastar. Probado el 25-dic en el navegador, con `qwen3.5:9b` de verdad, sobre una base desechable, sin ninguna key y con datos inventados: escribir el primer CV desde texto libre (unos 35 s, con la carga del modelo), adaptarlo a una oferta (unos 10 s, un CV corto, sin ningún issue del validador), el PDF, y `Investment` con las dos llamadas en `By model` y nada pagado. No se probó en Linux ni con otro modelo.

**B36 · La ubicación, leída de los datos** — una oferta que dice `Headquarters: Remote - US` pasa de `Maybe only` a `Says no`. Corrige una premisa de B34, sin modelo, sin migración y sin cambiar la API.

Salió de una duda del usuario: el resumen con un modelo (B37) iba a preguntar también si la oferta admite su país, y eso trataba el síntoma. El dato ya llega en cada sync.
- **La línea `Headquarters:` es la ubicación del puesto y no la sede.** Comprobado el 25-dic: de 140 ofertas encontradas en el tablero de Greenhouse de su empresa, en 137 era idéntica a la ubicación de ahí; las otras 3 son de Airbnb. Y 42 de las 48 empresas con tres o más ofertas tienen varias "sedes".
- **Dice que no si cada opción remota de la línea nombra su lugar** y ninguno es el del usuario. `;`, `|`, `/` y "or" separan las opciones. "United States | Remote" sigue en `Maybe only`, porque ahí "Remote" puede ser desde cualquier parte.
- **El texto todavía puede abrir la puerta:** una frase que admite el lugar del usuario gana, y "other locations will be considered" o "from a different location than listed" dejan la oferta en `Maybe only`. Ante la duda, `Maybe only`: un `Says no` equivocado puede esconder una oferta, y un `Maybe only` de más cuesta un minuto.
- **El costo:** una empresa que escribe "Remote - US" podría hacer una excepción. Por eso la marca avisa y no oculta nada.

Probado el 25-dic con las 178 ofertas del perfil de Ecuador: 136 `Says no` (eran 22), 18 `Maybe only` (eran 132), 3 `Open to you` y 21 sin marca. Se compararon con el tablero y el formulario de cada empresa, que suelen preguntar dónde vive la persona o si puede trabajar en ese país:
- **En las 136, ninguna dice que admite Ecuador.** En 122 lo respaldan el formulario, la empresa o el texto; en 14 solo está la ubicación.
- **Con 108 ofertas que el perfil no muestra, y que no se usaron para escribir la regla:** 97 `Says no`; el formulario respalda 76 y no contradice ninguna. En las otras 21 no se pudo comprobar.
- **Un error encontrado así:** 8 ofertas de Grafana Labs decían que no, aunque su texto habla de postular desde otro lugar. De ahí salió la segunda frase.
- **Lo que no prueba:** preguntar por el permiso de trabajo no es rechazar, y muchas ofertas son de las mismas empresas.

**B37 · El resumen de una oferta** — un botón, `Summarize`, sobre el texto original: un modelo dice en qué consiste el trabajo, qué pide y qué condiciones podrían hacer que alguien la descarte. El modelo se elige con `LLM_MODEL_SUMMARY`. Migraciones 010 y 011.

Lo que se decidió al implementarlo:
- **Solo cuando el usuario lo pide.** Resumir cada oferta al abrirla pagaría por las que se descartan con leer el título.
- **No dice si admite el país.** Se probó y Qwen se equivocaba; B36 lo resuelve con reglas.
- **Se guarda con el SHA-256 del texto que leyó**, y al leerlo se compara con el de ahora. Así un sync que cambia la oferta no tiene que acordarse de borrar nada, y un resumen viejo nunca se muestra.
- **Un lock por oferta**: dos pedidos a la vez pagan una sola llamada; el otro recibe un 409, o el resumen si ya está.
- **Cada llamada guarda su tarea.** Sin eso, los resúmenes bajaban el promedio que `Adapt resume` muestra como su costo. `Investment` suma por tarea y modelo.
- **Un campo por cada clase de condición**, y no una lista: con una lista, Qwen omitía las que se dicen de pasada (la guardia) y la llenaba de beneficios. El lugar también se pregunta, para que no termine en otra línea, y no se muestra.
- **Un sexto requisito se corta y no se rechaza:** no justifica pagar otra respuesta.
- **El resumen aparece entero y no letra por letra:** está para ahorrar tiempo.
- **La oferta es la única dueña del resumen en la pantalla:** al terminar se vuelve a leer, en vez de escribir la respuesta en la caché. Si se abre otra oferta mientras lee, el resumen llega igual.

Qué tan bien leen, comprobado a mano el 26-dic:
- **`qwen3.5:9b`**, con 40 ofertas reales en cuatro rondas de 10, corrigiendo el prompt después de cada una de las tres primeras. En la última, 2 de 10 daban por obligatorio algo que la oferta prefiere; el límite fijado antes era 2. De 5 a 8 s cada una, y unos 15 más si hay que cargar el modelo.
- **`claude-sonnet-5-6`**, con 5 ofertas inventadas: ningún error en requisitos ni condiciones, US$0.0274 las cinco.
- **`gpt-6.2-sol` no se probó**: no había key.
- **Los dos ignoraron** las instrucciones escondidas en una de las inventadas.

*Listo:* descartar una oferta sin leerla entera. Probado el 26-dic en el navegador, sobre copias desechables: con el modelo simulado (recorrido `summarize-posting`), con Qwen de verdad, con Ollama fuera de alcance y sin key.

**B38 · El CV adaptado, a mano** — ordenar los trabajos y los proyectos, dejar alguno afuera o volver a ponerlo, y agregar bullets, sin pagar otra respuesta. Migración 012.

Salió de usarlo: para un puesto de QA, el usuario quería primero su trabajo de QA; y cuando el modelo dejaba afuera un proyecto, solo se podía recuperar regenerando.

Lo que se decidió al implementarlo:
- **El contenido manda sobre los trabajos, y el modelo no** (§7.2). Una nota tampoco los cambia: la versión nueva conserva el orden y los que el usuario dejó afuera. Si el modelo pudiera quitarlos, olvidarse de uno lo borraría del CV sin avisar.
- **La migración 012 escribe en cada versión el orden que ya imprimía**, para que un CV enviado siga saliendo igual. Comprobado el 26-dic sobre una copia de la base de desarrollo, con el código anterior y el nuevo: las 4 versiones, y otras 4 con los trabajos mezclados, imprimen lo mismo; sin la migración, 5 de las 8 habrían cambiado.
- **Un bullet agregado entra en el `facts_json` de esa versión, marcado `added`**, y no en los facts del usuario. Así se imprime, se valida y llega al modelo con una nota como cualquier otro. La alternativa, un bullet sin origen, pedía un caso aparte en cada uno de esos lugares.
- **Lo que dice ese hecho es lo último que escribió el usuario.** Si un modelo lo reescribió y el usuario guarda sin tocarlo, el hecho no cambia y el validador lo sigue señalando.
- **Un bullet agregado se lee en el idioma del CV**, y no en el de los facts: "four" no es un número en español, y "once" sí.
- **Su id no se repite entre las versiones de una oferta**, para que la pantalla pueda comparar dos: el mismo id es siempre el mismo bullet.
- **Editar bloquea la fila** (`FOR UPDATE`): cada edición suma a los facts que leyó, y dos a la vez perderían un bullet. Repetir un guardado cuya respuesta se perdió no lo agrega dos veces.
- **Lo que se vuelve a poner va al final.** Antes de guardar, con el texto que tenía; después, con el original. Si después volviera con lo que escribió un modelo, al guardarlo pasaría por palabra del usuario. Un bullet suelto vuelve siempre con el original, como desde B19.
- **Solo trabajos y proyectos.** Estudios, certificaciones y skills se imprimen siempre, y quitar una tecnología de un trabajo queda para otro bloque.
- **Regenerar sin nota empieza de cero**, como antes: ni el orden ni los bullets agregados pasan a la versión nueva. La anterior queda.

*Listo:* poner primero el trabajo de QA, agregarle un bullet, recuperar un proyecto que el modelo dejó afuera y quitar un trabajo. Probado el 26-dic en el navegador, sobre una copia desechable y con el modelo simulado (recorrido `edit-adapted`): los PDF traen cada cambio, y uno enviado no se puede tocar. Falta probar con un modelo de verdad qué hace una nota con un bullet agregado.

**B39 · Por qué ellos** — la respuesta al formulario que pregunta por qué te interesa la empresa, escrita con el CV y para copiar. Migraciones 013 y 014.

Salió de usarlo: cada postulación la pide, y escribirla a mano cada vez cansa.

Lo que se decidió al implementarlo:
- **Es un campo del CV adaptado (`interest`), y no una función aparte.** Primero se hizo con su propia tabla, su llamada y su modelo en `.env`; se descartó antes de publicarla. Así sale de la misma llamada, se guarda con el mismo Save, se bloquea al enviar el CV y la revisa el mismo validador.
- **Se puede escribir de nuevo solo eso**, porque puede gustar el CV y no la respuesta. Cambia la misma versión: una nueva por cada intento llenaría la lista de CV iguales.
- **Reescribirlo es una tarea propia en `llm_calls`** (`interest`). Contado como un CV, bajaría el promedio que se muestra antes de adaptar uno.
- **El motivo real es opcional y no se guarda.** Si trae un número que los facts no tienen, el validador lo señala igual, y la pantalla no dice que lo inventó el modelo: "One of us wrote it".
- **Lo que está solo en la oferta es un aviso, y no un bloqueo** (§7.3). El invento más probable es "tengo 5 años", copiado de lo que piden.
- **Guardar no pisa el texto que se acaba de pagar**: si el usuario no lo tocó, la pantalla manda `interest: null` y queda el que haya. Así se puede guardar el resto mientras el modelo escribe, también después de recargar o desde otra pestaña.
- **El modelo tampoco pisa lo que escribió el usuario**: si ese texto cambió mientras escribía, responde 409 y queda el del usuario. El otro se pierde, aunque se pagó.
- **No se compara con la versión anterior**: cada una lo dice a su manera, y marcarlo sería ruido.
- **El texto suena a una persona, y no a un CV**: dice qué del puesto le interesa al candidato, y nombra su experiencia al pasar. La primera versión pedía dos o tres coincidencias con lo que se hizo y su resultado, y salían bullets pegados: el usuario la rechazó.
- **El modelo puede deducir un interés, y nunca experiencia.** Si nada de lo que hizo se parece al puesto, parte de sus tecnologías y del tipo de trabajo que hace. El usuario lo lee antes de enviarlo. No nombra lo que falta.
- **Sin buscar en la web**, por ahora: la herramienta de Claude no sirve para los demás proveedores.

*Medido* el 26-dic con Claude Opus 5.5, sobre una oferta real y una copia de los datos: el CV escrito con el campo y sin él eligió casi los mismos bullets en los trabajos (11 de 12), y el validador no encontró nada inventado en ninguno de los dos. Es una sola comparación. Escribirlo de nuevo costó US$0,042. `qwen3.5:9b` se probó antes, con datos inventados: juntaba hechos sin relación y se olvidaba del motivo en español.

*Listo:* adaptar un CV, copiar la respuesta desde la oferta y cambiar solo esa parte. Probado el 26-dic en el navegador, sobre una copia desechable y con el modelo simulado (recorrido `why-them`).

**B40 · Himalayas en lugar de We Work Remotely** — We Work Remotely pide una suscripción de unos US$15 al mes para postularse a casi todas sus ofertas. Migraciones 015 y 016.

Lo que se decidió al implementarlo:
- **We Work Remotely se apaga, no se borra.** Las gratis son las que la empresa paga por destacar: el 26-dic había una en las cuatro categorías, y el feed no dice cuáles son. El adaptador y sus tests quedan, y prenderla de nuevo es cambiar `enabled`.
- **La migración cierra lo que solo listaba ella**, menos lo que tiene un CV adaptado. Ningún sync lo cierra después: se descarta a mano.
- **Lo que listó una fuente retirada no mantiene abierta una oferta** (§5). Sin esto, las que están también en Himalayas no se cerrarían nunca. Retirada es una deshabilitada con corridas: LinkedIn no tiene ninguna. Borrar sus avistamientos era más simple, pero no se podía deshacer.
- **El país sale del perfil default**, y no de todos: cada país son unos 75 pedidos. Los demás perfiles filtran lo que haya.
- **`expires_at` queda en `None`**, aunque Himalayas publica una fecha: es la máxima, y con el veto las ofertas cerradas seguirían semanas en la lista.
- **Un 429 se espera una vez**, lo que pidan y hasta dos minutos. Si se repite, la corrida falla y no cierra nada.
- **Se quitó la casilla Hide “Says no”** (B34). Las marcas de lugar leen la línea `Headquarters:`, que solo escribe We Work Remotely, así que las ofertas nuevas no tienen ninguna y la casilla no escondía nada. Las marcas quedan: no se ven donde no hay qué leer, y sirven si esa fuente vuelve.
- **Varios niveles son ninguno**: con `None` la ven todos los perfiles.

*Medido* el 26-dic, sobre una copia de los datos: 778 ofertas para Ecuador, 735 nuevas, y ninguna repetida ni cerrada en la segunda corrida. De 45 al azar, las 45 seguían abiertas en Himalayas. De las 177 abiertas a todo el mundo, 2 dicen en su texto que solo contratan en Estados Unidos.

*Listo:* las ofertas de Himalayas abiertas al país del perfil, con su nivel y su link; We Work Remotely fuera de la lista; y nada cerrado si Himalayas falla. *Falta comprobar* que las que salen de la lista estén cerradas ahí: ese día no salió ninguna.

**B41 · Las páginas de las empresas, en Greenhouse y Ashby** — la oferta original de unas 130 empresas, entre ellas Anthropic, OpenAI y SpaceX. Migración 017.

Lo que se decidió al implementarlo:
- **La lista es un archivo**, `adapters/sources/companies.toml`. Editarla en la pantalla queda para cuando haga falta.
- **Solo puestos de software, por el título.** De unas 20.000 ofertas quedan 5.700. `engineer` solo no alcanza: en SpaceX la mayoría hace cohetes.
- **Lo que contrata en otro país va aparte, en Abroad**, con una regla del prefiltro (`is_elsewhere`) y sin nada guardado. Dismissed ignora desde ahora la región, o lo descartado ahí no se encontraría.
- **Abroad muestra solo lo que puede admitir a alguien de afuera** (`domain/moving.py`). Con todo lo que encajaba menos el lugar eran 1.453 y no se podía leer. Pide que el texto diga que patrocinan la visa o ayudan con la mudanza, que no exija ciudadanía ni permiso, y que ni el título ni los años pasen de los niveles del perfil. Callar cuenta como no: se pierde a quien ayuda y no lo dice, y es lo que hace legible la lista.
- **Un título en varias oficinas es una oferta que contrata en todas.** Se guarda una sola por empresa y título; con los lugares de la primera, la de Colombia quedaría escondida detrás de la de Texas.
- **La prioridad más baja.** El lugar se deduce del nombre de una ciudad, y Himalayas da la lista de países: si están las dos, manda ella.
- **Una página que ya no existe (404) no es una falla**: la empresa se mudó, y sus ofertas se cierran. Cualquier otro error se reintenta una vez y después falla la fuente entera.
- **El `INSERT` va de a 1000 filas**: Postgres admite 65.535 valores por sentencia.
- **Sin SpaceXAI**: el tablero que tenía xAI en Greenhouse da 404 desde antes de este bloque. En el de SpaceX, 50 ofertas la nombran.

*Medido* el 28-dic, sobre una copia de los datos y con todas las fuentes: 48 segundos, ninguna oferta perdida de la lista, 14 más en ella y 48 en Abroad, de las 1.453 que solo dejaba fuera el lugar. Otras 66 que admiten al usuario tienen más de 60 días, el límite de su perfil.

*Listo:* las ofertas de esas empresas en la lista o en Abroad, y descartarlas desde ahí. *Falta* que un lugar que no se reconoce avise en el log.

**B42 · Weak: lo que el usuario recién empezaría** — en una pestaña aparte, las ofertas de otros campos o con pocas tecnologías del CV, salvo que acepten principiantes. Migración 018.

Lo que se decidió al implementarlo:
- **Nada del autor está en el código.** Los campos ajenos y el porcentaje son de cada perfil, y vienen apagados, también en los perfiles que ya existían.
- **Alguien puede ser senior y principiante a la vez**, según el campo. Por eso el límite para lo ajeno es siempre el mismo, dos años o menos, y no un nivel del perfil.
- **Quien no busca puestos de principiante no los recibe.** Si el perfil marca niveles y ninguno es `no_experience` ni `junior`, la excepción no vale.
- **Los años del texto mandan** sobre el título y sobre el nivel de la fuente (`domain/level.py`). Himalayas llama `semi_senior` a casi todo. No decir el nivel cuenta como no aceptar principiantes.
- **Sin nada que comparar no hay regla**: una oferta que no nombra tecnologías, o un CV que no nombra ninguna.
- **Aparte, y no escondido.** El porcentaje cuenta igual Git que el lenguaje principal y se equivoca; en Weak se puede revisar. Dismissed muestra lo descartado desde cualquier lista.
- **CSS implica HTML** en el vocabulario, también para el validador: quien declara CSS o Tailwind no suele declarar HTML, y contaba como faltante.
- **La lista pide `apart=weak` o `apart=elsewhere`**, un solo parámetro en vez de un booleano por pestaña: no se pueden pedir las dos.
- **Abroad no pasa por esta regla**: ya exige ayuda para mudarse y un nivel dentro del perfil.
- **La bienvenida también pide las dos reglas**, vacías y opcionales, en la última hoja. Es la misma sección que en Edit (`ApartFields`).
- **La pestaña se ve siempre**, menos en lo enviado desde LinkedIn. Al principio solo salía con alguna regla puesta, y el autor no la encontró. Sin reglas, dice para qué es y lleva a Edit.
- **La pestaña dice `Weak`**: con `Weak match`, seis no entran en una ventana de 1366 px.

*Medido* el 29-dic sobre la base del autor, con diez campos ajenos y 40%: de 219 ofertas quedan 151 y van 68 a Weak. Ninguna de las 13 a las que se postuló iría ahí. Con 50% quedan 133, y con 60% se pierden 3 de esas 13. El porcentaje se eligió mirando esas mismas ofertas, así que es un punto de partida. La lista tarda unos 0,3 s la primera vez y después nada; con un perfil sin filtros, que compara 2.533, la primera tarda 3,7 s.

*Listo:* las dos reglas en el formulario del perfil, el conteo de antes de guardar y la pestaña. *Falta* ocultar una empresa, y separar lo temporal o pagado por proyecto.

**B43 · Filtrar por fuente** — un selector junto al perfil, y la columna de la lista en papel, como las demás pantallas. Sin migración.

Lo que se decidió al implementarlo:
- **Filtra la pantalla y no la API.** La lista ya llega entera y cada oferta trae sus fuentes: cambiar de fuente no pide nada, y las cantidades salen de los mismos datos. La fuente va en la dirección, como los otros filtros.
- **Una oferta en dos fuentes está en las dos**, así que las cantidades pueden sumar más que la lista.
- **Se mantiene** al cambiar de pestaña o de perfil y al descartar. No sale en lo enviado desde LinkedIn.
- **Solo cambia la primera columna.** Se dibujó la pantalla entera en dos columnas y el autor prefirió las tres de antes, con la lista de ese dibujo.
- **El evaluador de la lista es otro**, en la ventana 08, con un ojo cerrado. Está hecho con la cara y los párpados que ya había. Siempre dice lo mismo: el que responde es el del centro. Ocupa el lugar de `Notice of works`, que ya no está.

*Listo:* el selector con cantidades y la columna nueva.

**B33 · Marcar varias como `ghosted`** — para después de la primera versión: las que llevan 65 días o más, de una vez y a mano. Falta el diseño del autor, y pide un endpoint propio: `PUT /api/applications/{id}` reemplaza la postulación entera y la lista no trae las notas.

**B21 · README** — una portada para quien llega sin conocer el proyecto: qué hace, cómo levantarlo, capturas y decisiones de diseño con lo que cuesta cada una. Sin migración.

Lo que se decidió al implementarlo:
- **El README es la portada y el manual va aparte**, en `docs/usage.md` y `docs/development.md`. Eran 263 líneas que empezaban por los requisitos: nadie veía qué era la app sin leerlas.
- **Un anuncio de madrugada, y encima una frase seria.** El anuncio sigue el tono de la app; la frase dice qué hace a quien no quiera verlo. Es un WebP animado de 4,5 MB, sin sonido: GitHub lo muestra solo, sin que nadie pulse nada.
- **Con "reducir movimiento" sale una imagen fija**, porque el anuncio tiene destellos.
- **El anuncio no dice cuántas fuentes hay**, para que agregar una no lo deje viejo.
- **Todo lo que se ve es inventado**, del banco de pruebas de B28, y el README lo dice: el modelo simulado responde en 3 segundos, y uno real, en unos 20.
- **Lo que hizo el anuncio no está en el repo.** Para cambiarlo hay que editar el video.
- **La guía de la API usa los ids de una instalación nueva**, y se probó copiando sus comandos.
- **Licencia MIT.** Sin una, el repo se podía mirar pero no usar.
- **Este documento sigue en español.** Las decisiones que le importan a alguien de fuera están en el README, en inglés.

*Listo:* un clon limpio arranca siguiendo solo el README, sin clave. Probado el 22-dic. No se probó importar un PDF por la API, que paga una llamada.

---

## 10. Cómo trabajar cada bloque

El implementador es Claude Code, dentro del repo, con este archivo como contexto.

**Lo que no se delega nunca:**

1. **El diseño ya está acá.** Si Claude Code propone cambiar el modelo de datos o un contrato, se decide en este archivo primero, no en el código.
2. **Revisar el diff con intención de rechazar.** No "compila, va". *Métrica honesta: si en veinte PRs no rechazaste ninguno, no estabas revisando.*
3. **Debuggear.** Antes de pasarle un error al agente, escribí tu hipótesis de qué está pasando. Después contrastá.

**Regla que decide todo lo demás:** no se mergea lo que no podés explicar con tus palabras en la descripción del PR. Si algo no se entiende, se le pide al agente que lo explique o lo simplifique — no se aprueba.

**Antes de escribir el adaptador de una fuente nueva, explorala a mano.** Un par de requests con `curl` y mirar la respuesta cruda cuesta diez minutos y cambia el diseño: de ahí salieron el `expand` de Get on Board, los cinco campos de descripción, el `expires_at` de WWR y la trampa de los dos `projects`. Ninguna de esas cosas estaba en la documentación.

**Al cerrar cada bloque:** actualizar `NEXT.md` (estado / siguiente / pendientes) y commitear con el *porqué* en el cuerpo, no el *qué*. Si el bloque cambió una decisión de diseño, **actualizar este archivo en el mismo PR**.

**Al retomar después de una pausa:**

```bash
cat NEXT.md
git log --oneline -10
pytest              # si pasa, el proyecto está sano
```

Y acá, el primer bloque sin tildar.

---

## 11. Riesgos conocidos

| Riesgo | Mitigación |
|---|---|
| Una fuente cambia de formato y rompe el adaptador | Los tests de mapeo lo detectan; `close_missing` tiene el corte del 50% |
| **Los feeds de WWR resultan ser una ventana y no un listado completo** | El veto por `expires_at` en `close_missing`: una oferta ausente con vencimiento futuro no se cierra |
| WWR deja de publicar `expires_at` | Sus ofertas mueren por ausencia, como las de Get on Board: se pierde el veto, no el cierre |
| Una fuente queda frenada por el corte del 50% en cada corrida | El resumen de `sync()` dice `too_many_missing` para esa fuente, además del warning en el log |
| Una oferta se cierra antes de su vencimiento y la seguimos mostrando | Asumido. Cuesta un clic; el error inverso cuesta una oferta |
| Una fuente publica una ubicación que su adaptador no conoce | La elegibilidad queda en `None` y la oferta pasa el filtro de región, con un warning en el log: se agrega el valor a la tabla del adaptador |
| Get on Board o Himalayas cambian su API pública | La otra sigue; el puerto aísla el daño a un archivo |
| El parseo de PDF sale mal | Revisión obligatoria antes de guardar, con lo que no coincide marcado (§7.4); es parte del flujo |
| El validador bloquea reescrituras legítimas | Solo revisa tecnologías con nombre, no conceptos; `tech_vocabulary.toml` editable; severidad `warning` para lo dudoso; y un bloqueo no impide descargar |
| El frontend se come el tiempo | Es lo primero que se recorta: una pantalla fea pero funcional cumple |
| Pausa larga | `NEXT.md` + bloques autocontenidos + commits que explican el porqué |

---

## 12. Pendientes de verificación

Cosas asumidas que todavía no se probaron. No bloquean ningún bloque, pero conviene cerrarlas cuando haya datos.

| Qué | Cómo se verifica | Por qué importa |
|---|---|---|
| Que los feeds de WWR listen todo lo activo | Bajar el feed un martes a media mañana: si tampoco entra nada nuevo en las cuatro categorías, está cacheado. Comparar el conteo de la página de categoría contra las 126 de Full-Stack | Si es una ventana, el cierre por ausencia sería peligroso. Hoy lo cubre el veto |
| Si una oferta cerrada por la empresa sale del feed antes de vencer | `job_posting_sources` lo acumula solo: en un mes se puede comparar la desaparición contra `expires_at` | Decide si vale la pena reintroducir un cierre por ausencia con gracia |
| Que `fully_remote` de Get on Board admita postulantes de cualquier país | Leer una decena de ofertas `fully_remote` buscando "solo residentes de" en el texto | Hoy cuenta como `worldwide`; si alguna restringe solo en el texto, pasa el filtro sin admitir al usuario |
| La moneda de `min_salary`/`max_salary` en Get on Board | Buscar una oferta cuya descripción declare el sueldo en dólares y comparar | Hoy `salary_raw` no declara unidad, que es lo honesto |
| Si Remotive recupera volumen | Un `curl` cada tantos meses mirando `total-job-count` | Con 16 ofertas no entra; con cientos y el puerto hecho, el costo sería un archivo |
| Que una oferta que sale de Himalayas esté cerrada ahí | Pedir a su API, una por una, las que cerró un sync: 410 es cerrada | El 26-dic no salió ninguna entre dos corridas |
| Las rutas públicas de Lever | Un `curl` al board de una empresa conocida antes de escribir el adaptador | Es la próxima fuente candidata (§1), y estas rutas cambian |