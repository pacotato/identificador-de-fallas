# Identificador de Fallas · València

Aplicación web full-stack (React + Vite + Express + TypeScript + SQLite nativo + Turso) que identifica el **año de plantà**, el **artista fallero** y la **comisión fallera** a partir de la fotografía de una falla de València, utilizando **solo fuentes y motores 100% gratuitos** y con soporte multilingüe (**Español, Valencià, English, Français, Deutsch, Italiano**).

- **Web en producción:** https://identificador-de-fallas.onrender.com

## Arquitectura de reconocimiento gratuito

1. **Banco visual y catálogos pre-indexados en SQLite (`seed/identificador-de-fallas-seed.json.gz`, carga streaming < 70 MB RAM) — 0 tokens**
   - **56.361 imágenes indexadas** (**38.876 Fallas Grandes** + **17.485 Fallas Infantiles**, repartidas en **17 fuentes públicas**, incluyendo **6.426 imágenes anteriores a 2000** y **3.524 anteriores a 1980**) con firmas visuales (`dHash` + descriptor espacial RGB):
     - **23.288** fichas completas y fotografías reales de **BDFallas** (100% del archivo + **+2.086** fotos multi-ángulo de galerías históricas 1933–1999).
     - **11.020** fotografías reales de **Wikimedia Commons** (100% de categorías, *Falles infantils*, 1.204 carpetas `Falla *`, 219 carpetas `Plantà *`, *Ninots*, *Museu Faller*, años 1908–2026 y búsqueda profunda; limpieza automática de falsos positivos geológicos).
     - **7.428** fotografías y bocetos de **Cendra Digital** (5.649 Grandes + 1.779 Infantiles, archivo 2010–2026).
     - **4.311** fotografías reales con artista, lema y sección de **TotFalles** (2007–2017: 2.153 Grandes + 2.158 Infantiles).
     - **2.955** fotografías históricas del *Arxiu Junta Central Fallera* y esbozos originales del **Archivo José Soriano Izquierdo** (1927–1999).
     - **2.301** fotografías de monumentos de **Distrito Fallas**.
     - **1.576** fotografías reales de **FotosFallas.com** (galerías 2003–2026 + **+168** *Ninots Indultats* del Museo Fallero y Fallas 1999).
     - **1.303** fotografías de monumentos y *ninots* de **Don Falleret**.
     - **690** bocetos oficiales del **Geoportal Open Data del Ayuntamiento de València** (345 Grandes + 345 Infantiles con coordenadas GPS).
     - **593** fotografías públicas de **Flickr / Openverse**.
     - **261** monumentos y bocetos de València de **Hablemos de Fallas**.
     - **203** monumentos de **Fallas VLC** (2013–2025).
     - **123** monumentos históricos de **Falla Lo Rat Penat** (1963–2027: 63 Grandes + 60 Infantiles, sin retratos).
     - **107** monumentos e históricos de **Fallers**.
     - **94** monumentos de la **Federación de Fallas de Sección Especial**.
     - **57** postales y fotografías patrimoniales de **Europeana** (1902–1990).
     - **51** monumentos y bocetos de **Vive las Fallas**.
   - **4.113 fichas documentales históricas (1887–2026)**: Open Data València (2017–2026), Ninot Indultat (1934–2026) y Wikipedia (Falla del Ayuntamiento y Sección Especial).
   - Búsqueda bilingüe automática **Castellano ↔ Valencià** de calles y comisiones.
2. **Confirmación visual lado a lado + Aprendizaje comunitario anti-troleo en Turso**
   - Antes de mostrar la ficha, compara visualmente la foto subida con el monumento encontrado («¿Es esta falla?»).
   - Las confirmaciones («Sí, es esta falla»), rechazos de candidatos («No es esta») y fotos erróneas en galería («No es esta falla») se persisten en **Turso** con protección anti-troleo por consenso.
3. **Google Lens filtrado a Fallas + Google Gemini gratuito**
   - Filtra búsquedas visuales a portales falleros, verifica visualmente las fotografías de galería y aplica salvaguardas estrictas anti-alucinación.

## Desarrollo local

```powershell
npm.cmd install
copy .env.example .env
# Añade GEMINI_API_KEY (gratis en aistudio.google.com/apikey)
# Opcional: SERPAPI_API_KEY, TURSO_DATABASE_URL, TURSO_AUTH_TOKEN, FORMSPREE_ENDPOINT
npm.cmd run dev
```

## Despliegue gratuito en Render (`onrender.com`)

Configurado con `render.yaml` para desplegar automáticamente en **https://identificador-de-fallas.onrender.com** con Node 24. Al arrancar, restaura automáticamente `seed/identificador-de-fallas-seed.json.gz` y sincroniza el aprendizaje comunitario desde Turso.
