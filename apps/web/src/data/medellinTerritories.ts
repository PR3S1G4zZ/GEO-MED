// Catálogo territorial oficial del Distrito Especial de Medellín
// Fuente: Servicios oficiales ArcGIS Distrito Especial de Medellín
//   - COMUNAS_CORREGIMIENTOS (16 comunas + 5 corregimientos)
//   - Planeac_Barrio_Vereda_DM (249 barrios oficiales con BARR_DIST = 'BARRIO')
// Nota: Corregimientos como Santa Elena (90) no cuentan con barrios urbanos oficiales;
//       su división rural por veredas queda documentada como requisito pendiente institucional.

export interface ComunaCorregimiento {
  codigo: string;
  nombre: string;
  identifica: string;
  tipo: 'comuna' | 'corregimiento';
}

export interface BarrioOficial {
  codigo: string;
  comuna_codigo: string;
  nombre: string;
  tipo_oficial: 'BARRIO';
}

export const COMUNAS_CORREGIMIENTOS: readonly ComunaCorregimiento[] = [
  {
    "codigo": "01",
    "nombre": "Popular",
    "identifica": "Comuna 1",
    "tipo": "comuna"
  },
  {
    "codigo": "02",
    "nombre": "Santa Cruz",
    "identifica": "Comuna 2",
    "tipo": "comuna"
  },
  {
    "codigo": "03",
    "nombre": "Manrique",
    "identifica": "Comuna 3",
    "tipo": "comuna"
  },
  {
    "codigo": "04",
    "nombre": "Aranjuez",
    "identifica": "Comuna 4",
    "tipo": "comuna"
  },
  {
    "codigo": "05",
    "nombre": "Castilla",
    "identifica": "Comuna 5",
    "tipo": "comuna"
  },
  {
    "codigo": "06",
    "nombre": "Doce de Octubre",
    "identifica": "Comuna 6",
    "tipo": "comuna"
  },
  {
    "codigo": "07",
    "nombre": "Robledo",
    "identifica": "Comuna 7",
    "tipo": "comuna"
  },
  {
    "codigo": "08",
    "nombre": "Villa Hermosa",
    "identifica": "Comuna 8",
    "tipo": "comuna"
  },
  {
    "codigo": "09",
    "nombre": "Buenos Aires",
    "identifica": "Comuna 9",
    "tipo": "comuna"
  },
  {
    "codigo": "10",
    "nombre": "La Candelaria",
    "identifica": "Comuna 10",
    "tipo": "comuna"
  },
  {
    "codigo": "11",
    "nombre": "Laureles Estadio",
    "identifica": "Comuna 11",
    "tipo": "comuna"
  },
  {
    "codigo": "12",
    "nombre": "La América",
    "identifica": "Comuna 12",
    "tipo": "comuna"
  },
  {
    "codigo": "13",
    "nombre": "San Javier",
    "identifica": "Comuna 13",
    "tipo": "comuna"
  },
  {
    "codigo": "14",
    "nombre": "El Poblado",
    "identifica": "Comuna 14",
    "tipo": "comuna"
  },
  {
    "codigo": "15",
    "nombre": "Guayabal",
    "identifica": "Comuna 15",
    "tipo": "comuna"
  },
  {
    "codigo": "16",
    "nombre": "Belén",
    "identifica": "Comuna 16",
    "tipo": "comuna"
  },
  {
    "codigo": "50",
    "nombre": "Corregimiento de San Sebastián de Palmitas",
    "identifica": "Corregimiento 50",
    "tipo": "corregimiento"
  },
  {
    "codigo": "60",
    "nombre": "Corregimiento de San Cristóbal",
    "identifica": "Corregimiento 60",
    "tipo": "corregimiento"
  },
  {
    "codigo": "70",
    "nombre": "Corregimiento de Altavista",
    "identifica": "Corregimiento 70",
    "tipo": "corregimiento"
  },
  {
    "codigo": "80",
    "nombre": "Corregimiento de San Antonio de Prado",
    "identifica": "Corregimiento 80",
    "tipo": "corregimiento"
  },
  {
    "codigo": "90",
    "nombre": "Corregimiento de Santa Elena",
    "identifica": "Corregimiento 90",
    "tipo": "corregimiento"
  }
] as const;

