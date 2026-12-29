import type { FallaIdentification, GalleryPhoto, Language } from '../types';

export interface ExampleFalla {
  id: string;
  label: string;
  year: number;
  photoUrl: string;
  photoPageUrl: string;
  gallery: GalleryPhoto[];
  base: Omit<FallaIdentification, 'summary' | 'visualClues' | 'section' | 'award'>;
  localized: Record<
    Language,
    {
      commission?: string;
      section: string | null;
      award: string | null;
      summary: string;
      visualClues: string[];
    }
  >;
}

export const EXAMPLE_FALLAS: ExampleFalla[] = [
  {
    id: 'ayuntamiento-2022',
    label: 'Ayuntamiento · 2022',
    year: 2022,
    photoUrl:
      'https://upload.wikimedia.org/wikipedia/commons/thumb/3/32/Falla_Pla%C3%A7a_de_l%27Ajuntament._Protegeix_all%C3%B2_que_estimes_02.jpg/500px-Falla_Pla%C3%A7a_de_l%27Ajuntament._Protegeix_all%C3%B2_que_estimes_02.jpg',
    photoPageUrl:
      'https://commons.wikimedia.org/wiki/File:Falla_Pla%C3%A7a_de_l%27Ajuntament._Protegeix_all%C3%B2_que_estimes_02.jpg',
    gallery: [
      {
        imageUrl:
          'https://upload.wikimedia.org/wikipedia/commons/thumb/3/32/Falla_Pla%C3%A7a_de_l%27Ajuntament._Protegeix_all%C3%B2_que_estimes_02.jpg/500px-Falla_Pla%C3%A7a_de_l%27Ajuntament._Protegeix_all%C3%B2_que_estimes_02.jpg',
        fullImageUrl:
          'https://upload.wikimedia.org/wikipedia/commons/3/32/Falla_Pla%C3%A7a_de_l%27Ajuntament._Protegeix_all%C3%B2_que_estimes_02.jpg',
        pageUrl:
          'https://commons.wikimedia.org/wiki/File:Falla_Pla%C3%A7a_de_l%27Ajuntament._Protegeix_all%C3%B2_que_estimes_02.jpg',
        title: 'Plaza del Ayuntamiento · 2022',
        sourceLabel: 'Wikimedia Commons',
        isSketch: false,
      },
      {
        imageUrl:
          'https://upload.wikimedia.org/wikipedia/commons/thumb/c/c9/Falla_Pla%C3%A7a_de_l%27Ajuntament_2022.jpg/500px-Falla_Pla%C3%A7a_de_l%27Ajuntament_2022.jpg',
        fullImageUrl:
          'https://upload.wikimedia.org/wikipedia/commons/c/c9/Falla_Pla%C3%A7a_de_l%27Ajuntament_2022.jpg',
        pageUrl: 'https://commons.wikimedia.org/wiki/File:Falla_Pla%C3%A7a_de_l%27Ajuntament_2022.jpg',
        title: 'Plaza del Ayuntamiento · 2022',
        sourceLabel: 'Wikimedia Commons',
        isSketch: false,
      },
    ],
    base: {
      isFalla: true,
      year: 2022,
      artist: 'Alejandro Santaeulalia & Vicente Llácer (Dulk)',
      commission: 'Plaza del Ayuntamiento (Falla Municipal)',
      commissionNumber: null,
      motto: 'Protegeix allò que estimes',
      category: 'grande',
      neighborhood: 'Ciutat Vella · Sant Francesc',
      confidence: 'alta',
      confidenceScore: 98,
      fieldCertainty: { year: 'confirmado', artist: 'confirmado', commission: 'confirmado' },
      alternatives: [],
      sources: [],
      providerUsed: 'gemini',
      modelUsed: 'gemini-3.5-flash-lite',
      matchSource: 'ai_with_lens',
      searchGrounded: true,
      analyzedAt: '2026-03-19T12:00:00.000Z',
    },
    localized: {
      es: {
        section: 'Fuera de concurso (Falla Municipal)',
        award: null,
        summary:
          'Falla municipal plantada en la Plaza del Ayuntamiento en 2022 bajo el lema «Protegeix allò que estimes», diseñada por Dulk y realizada por Alejandro Santaeulalia y Vicente Llácer.',
        visualClues: [
          'Osa polar monumental rodeada de fauna amenazada con el estilo surrealista de Dulk.',
          'Entorno de la Plaza del Ayuntamiento de València con el edificio consistorial al fondo.',
        ],
      },
      va: {
        section: 'Fora de concurs (Falla Municipal)',
        award: null,
        summary:
          'Falla municipal plantada a la Plaça de l’Ajuntament en 2022 amb el lema «Protegeix allò que estimes», dissenyada per Dulk i realitzada per Alejandro Santaeulalia i Vicente Llácer.',
        visualClues: [
          'Óssa polar monumental envoltada de fauna amenaçada amb l’estil surrealista de Dulk.',
          'Entorn de la Plaça de l’Ajuntament de València amb l’edifici consistorial al fons.',
        ],
      },
      en: {
        section: 'Out of competition (Municipal Falla)',
        award: null,
        summary:
          'Municipal falla erected in Plaza del Ayuntamiento in 2022 under the motto "Protegeix allò que estimes", designed by street artist Dulk and built by Alejandro Santaeulalia and Vicente Llácer.',
        visualClues: [
          'Monumental polar bear surrounded by endangered wildlife in Dulk’s signature surreal style.',
          'València City Hall Square architecture visible in the background.',
        ],
      },
      fr: {
        section: 'Hors concours (Falla Municipale)',
        award: null,
        summary:
          'Falla municipale installée sur la Plaza del Ayuntamiento en 2022 sous la devise « Protegeix allò que estimes », dessinée par Dulk et réalisée par Alejandro Santaeulalia et Vicente Llácer.',
        visualClues: [
          'Ourse polaire monumentale entourée d’animaux menacés dans le style surréaliste de Dulk.',
          'Architecture emblématique de la Plaza del Ayuntamiento de València en arrière-plan.',
        ],
      },
      de: {
        section: 'Außer Konkurrenz (Städtische Falla)',
        award: null,
        summary:
          'Städtische Falla von 2022 auf der Plaza del Ayuntamiento unter dem Motto „Protegeix allò que estimes“, entworfen von Dulk und umgesetzt von Alejandro Santaeulalia und Vicente Llácer.',
        visualClues: [
          'Monumentale Eisbärin umgeben von bedrohten Tierarten in Dulks surrealem Stil.',
          'Architektur der Plaza del Ayuntamiento von València im Hintergrund.',
        ],
      },
      it: {
        section: 'Fuori concorso (Falla Municipale)',
        award: null,
        summary:
          'Falla municipale allestita in Plaza del Ayuntamiento nel 2022 con il motto «Protegeix allò que estimes», disegnata da Dulk e realizzata da Alejandro Santaeulalia e Vicente Llácer.',
        visualClues: [
          'Orsa polare monumentale circondata da fauna minacciata nello stile surreale di Dulk.',
          'Architettura di Plaza del Ayuntamiento di València sullo sfondo.',
        ],
      },
    },
  },
  {
    id: 'exposicion-2023',
    label: 'Exposición · 2023',
    year: 2023,
    photoUrl:
      'https://upload.wikimedia.org/wikipedia/commons/thumb/9/92/Exposici%C3%B3_MMXXIII_-_01.jpg/500px-Exposici%C3%B3_MMXXIII_-_01.jpg',
    photoPageUrl: 'https://commons.wikimedia.org/wiki/File:Exposici%C3%B3_MMXXIII_-_01.jpg',
    gallery: [
      {
        imageUrl:
          'https://upload.wikimedia.org/wikipedia/commons/thumb/9/92/Exposici%C3%B3_MMXXIII_-_01.jpg/500px-Exposici%C3%B3_MMXXIII_-_01.jpg',
        fullImageUrl:
          'https://upload.wikimedia.org/wikipedia/commons/9/92/Exposici%C3%B3_MMXXIII_-_01.jpg',
        pageUrl: 'https://commons.wikimedia.org/wiki/File:Exposici%C3%B3_MMXXIII_-_01.jpg',
        title: 'Exposición - Micer Mascó · 2023',
        sourceLabel: 'Wikimedia Commons',
        isSketch: false,
      },
      {
        imageUrl:
          'https://upload.wikimedia.org/wikipedia/commons/thumb/6/68/Exposici%C3%B3_MMXXIII_-_02.jpg/500px-Exposici%C3%B3_MMXXIII_-_02.jpg',
        fullImageUrl:
          'https://upload.wikimedia.org/wikipedia/commons/6/68/Exposici%C3%B3_MMXXIII_-_02.jpg',
        pageUrl: 'https://commons.wikimedia.org/wiki/File:Exposici%C3%B3_MMXXIII_-_02.jpg',
        title: 'Exposición - Micer Mascó · 2023',
        sourceLabel: 'Wikimedia Commons',
        isSketch: false,
      },
      {
        imageUrl:
          'https://upload.wikimedia.org/wikipedia/commons/thumb/1/16/Exposici%C3%B3_MMXXIII_-_03.jpg/500px-Exposici%C3%B3_MMXXIII_-_03.jpg',
        fullImageUrl:
          'https://upload.wikimedia.org/wikipedia/commons/1/16/Exposici%C3%B3_MMXXIII_-_03.jpg',
        pageUrl: 'https://commons.wikimedia.org/wiki/File:Exposici%C3%B3_MMXXIII_-_03.jpg',
        title: 'Exposición - Micer Mascó · 2023',
        sourceLabel: 'Wikimedia Commons',
        isSketch: false,
      },
    ],
    base: {
      isFalla: true,
      year: 2023,
      artist: 'David Sánchez Llongo',
      commission: 'Exposición - Micer Mascó - A. Baca',
      commissionNumber: '22',
      motto: 'Kromàtica',
      category: 'grande',
      neighborhood: 'El Pla del Real · Exposició',
      confidence: 'alta',
      confidenceScore: 96,
      fieldCertainty: { year: 'confirmado', artist: 'confirmado', commission: 'confirmado' },
      alternatives: [],
      sources: [],
      providerUsed: 'gemini',
      modelUsed: 'gemini-3.5-flash-lite',
      matchSource: 'ai_with_lens',
      searchGrounded: true,
      analyzedAt: '2026-03-19T12:00:00.000Z',
    },
    localized: {
      es: {
        section: 'Sección Especial',
        award: '1º Premio Sección Especial 2023',
        summary:
          'Ganadora del Primer Premio de Sección Especial en 2023. Plantada por Exposición - Micer Mascó con el lema «Kromàtica», obra de David Sánchez Llongo.',
        visualClues: [
          'Composición ascendente vibrante centrada en el color, sello del taller de David Sánchez Llongo.',
          'Cruce amplio de Micer Mascó con Arévalo Baca junto a los Jardines de Viveros.',
        ],
      },
      va: {
        section: 'Secció Especial',
        award: '1r Premi Secció Especial 2023',
        summary:
          'Guanyadora del Primer Premi de Secció Especial en 2023. Plantada per Exposició - Micer Mascó amb el lema «Kromàtica», obra de David Sánchez Llongo.',
        visualClues: [
          'Composició ascendent vibrant centrada en el color, segell de David Sánchez Llongo.',
          'Cruïlla àmplia de Micer Mascó amb Arévalo Baca junt als Jardins de Vivers.',
        ],
      },
      en: {
        section: 'Special Section',
        award: '1st Prize Special Section 2023',
        summary:
          'Winner of the 2023 Special Section First Prize. Commissioned by Exposición - Micer Mascó under the motto "Kromàtica", created by artist David Sánchez Llongo.',
        visualClues: [
          'Vibrant upward composition celebrating color, hallmark of David Sánchez Llongo’s workshop.',
          'Wide intersection of Micer Mascó and Arévalo Baca near Viveros Gardens.',
        ],
      },
      fr: {
        section: 'Section Spéciale',
        award: '1er Prix Section Spéciale 2023',
        summary:
          'Lauréate du Premier Prix de Section Spéciale en 2023. Présentée par Exposición - Micer Mascó sous la devise « Kromàtica », œuvre de David Sánchez Llongo.',
        visualClues: [
          'Composition verticale vibrante centrée sur la couleur, signature de David Sánchez Llongo.',
          'Carrefour Micer Mascó / Arévalo Baca près des Jardins de Viveros.',
        ],
      },
      de: {
        section: 'Sección Especial',
        award: '1. Preis Sección Especial 2023',
        summary:
          'Gewinnerin des 1. Preises der Sección Especial 2023. Aufgestellt von Exposición - Micer Mascó unter dem Motto „Kromàtica“, gestaltet von David Sánchez Llongo.',
        visualClues: [
          'Farbintensive, aufstrebende Komposition im typischen Stil von David Sánchez Llongo.',
          'Kreuzung Micer Mascó / Arévalo Baca nahe den Viveros-Gärten.',
        ],
      },
      it: {
        section: 'Sezione Speciale',
        award: '1º Premio Sezione Speciale 2023',
        summary:
          'Vincitrice del Primo Premio della Sezione Speciale 2023. Realizzata per Exposición - Micer Mascó con il motto «Kromàtica», opera di David Sánchez Llongo.',
        visualClues: [
          'Composizione verticale esplosiva centrata sul colore, firma di David Sánchez Llongo.',
          'Incrocio tra Micer Mascó e Arévalo Baca vicino ai Giardini di Viveros.',
        ],
      },
    },
  },
  {
    id: 'ayuntamiento-2018',
    label: 'Ayuntamiento · 2018',
    year: 2018,
    photoUrl:
      'https://upload.wikimedia.org/wikipedia/commons/thumb/1/11/Falla_Ayuntamiento_2018_07.jpg/500px-Falla_Ayuntamiento_2018_07.jpg',
    photoPageUrl: 'https://commons.wikimedia.org/wiki/File:Falla_Ayuntamiento_2018_07.jpg',
    gallery: [
      {
        imageUrl:
          'https://upload.wikimedia.org/wikipedia/commons/thumb/1/11/Falla_Ayuntamiento_2018_07.jpg/500px-Falla_Ayuntamiento_2018_07.jpg',
        fullImageUrl:
          'https://upload.wikimedia.org/wikipedia/commons/1/11/Falla_Ayuntamiento_2018_07.jpg',
        pageUrl: 'https://commons.wikimedia.org/wiki/File:Falla_Ayuntamiento_2018_07.jpg',
        title: 'Plaza del Ayuntamiento · 2018',
        sourceLabel: 'Wikimedia Commons',
        isSketch: false,
      },
      {
        imageUrl:
          'https://upload.wikimedia.org/wikipedia/commons/thumb/0/06/Falla.Okuda_San_Miguel.png/500px-Falla.Okuda_San_Miguel.png',
        fullImageUrl:
          'https://upload.wikimedia.org/wikipedia/commons/0/06/Falla.Okuda_San_Miguel.png',
        pageUrl: 'https://commons.wikimedia.org/wiki/File:Falla.Okuda_San_Miguel.png',
        title: 'Plaza del Ayuntamiento · 2018 (Okuda San Miguel)',
        sourceLabel: 'Wikimedia Commons',
        isSketch: false,
      },
    ],
    base: {
      isFalla: true,
      year: 2018,
      artist: 'Latorre y Sanz (Okuda San Miguel)',
      commission: 'Plaza del Ayuntamiento (Falla Municipal)',
      commissionNumber: null,
      motto: 'Equilibri Universal',
      category: 'grande',
      neighborhood: 'Ciutat Vella · Sant Francesc',
      confidence: 'alta',
      confidenceScore: 99,
      fieldCertainty: { year: 'confirmado', artist: 'confirmado', commission: 'confirmado' },
      alternatives: [],
      sources: [],
      providerUsed: 'gemini',
      modelUsed: 'gemini-3.5-flash-lite',
      matchSource: 'ai_with_lens',
      searchGrounded: true,
      analyzedAt: '2026-03-19T12:00:00.000Z',
    },
    localized: {
      es: {
        section: 'Fuera de concurso (Falla Municipal)',
        award: null,
        summary:
          'Falla municipal de 2018 titulada «Equilibri Universal», diseñada por Okuda San Miguel y construida por los artistas falleros Latorre y Sanz en la Plaza del Ayuntamiento.',
        visualClues: [
          'Tótem geométrico multicolor de 24 metros con estética poligonal de Okuda San Miguel.',
          'Arquitectura de la Plaza del Ayuntamiento visible en todo el perímetro.',
        ],
      },
      va: {
        section: 'Fora de concurs (Falla Municipal)',
        award: null,
        summary:
          'Falla municipal de 2018 titulada «Equilibri Universal», dissenyada per Okuda San Miguel i construïda per Latorre i Sanz a la Plaça de l’Ajuntament.',
        visualClues: [
          'Tòtem geomètric multicolor de 24 metres amb estètica poligonal d’Okuda San Miguel.',
          'Arquitectura de la Plaça de l’Ajuntament visible al voltant.',
        ],
      },
      en: {
        section: 'Out of competition (Municipal Falla)',
        award: null,
        summary:
          'Iconic 2018 municipal falla titled "Equilibri Universal", designed by Okuda San Miguel and built by Latorre y Sanz in Plaza del Ayuntamiento.',
        visualClues: [
          '24-meter multicolored geometric totem in Okuda San Miguel’s polygonal style.',
          'València City Hall Square surrounding the monument.',
        ],
      },
      fr: {
        section: 'Hors concours (Falla Municipale)',
        award: null,
        summary:
          'Falla municipale emblématique de 2018 intitulée « Equilibri Universal », conçue par Okuda San Miguel et construite par Latorre y Sanz sur la Plaza del Ayuntamiento.',
        visualClues: [
          'Totem géométrique multicolore de 24 mètres au style polygonal d’Okuda San Miguel.',
          'Architecture de la Plaza del Ayuntamiento tout autour du monument.',
        ],
      },
      de: {
        section: 'Außer Konkurrenz (Städtische Falla)',
        award: null,
        summary:
          'Ikonische städtische Falla von 2018 mit dem Titel „Equilibri Universal“, entworfen von Okuda San Miguel und gebaut von Latorre y Sanz auf der Plaza del Ayuntamiento.',
        visualClues: [
          '24 Meter hohes buntes geometrisches Totem im Polygon-Stil von Okuda San Miguel.',
          'Gebäude der Plaza del Ayuntamiento rund um das Monument.',
        ],
      },
      it: {
        section: 'Fuori concorso (Falla Municipale)',
        award: null,
        summary:
          'Iconica falla municipale del 2018 intitolata «Equilibri Universal», disegnata da Okuda San Miguel e realizzata da Latorre y Sanz in Plaza del Ayuntamiento.',
        visualClues: [
          'Totem geometrico multicolore di 24 metri nello stile poligonale di Okuda San Miguel.',
          'Architettura di Plaza del Ayuntamiento intorno al monumento.',
        ],
      },
    },
  },
];

export function getExampleLabel(example: ExampleFalla, language: Language): string {
  if (example.id === 'exposicion-2023') {
    return language === 'va' ? 'Exposició · 2023' : 'Exposición · 2023';
  }
  const cityHallByLang: Record<Language, string> = {
    es: 'Ayuntamiento',
    va: 'Ajuntament',
    en: 'City Hall',
    fr: 'Ayuntamiento',
    de: 'Rathausplatz',
    it: 'Ayuntamiento',
  };
  return `${cityHallByLang[language] ?? 'Ayuntamiento'} · ${example.year}`;
}

export function getExampleResult(example: ExampleFalla, language: Language): FallaIdentification {
  const loc = example.localized[language] ?? example.localized.es;
  const vaCommission =
    example.id === 'exposicion-2023'
      ? 'Exposició - Misser Mascó - A. Baca'
      : "Plaça de l'Ajuntament (Falla Municipal)";
  return {
    ...example.base,
    commission: language === 'va' ? vaCommission : example.base.commission,
    section: loc.section,
    award: loc.award,
    summary: loc.summary,
    visualClues: loc.visualClues,
    confirmedGallery: example.gallery,
  };
}
