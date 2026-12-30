# Identificador de Fallas · València

Aplicación web full-stack (React + Vite + Express + TypeScript + SQLite nativo + Turso) que identifica el **año de plantà**, el **artista fallero** y la **comisión fallera** a partir de la fotografía de una falla de València, utilizando **solo fuentes y motores 100% gratuitos** y con soporte multilingüe (**Español, Valencià, English, Français, Deutsch, Italiano**).

- **Web en producción:** https://identificador-de-fallas.onrender.com

## Arquitectura de reconocimiento gratuito

1. **Banco visual y catálogos pre-indexados en SQLite (`seed/identificador-de-fallas-seed.json.gz`) — 0 tokens**
   - **41.257 imágenes indexadas** (**27.780 Fallas Grandes** + **13.477 Fallas Infantiles**) con firmas visuales (`dHash` + descriptor espacial RGB):
     - **21.202** fichas completas y fotografías reales de **BDFallas** (100% del archivo: 10.920 Grandes + 10.282 Infantiles, con artista, lema, sección y extracción automática de galerías multi-ángulo).
     - **10.468** fotografías reales de **Wikimedia Commons** (100% de categorías, *Falles infantils*, 1.204 carpetas `Falla *`, años históricos 1944–2026 y búsqueda profunda).
     - **5.742** fotografías y bocetos de **Cendra Digital** (4.357 Grandes + 1.385 Infantiles).
     - **2.301** fotografías de monumentos de **Distrito Fallas**.
     - **690** bocetos oficiales del **Geoportal Open Data del Ayuntamiento de València** (345 Grandes + 345 Infantiles con coordenadas GPS).
     - **593** fotografías públicas de **Flickr / Openverse**.
     - **261** monumentos y bocetos de València de **Hablemos de Fallas**.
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
