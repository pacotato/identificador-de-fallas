import type { FallaIdentification, Language } from '../types';

export interface ExampleFalla {
  id: string;
  label: string;
  subtitle: string;
  accent: string;
  es: FallaIdentification;
  va: FallaIdentification;
}

export const EXAMPLE_FALLAS: ExampleFalla[] = [
  {
    id: 'ayuntamiento-2022',
    label: 'Plaza del Ayuntamiento · 2022',
    subtitle: 'Protegeix allò que estimes · Dulk & Santaeulalia',
    accent: '#C83E2B',
    es: {
      isFalla: true,
      year: 2022,
      artist: 'Alejandro Santaeulalia y Vicente Llácer (diseño de Dulk)',
      commission: 'Plaza del Ayuntamiento (Falla Municipal)',
      commissionNumber: null,
      motto: 'Protegeix allò que estimes',
      category: 'grande',
      section: 'Fuera de concurso (Falla Municipal)',
      award: null,
      neighborhood: 'Ciutat Vella · Sant Francesc',
      confidence: 'alta',
      confidenceScore: 98,
      fieldCertainty: { year: 'confirmado', artist: 'confirmado', commission: 'confirmado' },
      visualClues: [
        'Osa polar monumental rodeada de fauna amenazada con la paleta surrealista y onírica característica de Dulk.',
        'Entorno inconfundible de la Plaza del Ayuntamiento de València con el edificio consistorial y Correos al fondo.',
        'Remate ecológico que simboliza el deshielo y la protección de especies en peligro de extinción.',
      ],
      summary:
        'Falla municipal plantada en la Plaza del Ayuntamiento de València en 2022 bajo el lema «Protegeix allò que estimes». Diseñada por el artista urbano Antonio Segura (Dulk) y realizada en taller por Alejandro Santaeulalia y Vicente Llácer.',
      alternatives: [],
      sources: [
        {
          title: 'Junta Central Fallera · Falles de València',
          url: 'https://www.fallas.com/',
        },
      ],
      providerUsed: 'gemini',
      modelUsed: 'gemini-2.5-flash',
      matchSource: 'ai_with_lens',
      searchGrounded: true,
      analyzedAt: '2026-03-19T12:00:00.000Z',
    },
    va: {
      isFalla: true,
      year: 2022,
      artist: 'Alejandro Santaeulalia i Vicente Llácer (disseny de Dulk)',
      commission: 'Plaça de l’Ajuntament (Falla Municipal)',
      commissionNumber: null,
      motto: 'Protegeix allò que estimes',
      category: 'grande',
      section: 'Fora de concurs (Falla Municipal)',
      award: null,
      neighborhood: 'Ciutat Vella · Sant Francesc',
      confidence: 'alta',
      confidenceScore: 98,
      fieldCertainty: { year: 'confirmado', artist: 'confirmado', commission: 'confirmado' },
      visualClues: [
        'Óssa polar monumental envoltada de fauna amenaçada amb la paleta surrealista i onírica característica de Dulk.',
        'Entorn inconfusible de la Plaça de l’Ajuntament de València amb l’edifici consistorial i Correus al fons.',
        'Remat ecològic que simbolitza el desglaç i la protecció d’espècies en perill d’extinció.',
      ],
      summary:
        'Falla municipal plantada a la Plaça de l’Ajuntament de València en 2022 amb el lema «Protegeix allò que estimes». Dissenyada per l’artista urbà Antonio Segura (Dulk) i realitzada al taller per Alejandro Santaeulalia i Vicente Llácer.',
      alternatives: [],
      sources: [
        {
          title: 'Junta Central Fallera · Falles de València',
          url: 'https://www.fallas.com/',
        },
      ],
      providerUsed: 'gemini',
      modelUsed: 'gemini-2.5-flash',
      matchSource: 'ai_with_lens',
      searchGrounded: true,
      analyzedAt: '2026-03-19T12:00:00.000Z',
    },
  },
  {
    id: 'exposicion-2023',
    label: 'Exposición - Micer Mascó · 2023',
    subtitle: 'Kromàtica · David Sánchez Llongo',
    accent: '#D98A1B',
    es: {
      isFalla: true,
      year: 2023,
      artist: 'David Sánchez Llongo',
      commission: 'Exposición - Micer Mascó - A. Baca',
      commissionNumber: '22',
      motto: 'Kromàtica',
      category: 'grande',
      section: 'Sección Especial',
      award: '1º Premio Sección Especial 2023',
      neighborhood: 'El Pla del Real · Exposició',
      confidence: 'alta',
      confidenceScore: 96,
      fieldCertainty: { year: 'confirmado', artist: 'confirmado', commission: 'confirmado' },
      visualClues: [
        'Composición ascendente vibrante centrada en la explosión cromática y la luz, seña de identidad del taller de David Sánchez Llongo.',
        'Emplazamiento amplio del cruce de Micer Mascó con Arévalo Baca junto a los Jardines de Viveros.',
        'Acabados pictóricos de alto contraste y figuras centrales estilizadas premiadas en 2023.',
      ],
      summary:
        'Monumento ganador del Primer Premio de Sección Especial en las Fallas de 2023. Plantado por la comisión Exposición - Micer Mascó con el lema «Kromàtica», obra del artista fallero David Sánchez Llongo.',
      alternatives: [],
      sources: [
        {
          title: 'Junta Central Fallera · Palmarés 2023',
          url: 'https://www.fallas.com/',
        },
      ],
      providerUsed: 'gemini',
      modelUsed: 'gemini-2.5-flash',
      matchSource: 'ai_with_lens',
      searchGrounded: true,
      analyzedAt: '2026-03-19T12:00:00.000Z',
    },
    va: {
      isFalla: true,
      year: 2023,
      artist: 'David Sánchez Llongo',
      commission: 'Exposició - Micer Mascó - A. Baca',
      commissionNumber: '22',
      motto: 'Kromàtica',
      category: 'grande',
      section: 'Secció Especial',
      award: '1r Premi Secció Especial 2023',
      neighborhood: 'El Pla del Real · Exposició',
      confidence: 'alta',
      confidenceScore: 96,
      fieldCertainty: { year: 'confirmado', artist: 'confirmado', commission: 'confirmado' },
      visualClues: [
        'Composició ascendent vibrant centrada en l’explosió cromàtica i la llum, senya d’identitat del taller de David Sánchez Llongo.',
        'Emplaçament ampli de la cruïlla de Micer Mascó amb Arévalo Baca junt als Jardins de Vivers.',
        'Acabats pictòrics d’alt contrast i figures centrals estilitzades premiades en 2023.',
      ],
      summary:
        'Monument guanyador del Primer Premi de Secció Especial en les Falles de 2023. Plantat per la comissió Exposició - Micer Mascó amb el lema «Kromàtica», obra de l’artista faller David Sánchez Llongo.',
      alternatives: [],
      sources: [
        {
          title: 'Junta Central Fallera · Palmarés 2023',
          url: 'https://www.fallas.com/',
        },
      ],
      providerUsed: 'gemini',
      modelUsed: 'gemini-2.5-flash',
      matchSource: 'ai_with_lens',
      searchGrounded: true,
      analyzedAt: '2026-03-19T12:00:00.000Z',
    },
  },
  {
    id: 'ayuntamiento-2018',
    label: 'Plaza del Ayuntamiento · 2018',
    subtitle: 'Equilibri Universal · Okuda & Latorre y Sanz',
    accent: '#235A8C',
    es: {
      isFalla: true,
      year: 2018,
      artist: 'Latorre y Sanz (diseño de Okuda San Miguel)',
      commission: 'Plaza del Ayuntamiento (Falla Municipal)',
      commissionNumber: null,
      motto: 'Equilibri Universal',
      category: 'grande',
      section: 'Fuera de concurso (Falla Municipal)',
      award: null,
      neighborhood: 'Ciutat Vella · Sant Francesc',
      confidence: 'alta',
      confidenceScore: 99,
      fieldCertainty: { year: 'confirmado', artist: 'confirmado', commission: 'confirmado' },
      visualClues: [
        'Tótem geométrico multicolor de 24 metros con estética poligonal prismática inconfundible de Okuda San Miguel.',
        'Cabezas animales y humanas facetadas rematadas en equilibrio sobre la Plaza del Ayuntamiento.',
        'Arquitectura monumental de la plaza central de València visible en todo el perímetro.',
      ],
      summary:
        'Icónica falla municipal de 2018 titulada «Equilibri Universal», diseñada por Okuda San Miguel y construida por los artistas falleros Latorre y Sanz en la Plaza del Ayuntamiento de València.',
      alternatives: [],
      sources: [
        {
          title: 'Junta Central Fallera · Archivo Histórico',
          url: 'https://www.fallas.com/',
        },
      ],
      providerUsed: 'gemini',
      modelUsed: 'gemini-2.5-flash',
      matchSource: 'ai_with_lens',
      searchGrounded: true,
      analyzedAt: '2026-03-19T12:00:00.000Z',
    },
    va: {
      isFalla: true,
      year: 2018,
      artist: 'Latorre i Sanz (disseny d’Okuda San Miguel)',
      commission: 'Plaça de l’Ajuntament (Falla Municipal)',
      commissionNumber: null,
      motto: 'Equilibri Universal',
      category: 'grande',
      section: 'Fora de concurs (Falla Municipal)',
      award: null,
      neighborhood: 'Ciutat Vella · Sant Francesc',
      confidence: 'alta',
      confidenceScore: 99,
      fieldCertainty: { year: 'confirmado', artist: 'confirmado', commission: 'confirmado' },
      visualClues: [
        'Tòtem geomètric multicolor de 24 metres amb estètica poligonal prismàtica inconfusible d’Okuda San Miguel.',
        'Caps animals i humans facetats rematats en equilibri sobre la Plaça de l’Ajuntament.',
        'Arquitectura monumental de la plaça central de València visible en tot el perímetre.',
      ],
      summary:
        'Icònica falla municipal de 2018 titulada «Equilibri Universal», dissenyada per Okuda San Miguel i construïda pels artistes fallers Latorre i Sanz a la Plaça de l’Ajuntament de València.',
      alternatives: [],
      sources: [
        {
          title: 'Junta Central Fallera · Arxiu Històric',
          url: 'https://www.fallas.com/',
        },
      ],
      providerUsed: 'gemini',
      modelUsed: 'gemini-2.5-flash',
      matchSource: 'ai_with_lens',
      searchGrounded: true,
      analyzedAt: '2026-03-19T12:00:00.000Z',
    },
  },
];

export function getExampleResult(example: ExampleFalla, language: Language): FallaIdentification {
  return language === 'va' ? example.va : example.es;
}
