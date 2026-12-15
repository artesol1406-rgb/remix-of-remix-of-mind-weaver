/**
 * @license
 * Motor de Síntesis de Firmas Individuales por Descripción
 * Lenguaje Δ — Manual Maestro 2026.9.2
 * 
 * "No todos los objetos pueden tener la misma firma: la descripción es lo que genera la firma."
 * 
 * Cada objeto contiene una historia única de materia, desgaste, memoria y entrega.
 * Este sintetizador procesa la descripción en lenguaje natural y extrae un tensor canónico
 * individualizado a través de las 13 dimensiones Δ, generando especificaciones estructurales
 * no repetitivas con árboles anidados y tokens contextuales completos.
 */

import { DIMS, type DeltaDim, COL, DIM_NAMES } from './deltaParser.ts';
import { type CanonicalToken4, type CanonicalToken3 } from './contextualTokenEngine.ts';

export interface ObjectDescriptionInput {
  title: string;
  category?: 'Objeto' | 'Texto' | 'Imagen' | 'Audio' | 'Herramienta' | 'Reliquia';
  details?: string;
  origen?: string; // Ω: ¿Por qué se suelta? ¿Qué vacío deja?
  huella?: string; // M: ¿Cómo sirvió? ¿Qué tensión T resolvió?
  fuego?: string;  // E: ¿Hacia dónde va la energía / pasión ahora?
}

export interface DimensionProfile {
  dimension: DeltaDim;
  name: string;
  color: string;
  intensity: number;      // 0.05 a 0.98
  completionForm: 0 | 1 | 2; // F (0: Analogía, 1: Tensión activa, 2: Emergencia inédita)
  memory: 0 | 1 | 2;         // M (0: Inédito, 1: Memoria reciente, 2: Eco fractal)
  roleTendency: 'N' | 'D' | 'Context' | 'Motion';
  semanticWeight: number;
}