export const BARRIOS_OFICIALES: readonly BarrioOficial[] = [
  {
    "codigo": "0101",
    "comuna_codigo": "01",
    "nombre": "Santo Domingo Savio No.1",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "0102",
    "comuna_codigo": "01",
    "nombre": "Santo Domingo Savio No.2",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "0103",
    "comuna_codigo": "01",
    "nombre": "Popular",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "0104",
    "comuna_codigo": "01",
    "nombre": "Granizal",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "0105",
    "comuna_codigo": "01",
    "nombre": "Moscú No.2",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "0106",
    "comuna_codigo": "01",
    "nombre": "Villa Guadalupe",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "0107",
    "comuna_codigo": "01",
    "nombre": "San Pablo",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "0108",
    "comuna_codigo": "01",
    "nombre": "El Compromiso",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "0109",
    "comuna_codigo": "01",
    "nombre": "Aldea Pablo VI",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "0110",
    "comuna_codigo": "01",
    "nombre": "La Esperanza No.2",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "0111",
    "comuna_codigo": "01",
    "nombre": "La Avanzada",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "0112",
    "comuna_codigo": "01",
    "nombre": "Carpinelo",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "0201",
    "comuna_codigo": "02",
    "nombre": "La Isla",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "0202",
    "comuna_codigo": "02",
    "nombre": "Playón de Los Comuneros",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "0203",
    "comuna_codigo": "02",
    "nombre": "Pablo VI",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "0204",
    "comuna_codigo": "02",
    "nombre": "La Frontera",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "0205",
    "comuna_codigo": "02",
    "nombre": "La Francia",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "0206",
    "comuna_codigo": "02",
    "nombre": "Andalucía",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "0207",
    "comuna_codigo": "02",
    "nombre": "Villa del Socorro",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "0208",
    "comuna_codigo": "02",
    "nombre": "Villa Niza",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "0209",
    "comuna_codigo": "02",
    "nombre": "Moscú No.1",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "0210",
    "comuna_codigo": "02",
    "nombre": "Santa Cruz",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "0211",
    "comuna_codigo": "02",
    "nombre": "La Rosa",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "0301",
    "comuna_codigo": "03",
    "nombre": "La Salle",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "0302",
    "comuna_codigo": "03",
    "nombre": "Las Granjas",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "0303",
    "comuna_codigo": "03",
    "nombre": "Campo Valdés No.2",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "0304",
    "comuna_codigo": "03",
    "nombre": "Santa Inés",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "0305",
    "comuna_codigo": "03",
    "nombre": "El Raizal",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "0306",
    "comuna_codigo": "03",
    "nombre": "El Pomar",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "0307",
    "comuna_codigo": "03",
    "nombre": "Manrique Central No.2",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "0308",
    "comuna_codigo": "03",
    "nombre": "Manrique Oriental",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "0309",
    "comuna_codigo": "03",
    "nombre": "Versalles No.1",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "0310",
    "comuna_codigo": "03",
    "nombre": "Versalles No.2",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "0311",
    "comuna_codigo": "03",
    "nombre": "La Cruz",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "0312",
    "comuna_codigo": "03",
    "nombre": "Oriente",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "0313",
    "comuna_codigo": "03",
    "nombre": "María Cano-Carambolas",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "0314",
    "comuna_codigo": "03",
    "nombre": "San José La Cima No.1",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "0315",
    "comuna_codigo": "03",
    "nombre": "San José La Cima No.2",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "0401",
    "comuna_codigo": "04",
    "nombre": "Berlin",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "0402",
    "comuna_codigo": "04",
    "nombre": "San Isidro",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "0403",
    "comuna_codigo": "04",
    "nombre": "Palermo",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "0404",
    "comuna_codigo": "04",
    "nombre": "Bermejal-Los Alamos",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "0405",
    "comuna_codigo": "04",
    "nombre": "Moravia",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "0407",
    "comuna_codigo": "04",
    "nombre": "Sevilla",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "0408",
    "comuna_codigo": "04",
    "nombre": "San Pedro",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "0409",
    "comuna_codigo": "04",
    "nombre": "Manrique Central No.1",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "0410",
    "comuna_codigo": "04",
    "nombre": "Campo Valdés No.1",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "0411",
    "comuna_codigo": "04",
    "nombre": "Las Esmeraldas",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "0412",
    "comuna_codigo": "04",
    "nombre": "La piñuela",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "0413",
    "comuna_codigo": "04",
    "nombre": "Aranjuez",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "0414",
    "comuna_codigo": "04",
    "nombre": "Brasilia",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "0415",
    "comuna_codigo": "04",
    "nombre": "Miranda",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "0501",
    "comuna_codigo": "05",
    "nombre": "Toscana",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "0502",
    "comuna_codigo": "05",
    "nombre": "Las Brisas",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "0503",
    "comuna_codigo": "05",
    "nombre": "Florencia",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "0504",
    "comuna_codigo": "05",
    "nombre": "Tejelo",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "0505",
    "comuna_codigo": "05",
    "nombre": "Boyacá",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "0507",
    "comuna_codigo": "05",
    "nombre": "Héctor Abad Gómez",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "0508",
    "comuna_codigo": "05",
    "nombre": "Belalcázar",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "0509",
    "comuna_codigo": "05",
    "nombre": "Girardot",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "0510",
    "comuna_codigo": "05",
    "nombre": "Tricentenario",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "0511",
    "comuna_codigo": "05",
    "nombre": "Castilla",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "0513",
    "comuna_codigo": "05",
    "nombre": "Francisco Antonio Zea",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "0514",
    "comuna_codigo": "05",
    "nombre": "Alfonso López",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "0517",
    "comuna_codigo": "05",
    "nombre": "Caribe",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "0519",
    "comuna_codigo": "05",
    "nombre": "El Progreso",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "0601",
    "comuna_codigo": "06",
    "nombre": "Santander",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "0602",
    "comuna_codigo": "06",
    "nombre": "Doce de Octubre No.1",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "0603",
    "comuna_codigo": "06",
    "nombre": "Doce de Octubre No.2",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "0604",
    "comuna_codigo": "06",
    "nombre": "Pedregal",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "0605",
    "comuna_codigo": "06",
    "nombre": "La Esperanza",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "0606",
    "comuna_codigo": "06",
    "nombre": "San Martín de Porres",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "0607",
    "comuna_codigo": "06",
    "nombre": "Kennedy",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "0608",
    "comuna_codigo": "06",
    "nombre": "Picacho",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "0609",
    "comuna_codigo": "06",
    "nombre": "Picachito",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "0610",
    "comuna_codigo": "06",
    "nombre": "Mirador del Doce",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "0611",
    "comuna_codigo": "06",
    "nombre": "Progreso No.2",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "0612",
    "comuna_codigo": "06",
    "nombre": "El Triunfo",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "0702",
    "comuna_codigo": "07",
    "nombre": "B. Cerro El Volador",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "0703",
    "comuna_codigo": "07",
    "nombre": "San Germán",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "0705",
    "comuna_codigo": "07",
    "nombre": "Facultad de Minas U. Nacional",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "0706",
    "comuna_codigo": "07",
    "nombre": "La Pilarica",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "0707",
    "comuna_codigo": "07",
    "nombre": "Bosques de San Pablo",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "0708",
    "comuna_codigo": "07",
    "nombre": "Altamira",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "0709",
    "comuna_codigo": "07",
    "nombre": "Córdoba",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "0710",
    "comuna_codigo": "07",
    "nombre": "Lopez de  Mesa",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "0711",
    "comuna_codigo": "07",
    "nombre": "El Diamante",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "0712",
    "comuna_codigo": "07",
    "nombre": "Aures No.2",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "0713",
    "comuna_codigo": "07",
    "nombre": "Aures No.1",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "0714",
    "comuna_codigo": "07",
    "nombre": "Bello Horizonte",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "0715",
    "comuna_codigo": "07",
    "nombre": "Villa Flora",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "0716",
    "comuna_codigo": "07",
    "nombre": "Palenque",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "0717",
    "comuna_codigo": "07",
    "nombre": "Robledo",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "0718",
    "comuna_codigo": "07",
    "nombre": "El Cucaracho",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "0719",
    "comuna_codigo": "07",
    "nombre": "Fuente Clara",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "0720",
    "comuna_codigo": "07",
    "nombre": "Santa Margarita",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "0722",
    "comuna_codigo": "07",
    "nombre": "Olaya Herrera",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "0723",
    "comuna_codigo": "07",
    "nombre": "Pajarito",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "0724",
    "comuna_codigo": "07",
    "nombre": "Monteclaro",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "0725",
    "comuna_codigo": "07",
    "nombre": "Nueva Villa de La Iguaná",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "0801",
    "comuna_codigo": "08",
    "nombre": "Villa Hermosa",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "0802",
    "comuna_codigo": "08",
    "nombre": "La Mansión",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "0803",
    "comuna_codigo": "08",
    "nombre": "San Miguel",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "0804",
    "comuna_codigo": "08",
    "nombre": "La Ladera",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "0805",
    "comuna_codigo": "08",
    "nombre": "Batallón Girardot",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "0806",
    "comuna_codigo": "08",
    "nombre": "LLanaditas",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "0807",
    "comuna_codigo": "08",
    "nombre": "Los Mangos",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "0808",
    "comuna_codigo": "08",
    "nombre": "Enciso",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "0809",
    "comuna_codigo": "08",
    "nombre": "Sucre",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "0810",
    "comuna_codigo": "08",
    "nombre": "El Pinal",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "0811",
    "comuna_codigo": "08",
    "nombre": "Trece de Noviembre",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "0812",
    "comuna_codigo": "08",
    "nombre": "La Libertad",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "0813",
    "comuna_codigo": "08",
    "nombre": "Villatina",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "0814",
    "comuna_codigo": "08",
    "nombre": "San Antonio",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "0815",
    "comuna_codigo": "08",
    "nombre": "Las Estancias",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "0816",
    "comuna_codigo": "08",
    "nombre": "Villa Turbay",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "0817",
    "comuna_codigo": "08",
    "nombre": "La Sierra",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "0819",
    "comuna_codigo": "08",
    "nombre": "Villa Lilliam",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "0901",
    "comuna_codigo": "09",
    "nombre": "Juan Pablo II",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "0902",
    "comuna_codigo": "09",
    "nombre": "Barrios de Jesús",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "0903",
    "comuna_codigo": "09",
    "nombre": "Bomboná No.2",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "0904",
    "comuna_codigo": "09",
    "nombre": "Los Cerros El Vergel",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "0905",
    "comuna_codigo": "09",
    "nombre": "Alejandro Echavarría",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "0906",
    "comuna_codigo": "09",
    "nombre": "Barrio Caicedo",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "0907",
    "comuna_codigo": "09",
    "nombre": "Buenos Aires",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "0908",
    "comuna_codigo": "09",
    "nombre": "Miraflores",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "0909",
    "comuna_codigo": "09",
    "nombre": "Cataluña",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "0910",
    "comuna_codigo": "09",
    "nombre": "La Milagrosa",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "0911",
    "comuna_codigo": "09",
    "nombre": "Gerona",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "0912",
    "comuna_codigo": "09",
    "nombre": "El Salvador",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "0913",
    "comuna_codigo": "09",
    "nombre": "Loreto",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "0914",
    "comuna_codigo": "09",
    "nombre": "Asomadera No.1",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "0915",
    "comuna_codigo": "09",
    "nombre": "Asomadera No.2",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "0916",
    "comuna_codigo": "09",
    "nombre": "Asomadera No.3",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "0917",
    "comuna_codigo": "09",
    "nombre": "Ocho de Marzo",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "1001",
    "comuna_codigo": "10",
    "nombre": "Prado",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "1003",
    "comuna_codigo": "10",
    "nombre": "Jesús Nazareno",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "1004",
    "comuna_codigo": "10",
    "nombre": "El Chagualo",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "1005",
    "comuna_codigo": "10",
    "nombre": "Estación Villa",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "1006",
    "comuna_codigo": "10",
    "nombre": "San Benito",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "1007",
    "comuna_codigo": "10",
    "nombre": "Guayaquil",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "1008",
    "comuna_codigo": "10",
    "nombre": "Corazón de Jesús",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "1011",
    "comuna_codigo": "10",
    "nombre": "Calle Nueva",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "1012",
    "comuna_codigo": "10",
    "nombre": "Perpetuo Socorro",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "1013",
    "comuna_codigo": "10",
    "nombre": "Barrio Colón",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "1014",
    "comuna_codigo": "10",
    "nombre": "Las Palmas",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "1015",
    "comuna_codigo": "10",
    "nombre": "Bomboná No.1",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "1016",
    "comuna_codigo": "10",
    "nombre": "Boston",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "1017",
    "comuna_codigo": "10",
    "nombre": "Los Ángeles",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "1018",
    "comuna_codigo": "10",
    "nombre": "Villa Nueva",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "1019",
    "comuna_codigo": "10",
    "nombre": "La Candelaria",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "1020",
    "comuna_codigo": "10",
    "nombre": "San Diego",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "1101",
    "comuna_codigo": "11",
    "nombre": "Carlos E. Restrepo",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "1102",
    "comuna_codigo": "11",
    "nombre": "Suramericana",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "1103",
    "comuna_codigo": "11",
    "nombre": "Naranjal",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "1104",
    "comuna_codigo": "11",
    "nombre": "San Joaquín",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "1105",
    "comuna_codigo": "11",
    "nombre": "Los Conquistadores",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "1107",
    "comuna_codigo": "11",
    "nombre": "Bolivariana",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "1108",
    "comuna_codigo": "11",
    "nombre": "Laureles",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "1109",
    "comuna_codigo": "11",
    "nombre": "Las Acacias",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "1110",
    "comuna_codigo": "11",
    "nombre": "La Castellana",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "1111",
    "comuna_codigo": "11",
    "nombre": "Lorena",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "1112",
    "comuna_codigo": "11",
    "nombre": "El Velódromo",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "1113",
    "comuna_codigo": "11",
    "nombre": "Estadio",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "1114",
    "comuna_codigo": "11",
    "nombre": "Los Colores",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "1115",
    "comuna_codigo": "11",
    "nombre": "Cuarta Brigada",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "1117",
    "comuna_codigo": "11",
    "nombre": "Florida Nueva",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "1201",
    "comuna_codigo": "12",
    "nombre": "Ferrini",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "1202",
    "comuna_codigo": "12",
    "nombre": "Calasanz",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "1203",
    "comuna_codigo": "12",
    "nombre": "Los Pinos",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "1204",
    "comuna_codigo": "12",
    "nombre": "La América",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "1205",
    "comuna_codigo": "12",
    "nombre": "La Floresta",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "1206",
    "comuna_codigo": "12",
    "nombre": "Santa Lucía",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "1207",
    "comuna_codigo": "12",
    "nombre": "El Danubio",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "1208",
    "comuna_codigo": "12",
    "nombre": "Campo Alegre",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "1209",
    "comuna_codigo": "12",
    "nombre": "Santa Mónica",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "1210",
    "comuna_codigo": "12",
    "nombre": "Barrio Cristóbal",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "1211",
    "comuna_codigo": "12",
    "nombre": "Simón Bolívar",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "1212",
    "comuna_codigo": "12",
    "nombre": "Santa Teresita",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "1213",
    "comuna_codigo": "12",
    "nombre": "Calasanz Parte Alta",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "1301",
    "comuna_codigo": "13",
    "nombre": "El Pesebre",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "1302",
    "comuna_codigo": "13",
    "nombre": "Blanquizal",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "1303",
    "comuna_codigo": "13",
    "nombre": "Santa Rosa de Lima",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "1304",
    "comuna_codigo": "13",
    "nombre": "Los Alcázares",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "1305",
    "comuna_codigo": "13",
    "nombre": "Metropolitano",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "1306",
    "comuna_codigo": "13",
    "nombre": "La Pradera",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "1307",
    "comuna_codigo": "13",
    "nombre": "Juan XXIII La Quiebra",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "1308",
    "comuna_codigo": "13",
    "nombre": "San Javier No.2",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "1309",
    "comuna_codigo": "13",
    "nombre": "San Javier No.1",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "1310",
    "comuna_codigo": "13",
    "nombre": "Veinte de Julio",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "1311",
    "comuna_codigo": "13",
    "nombre": "Belencito",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "1312",
    "comuna_codigo": "13",
    "nombre": "Betania",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "1313",
    "comuna_codigo": "13",
    "nombre": "El Corazón",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "1314",
    "comuna_codigo": "13",
    "nombre": "Las Independencias",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "1315",
    "comuna_codigo": "13",
    "nombre": "Nuevos Conquistadores",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "1316",
    "comuna_codigo": "13",
    "nombre": "El Salado",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "1317",
    "comuna_codigo": "13",
    "nombre": "Eduardo Santos",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "1318",
    "comuna_codigo": "13",
    "nombre": "Antonio Nariño",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "1319",
    "comuna_codigo": "13",
    "nombre": "El Socorro",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "1401",
    "comuna_codigo": "14",
    "nombre": "Barrio Colombia",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "1403",
    "comuna_codigo": "14",
    "nombre": "Villa Carlota",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "1404",
    "comuna_codigo": "14",
    "nombre": "Castropol",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "1405",
    "comuna_codigo": "14",
    "nombre": "Lalinde",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "1406",
    "comuna_codigo": "14",
    "nombre": "Las Lomas No.1",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "1407",
    "comuna_codigo": "14",
    "nombre": "Las Lomas No.2",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "1408",
    "comuna_codigo": "14",
    "nombre": "Altos del Poblado",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "1409",
    "comuna_codigo": "14",
    "nombre": "El Tesoro",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "1410",
    "comuna_codigo": "14",
    "nombre": "Los Naranjos",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "1411",
    "comuna_codigo": "14",
    "nombre": "Los Balsos No.1",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "1412",
    "comuna_codigo": "14",
    "nombre": "San Lucas",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "1413",
    "comuna_codigo": "14",
    "nombre": "El Diamante No.2",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "1414",
    "comuna_codigo": "14",
    "nombre": "El Castillo",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "1415",
    "comuna_codigo": "14",
    "nombre": "Los Balsos No.2",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "1416",
    "comuna_codigo": "14",
    "nombre": "Alejandría",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "1417",
    "comuna_codigo": "14",
    "nombre": "La Florida",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "1418",
    "comuna_codigo": "14",
    "nombre": "El Poblado",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "1419",
    "comuna_codigo": "14",
    "nombre": "Manila",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "1420",
    "comuna_codigo": "14",
    "nombre": "Astorga",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "1421",
    "comuna_codigo": "14",
    "nombre": "Patio Bonito",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "1422",
    "comuna_codigo": "14",
    "nombre": "La Aguacatala",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "1423",
    "comuna_codigo": "14",
    "nombre": "Santa María de Los Ángeles",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "1502",
    "comuna_codigo": "15",
    "nombre": "Tenche",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "1503",
    "comuna_codigo": "15",
    "nombre": "Trinidad",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "1504",
    "comuna_codigo": "15",
    "nombre": "Santa Fé",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "1507",
    "comuna_codigo": "15",
    "nombre": "Campo Amor",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "1509",
    "comuna_codigo": "15",
    "nombre": "Cristo Rey",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "1510",
    "comuna_codigo": "15",
    "nombre": "Guayabal",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "1511",
    "comuna_codigo": "15",
    "nombre": "La Colina",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "1601",
    "comuna_codigo": "16",
    "nombre": "Fátima",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "1602",
    "comuna_codigo": "16",
    "nombre": "Rosales",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "1603",
    "comuna_codigo": "16",
    "nombre": "Belén",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "1604",
    "comuna_codigo": "16",
    "nombre": "Granada",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "1605",
    "comuna_codigo": "16",
    "nombre": "San Bernardo",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "1606",
    "comuna_codigo": "16",
    "nombre": "Las Playas",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "1607",
    "comuna_codigo": "16",
    "nombre": "Diego Echavarría",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "1608",
    "comuna_codigo": "16",
    "nombre": "La Mota",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "1609",
    "comuna_codigo": "16",
    "nombre": "La Hondonada",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "1610",
    "comuna_codigo": "16",
    "nombre": "El Rincón",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "1611",
    "comuna_codigo": "16",
    "nombre": "La Loma de Los Bernal",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "1612",
    "comuna_codigo": "16",
    "nombre": "La Gloria",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "1613",
    "comuna_codigo": "16",
    "nombre": "Altavista",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "1614",
    "comuna_codigo": "16",
    "nombre": "La Palma",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "1615",
    "comuna_codigo": "16",
    "nombre": "Los Alpes",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "1616",
    "comuna_codigo": "16",
    "nombre": "Las Violetas",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "1617",
    "comuna_codigo": "16",
    "nombre": "Las Mercedes",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "1618",
    "comuna_codigo": "16",
    "nombre": "Nueva Villa del Aburrá",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "1619",
    "comuna_codigo": "16",
    "nombre": "Miravalle",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "1620",
    "comuna_codigo": "16",
    "nombre": "El Nogal-Los Almendros",
    "tipo_oficial": "BARRIO"
  },
  {
    "codigo": "1621",
    "comuna_codigo": "16",
    "nombre": "Cerro Nutibara",
    "tipo_oficial": "BARRIO"
  }
] as const;

export function getBarriosByComuna(comunaCodigo: string): BarrioOficial[] {
  return BARRIOS_OFICIALES.filter((b) => b.comuna_codigo === comunaCodigo);
}

export function getTerritorioByCodigo(comunaCodigo: string): ComunaCorregimiento | undefined {
  return COMUNAS_CORREGIMIENTOS.find((c) => c.codigo === comunaCodigo);
}

export function getBarrioByCodigo(barrioCodigo: string): BarrioOficial | undefined {
  return BARRIOS_OFICIALES.find((b) => b.codigo === barrioCodigo);
}
