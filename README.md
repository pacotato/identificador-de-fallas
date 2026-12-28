# FallaID · Identificador de Fallas de València (100% gratuito)

Aplicación web full-stack (React + Vite + Express + TypeScript + SQLite nativo) que identifica el **año de plantà**, el **artista fallero** y la **comisión fallera** a partir de la fotografía de una falla de València, utilizando **solo fuentes y motores 100% gratuitos** y con modo rigor anti-error.

## Arquitectura de reconocimiento gratuito

1. **Banco visual y catálogos pre-indexados en SQLite (`seed/fallaid-seed.json.gz`) — 0 tokens**
   - **690 fichas y bocetos oficiales** del Geoportal Open Data del Ayuntamiento de València (Grandes e Infantiles con coordenadas GPS).
   - **307 registros históricos** de Wikipedia (1887–2026: Falla del Ayuntamiento y Sección Especial).
   - **Fotos reales** de **Wikimedia Commons** (años y subcategorías por comisión) y **Flickr** indexadas con firmas visuales (`dHash` + descriptor espacial RGB).
   - **Mi Archivo Visual** local para guardar y corregir fichas verificadas.
2. **Google Lens filtrado a Fallas + búsqueda detective automática (SerpApi gratuito: 250/mes sin tarjeta)**
   - Filtra la búsqueda visual a `falla valencia`, prioriza portales falleros (Cendra Digital, BDFallas, Fallas.com, Distrito Fallas, Actualidad Fallera) y lee el contenido de las páginas relevantes.
   - Si en la primera pasada no hay certeza suficiente, busca automáticamente por los motivos visuales del monumento en el histórico SQLite y en portales falleros.
   - Solo muestra al usuario páginas que realmente hablan de esa falla concreta.
3. **Google Gemini gratuito (Google AI Studio) con salvaguardas anti-alucinación**
   - Indica certeza independiente para **Año**, **Artista** y **Comisión** (*Confirmado*, *Posible · sin certeza* o *No confirmado*) y nunca inventa datos cuando no hay certeza real.

## Desarrollo local

```powershell
npm.cmd install
copy .env.example .env
# Añade GEMINI_API_KEY (gratis en aistudio.google.com/apikey)
# y opcionalmente SERPAPI_API_KEY (250/mes gratis en serpapi.com)
npm.cmd run dev
```

## Despliegue gratuito en Render (`onrender.com`)

1. Sube este repositorio a GitHub.
2. En Render elige **New → Blueprint** y selecciona tu repositorio (usa `render.yaml` automáticamente).
3. Añade tus dos claves gratuitas en las variables de entorno de Render:
   - `GEMINI_API_KEY`
   - `SERPAPI_API_KEY` *(opcional, muy recomendada)*
4. Al arrancar, el servidor restaura automáticamente el archivo semilla `seed/fallaid-seed.json.gz` con más de 1.100 imágenes visuales y ~1.000 fichas en menos de 1 segundo.