export interface IndividualSynthesizedSignature {
  hash: string;
  compactFormula: string;
  fullDeltaSpec: string;
  dimensionProfiles: Record<DeltaDim, DimensionProfile>;
  topEmissiveDims: DeltaDim[];   // Polos hacia N
  topReceptiveDims: DeltaDim[];  // Polos hacia D
  topContextDims: DeltaDim[];    // Polos en Context
  contextBracket: string;
  nodeNBracket: string;
  nodeDBracket: string;
  relationType: 'D ⊃ N' | 'N ↔ D' | 'N ⊃ D';
  breathType: 'φe ↔ φc' | 'φe (Exhalación)' | 'φc (Inhalación)';
  poeticInterpretation: string;
  dominantArchetype: string;
  fuegoVector: {
    dominantDim: DeltaDim;
    subDim: DeltaDim;
    intensity: number;
    description: string;
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// CAMPOS SEMÁNTICOS Y DETECTORES PARA LAS 13 DIMENSIONES Δ
// ─────────────────────────────────────────────────────────────────────────────

interface DimensionSemanticLexicon {
  keywords: string[];
  materials: string[];
  emotionalTones: string[];
  basePolarity: number; // +1 Emisor (N), -1 Receptor (D), 0 Neutro
}

const DIMENSION_LEXICONS: Record<DeltaDim, DimensionSemanticLexicon> = {
  'Ξ': {
    keywords: ['pausa', 'silencio', 'quietud', 'reposo', 'calma', 'respiro', 'espera', 'paz', 'inmóvil', 'vacilar', 'contemplar', 'intervalo'],
    materials: ['obsidiana', 'nieve', 'ceniza', 'algodón', 'niebla', 'aire'],
    emotionalTones: ['serenidad', 'alivio', 'desaceleración', 'tregua'],
    basePolarity: 0,
  },
  'Ω': {
    keywords: ['origen', 'fuente', 'raíz', 'primordial', 'inicio', 'semilla', 'nacimiento', 'madre', 'indistinción', 'útero', 'abismo', 'misterio'],
    materials: ['agua', 'barro', 'tierra virgen', 'plasma', 'humus'],
    emotionalTones: ['asombro', 'reverencia', 'desnudez', 'inocencia'],
    basePolarity: 0,
  },
  'S': {
    keywords: ['sistema', 'estructura', 'marco', 'caja', 'orden', 'red', 'organización', 'método', 'reloj', 'calendario', 'frontera', 'armazón', 'disciplina'],
    materials: ['hierro', 'acero', 'piedra', 'cristal', 'hueso', 'mármol', 'cuadrícula'],
    emotionalTones: ['seguridad', 'rigidez', 'certeza', 'control'],
    basePolarity: 0,
  },
  'R': {
    keywords: ['relación', 'vínculo', 'amigo', 'encuentro', 'abrazo', 'cuidado', 'amor', 'comunidad', 'puente', 'resonancia', 'escucha', 'compartir'],
    materials: ['lana', 'hilo', 'cuerda', 'madera entrelazada', 'arcilla cocida'],
    emotionalTones: ['ternura', 'gratitud', 'empatía', 'pertenencia'],
    basePolarity: -1,
  },
  'T': {
    keywords: ['tensión', 'fricción', 'conflicto', 'dolor', 'duda', 'miedo', 'herida', 'ansiedad', 'lucha', 'insomnio', 'esfuerzo', 'resistencia', 'presión'],
    materials: ['alambre', 'vidrio quebrado', 'espinas', 'carbón encendido', 'resorte'],
    emotionalTones: ['angustia', 'desafío', 'urgencia', 'desgarro'],
    basePolarity: -1,
  },
  'E': {
    keywords: ['expansión', 'fuego', 'pasión', 'crecimiento', 'vida', 'flujo', 'amor incondicional', 'florecer', 'entusiasmo', 'alegría', 'generosidad', 'luz'],
    materials: ['sol', 'madera viva', 'oro', 'savia', 'vela encendida', 'resina'],
    emotionalTones: ['júbilo', 'plenitud', 'vitalidad', 'arrebato'],
    basePolarity: 1,
  },
  'φe': {
    keywords: ['exhalar', 'emitir', 'radiar', 'música', 'canto', 'onda', 'verso', 'dispersar', 'aire libre', 'eco', 'viento', 'vibración', 'sonido'],
    materials: ['viento', 'cobre sonoro', 'campana', 'tela ligera', 'aroma'],
    emotionalTones: ['liberación', 'desahogo', 'ligereza', 'apertura'],
    basePolarity: 1,
  },
  'φc': {
    keywords: ['inhalar', 'gestar', 'replegar', 'guardar', 'contener', 'anidar', 'proteger', 'íntimo', 'secreto', 'madurar', 'condensar', 'concentrar'],
    materials: ['nido', 'corteza', 'cera', 'cuero', 'manta', 'terciopelo'],
    emotionalTones: ['recogimiento', 'cobijo', 'maternidad', 'densidad'],
    basePolarity: -1,
  },
  'A': {
    keywords: ['acción', 'hacer', 'construir', 'forjar', 'tallar', 'caminar', 'esculpir', 'trabajo', 'oficio', 'artesanía', 'mover', 'transformar', 'paso'],
    materials: ['martillo', 'cincel', 'garras', 'músculo', 'herramienta', 'tinta'],
    emotionalTones: ['determinación', 'voluntad', 'vigor', 'coraje'],
    basePolarity: 1,
  },
  'F': {
    keywords: ['foco', 'atención', 'mirada', 'lente', 'estrella', 'prisma', 'vértice', 'precisión', 'centro', 'observar', 'detalle', 'aguja', 'rayo'],
    materials: ['lente', 'brújula', 'astrolabio', 'aguja de coser', 'diamante'],
    emotionalTones: ['claridad', 'lucidez', 'fascinación', 'agudeza'],
    basePolarity: 1,
  },
  'M': {
    keywords: ['memoria', 'huella', 'recuerdo', 'pasado', 'historia', 'archivo', 'anotación', 'cicatriz', 'antiguo', 'herencia', 'legado', 'añoranza'],
    materials: ['papel amarillento', 'pergamino', 'fósil', 'patina de bronce', 'fotografía'],
    emotionalTones: ['nostalgia', 'sabiduría', 'pesadumbre', 'veneración'],
    basePolarity: -1,
  },
  'V': {
    keywords: ['vacío', 'soltar', 'desprender', 'despejar', 'desapego', 'ceder', 'hueco', 'limpiar', 'desnudar', 'abandonar', 'entregar', 'olvidar'],
    materials: ['cuenco vacío', 'ventana abierta', 'espejo sin reflejo', 'cielo claro'],
    emotionalTones: ['desprendimiento', 'paz profunda', 'ingravidez', 'despojo'],
    basePolarity: -1,
  },
  '∇': {
    keywords: ['pliegue', 'curvatura', 'sendero', 'viaje', 'relieve', 'ondulación', 'inflexión', 'frontera móvil', 'transición', 'horizonte', 'quebrada'],
    materials: ['mapa', 'cordillera', 'origami', 'ola de mar', 'espiral'],
    emotionalTones: ['vértigo', 'curiosidad', 'asombro topológico', 'fluidez'],
    basePolarity: 1,
  },
};

/**
 * Genera un hash pseudo-aleatorio pero determinista basado en el texto del objeto
 */
function hashString(str: string): string {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    hash = (hash << 5) - hash + str.charCodeAt(i);
    hash |= 0;
  }
  const hex = Math.abs(hash).toString(16).padStart(6, '0').slice(-6);
  return `#nodo-${hex}`;
}

/**
 * Sintetiza dinámicamente una firma canónica Δ a partir de la descripción única de cualquier objeto.
 */
export function synthesizeIndividualSignature(input: ObjectDescriptionInput): IndividualSynthesizedSignature {
  const fullText = [
    input.title || '',
    input.category || '',
    input.details || '',
    input.origen || '',
    input.huella || '',
    input.fuego || '',
  ].join(' ').toLowerCase();

  const textHash = hashString(fullText || 'cristal-vacio');
  const profiles: Partial<Record<DeltaDim, DimensionProfile>> = {};

  // 1. Evaluar pesos semánticos y presencias para cada una de las 13 dimensiones
  DIMS.forEach((dim) => {
    const lexicon = DIMENSION_LEXICONS[dim];
    let matches = 0;

    lexicon.keywords.forEach((kw) => {
      const regex = new RegExp(`\\b${kw}`, 'gi');
      const count = (fullText.match(regex) || []).length;
      matches += count * 1.5;
    });

    lexicon.materials.forEach((mat) => {
      const regex = new RegExp(`\\b${mat}`, 'gi');
      const count = (fullText.match(regex) || []).length;
      matches += count * 2.0;
    });

    lexicon.emotionalTones.forEach((tone) => {
      const regex = new RegExp(`\\b${tone}`, 'gi');
      const count = (fullText.match(regex) || []).length;
      matches += count * 1.8;
    });

    // Criterios contextuales específicos de Módulo 1 (Origen Ω, Huella M, Fuego E)
    if (dim === 'Ω' && input.origen && input.origen.length > 5) matches += 2.0;
    if (dim === 'V' && (fullText.includes('solt') || fullText.includes('vací') || fullText.includes('desprend'))) matches += 2.5;
    if (dim === 'M' && input.huella && input.huella.length > 5) matches += 2.0;
    if (dim === 'T' && (fullText.includes('tensión') || fullText.includes('miedo') || fullText.includes('dolor') || fullText.includes('insomnio'))) matches += 2.8;
    if (dim === 'E' && input.fuego && input.fuego.length > 5) matches += 3.0;

    // Dispersión sutil con base en la entropía del hash del texto para evitar firmas genéricas planas
    const charCodeVal = (textHash.charCodeAt(DIMS.indexOf(dim) % textHash.length) % 20) / 100;
    const baseRaw = matches > 0 ? Math.min(0.96, 0.40 + matches * 0.12 + charCodeVal) : Math.max(0.08, 0.15 + charCodeVal * 0.6);

    // Forma de completitud F (0: Analogía, 1: Tensión activa, 2: Emergencia inédita)
    let completionForm: 0 | 1 | 2 = 1;
    if (baseRaw > 0.85 || (dim === 'E' && fullText.includes('pasión')) || (dim === 'V' && fullText.includes('san'))) {
      completionForm = 2;
    } else if (baseRaw < 0.35 || lexicon.basePolarity === 0) {
      completionForm = 0;
    }

    // Memoria M (0: Inédito, 1: Memoria reciente, 2: Eco fractal)
    let memory: 0 | 1 | 2 = 1;
    if (fullText.includes('año') || fullText.includes('tiempo') || fullText.includes('antiguo') || fullText.includes('siempre')) {
      memory = 2;
    } else if (fullText.includes('ahora') || fullText.includes('nuevo') || fullText.includes('hoy') || fullText.includes('inédito')) {
      memory = 0;
    }

    // Rol de polaridad sugerido
    let roleTendency: 'N' | 'D' | 'Context' | 'Motion' = 'Context';
    if (dim === 'E' || dim === 'F' || dim === 'A' || dim === 'φe') {
      roleTendency = 'N';
    } else if (dim === 'Ω' || dim === 'V' || dim === 'M' || dim === 'T' || dim === 'φc') {
      roleTendency = 'D';
    }

    profiles[dim] = {
      dimension: dim,
      name: DIM_NAMES[dim] || dim,
      color: COL[dim] || '#8890ad',
      intensity: parseFloat(baseRaw.toFixed(2)),
      completionForm,
      memory,
      roleTendency,
      semanticWeight: matches,
    };
  });

  const fullProfiles = profiles as Record<DeltaDim, DimensionProfile>;

  // 2. Jerarquizar polos Emisores (N) y Receptivos (D)
  const emissiveCandidates: DeltaDim[] = ['E', 'F', 'φe', 'A', '∇', 'S'];
  const receptiveCandidates: DeltaDim[] = ['Ω', 'V', 'M', 'T', 'φc', 'R', 'Ξ'];

  const sortedEmissive = [...emissiveCandidates].sort(
    (a, b) => fullProfiles[b].intensity - fullProfiles[a].intensity
  );
  const sortedReceptive = [...receptiveCandidates].sort(
    (a, b) => fullProfiles[b].intensity - fullProfiles[a].intensity
  );

  const dominantEmissive = sortedEmissive[0] || 'E';
  const subEmissive = sortedEmissive[1] || 'F';
  const thirdEmissive = sortedEmissive[2] || 'φe';

  const dominantReceptive = sortedReceptive[0] || 'Ω';
  const subReceptive = sortedReceptive[1] || 'V';
  const thirdReceptive = sortedReceptive[2] || 'M';
  const fourthReceptive = sortedReceptive[3] || 'T';

  // 3. Construir Árbol de Contexto Individualizado
  // Dependiendo de si la materia es mineral/estructural (S, M, ∇) o etérea/relacional (Ω, R, E, φe)
  const isStructural = fullProfiles['S'].intensity > 0.6 || fullProfiles['M'].intensity > 0.6;
  const isAcousticOrFluid = fullProfiles['φe'].intensity > 0.6 || fullProfiles['R'].intensity > 0.6;

  let contextBracket = '';
  let topContextDims: DeltaDim[] = [];
  if (isAcousticOrFluid) {
    contextBracket = 'Ξ { Ω { R { E { φe { V { ∇ } } } } } }';
    topContextDims = ['Ω', 'R', 'E', 'φe', 'V', '∇'];
  } else if (isStructural) {
    contextBracket = 'Ξ { S { M { T { φc { ∇ { V } } } } } }';
    topContextDims = ['S', 'M', 'T', 'φc', '∇', 'V'];
  } else {
    contextBracket = 'Ξ { S { M { R { φc { V { T { E { ∇ } } } } } } } }';
    topContextDims = ['S', 'M', 'R', 'φc', 'V', 'T', 'E', '∇'];
  }

  // 4. Construir Nodos N y D Individualizados
  const nodeNBracket = `Ξ { ${dominantEmissive} { ${subEmissive} { ${thirdEmissive} } } }`;
  const nodeDBracket = `Ξ { ${dominantReceptive} { ${subReceptive} { ${thirdReceptive} { ${fourthReceptive} } } } }`;

  // Fórmula Compacta de Trayectoria
  const compactFormula = `Ξ { ${dominantReceptive} { ${subReceptive} { ${thirdReceptive} { ${fourthReceptive} } } } } + Ξ { ${dominantEmissive} { ${subEmissive} } }`;

  // Relación y Respiración
  const relationType: 'D ⊃ N' | 'N ↔ D' | 'N ⊃ D' =
    fullProfiles[dominantReceptive].intensity > fullProfiles[dominantEmissive].intensity ? 'D ⊃ N' : 'N ↔ D';
  const breathType: 'φe ↔ φc' | 'φe (Exhalación)' | 'φc (Inhalación)' =
    fullProfiles['φe'].intensity > fullProfiles['φc'].intensity ? 'φe (Exhalación)' : 'φe ↔ φc';

  // 5. Generar Bloques Canónicos de Tokens (Token4 y Token3)
  const nTokens = [
    `(${dominantEmissive}, ${fullProfiles[dominantEmissive].intensity.toFixed(2)}, ${fullProfiles[dominantEmissive].completionForm}, ${fullProfiles[dominantEmissive].memory})`,
    `(${subEmissive}, ${fullProfiles[subEmissive].intensity.toFixed(2)}, ${fullProfiles[subEmissive].completionForm}, ${fullProfiles[subEmissive].memory})`,
    `(${thirdEmissive}, ${fullProfiles[thirdEmissive].intensity.toFixed(2)}, ${fullProfiles[thirdEmissive].completionForm}, ${fullProfiles[thirdEmissive].memory})`,
  ].join('; ');

  const dTokens = [
    `(${dominantReceptive}, ${fullProfiles[dominantReceptive].intensity.toFixed(2)}, ${fullProfiles[dominantReceptive].completionForm}, ${fullProfiles[dominantReceptive].memory})`,
    `(${subReceptive}, ${fullProfiles[subReceptive].intensity.toFixed(2)}, ${fullProfiles[subReceptive].completionForm}, ${fullProfiles[subReceptive].memory})`,
    `(${thirdReceptive}, ${fullProfiles[thirdReceptive].intensity.toFixed(2)}, ${fullProfiles[thirdReceptive].completionForm}, ${fullProfiles[thirdReceptive].memory})`,
    `(${fourthReceptive}, ${fullProfiles[fourthReceptive].intensity.toFixed(2)}, ${fullProfiles[fourthReceptive].completionForm}, ${fullProfiles[fourthReceptive].memory})`,
  ].join('; ');

  const contextTokens = topContextDims
    .slice(0, 4)
    .map(
      (d) => `(${d}, ${fullProfiles[d].intensity.toFixed(2)}, ${fullProfiles[d].completionForm}, ${fullProfiles[d].memory})`
    )
    .join('; ');

  const motionTokens = [
    `(Ξ, 0.00, 2)`,
    `(${dominantReceptive}, ${fullProfiles[dominantReceptive].intensity.toFixed(2)}, ${fullProfiles[dominantReceptive].completionForm})`,
    `(${subReceptive}, ${fullProfiles[subReceptive].intensity.toFixed(2)}, ${fullProfiles[subReceptive].completionForm})`,
    `(${dominantEmissive}, ${fullProfiles[dominantEmissive].intensity.toFixed(2)}, ${fullProfiles[dominantEmissive].completionForm})`,
    `(${subEmissive}, ${fullProfiles[subEmissive].intensity.toFixed(2)}, ${fullProfiles[subEmissive].completionForm})`,
  ].join('; ');

  const fullDeltaSpec = `[Context: ${contextBracket}]
[Center: N ↔ D]
[Anchor: N → ruta 0,0 (${thirdEmissive}) | D → ruta 0,0 (${thirdReceptive})]
[N: ${nodeNBracket}]
[D: ${nodeDBracket}]
[Relation: ${relationType}]
[Breath: ${breathType}]
[N Tokens] → ${nTokens}
[D Tokens] → ${dTokens}
[Context Token] → ${contextTokens}
[Motion: ${motionTokens}]
[Detail: High]`;

  // 6. Síntesis Poética y Arquetípica
  let dominantArchetype = `${DIM_NAMES[dominantEmissive].split('/')[0].trim()} enraizado en ${DIM_NAMES[dominantReceptive].split('/')[0].trim()}`;
  if (dominantEmissive === 'E' && subEmissive === 'F') {
    dominantArchetype = 'Foco Vital Dinámico / Semilla de Fuego (E{F})';
  } else if (dominantEmissive === 'E' && subEmissive === 'φe') {
    dominantArchetype = 'Resonancia Sonora y Verbo Libre (E{φe})';
  } else if (dominantEmissive === 'E' && subEmissive === 'A') {
    dominantArchetype = 'Demiurgia / Oficio de Transformación (E{A})';
  } else if (dominantEmissive === 'A' && subEmissive === '∇') {
    dominantArchetype = 'Geodésica Artesanal / Navegación del Relieve (A{∇})';
  }

  const poeticInterpretation = `La tensión de «${input.title || 'este objeto'}» fue acogida en el contenedor de memoria [${thirdReceptive}], transmutando la densidad en vaciamiento activo [${subReceptive}]. La energía liberada se proyecta en [${dominantEmissive}{${subEmissive}}] como un foco que ilumina sin retener.`;

  return {
    hash: textHash,
    compactFormula,
    fullDeltaSpec,
    dimensionProfiles: fullProfiles,
    topEmissiveDims: sortedEmissive.slice(0, 3),
    topReceptiveDims: sortedReceptive.slice(0, 4),
    topContextDims,
    contextBracket,
    nodeNBracket,
    nodeDBracket,
    relationType,
    breathType,
    poeticInterpretation,
    dominantArchetype,
    fuegoVector: {
      dominantDim: dominantEmissive,
      subDim: subEmissive,
      intensity: fullProfiles[dominantEmissive].intensity,
      description: `Orientado hacia ${DIM_NAMES[dominantEmissive]} con armónico en ${DIM_NAMES[subEmissive]}`,
    },
  };
}

/**
 * Alias canónico para la síntesis determinista de firmas a partir de la descripción.
 */
export const synthesizeDeltaSignatureFromDescription = synthesizeIndividualSignature;
