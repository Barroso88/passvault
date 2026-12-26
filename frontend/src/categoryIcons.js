// Which picture a category gets: the real logo for a known brand, a 3D object for a known theme,
// and a stable 3D object for any other name. A picture chosen by hand always wins.

// Labels in Portuguese, English and Spanish.
export const CATEGORY_BRANDS = {
  alexa: ['Alexa', 'Alexa', 'Alexa'],
  apple: ['Apple', 'Apple', 'Apple'],
  bitwarden: ['Bitwarden', 'Bitwarden', 'Bitwarden'],
  ctt: ['CTT', 'CTT', 'CTT'],
  financas: ['Portal das Finanças', 'Portuguese tax office', 'Hacienda portuguesa'],
  'home-assistant': ['Home Assistant', 'Home Assistant', 'Home Assistant'],
  meo: ['MEO', 'MEO', 'MEO'],
  microsoft: ['Microsoft', 'Microsoft', 'Microsoft'],
  nos: ['NOS', 'NOS', 'NOS'],
  playstation: ['PlayStation', 'PlayStation', 'PlayStation'],
  samsung: ['Samsung', 'Samsung', 'Samsung'],
  'seguranca-social': ['Segurança Social', 'Portuguese social security', 'Seguridad Social portuguesa'],
};

export const CATEGORY_OBJECTS = {
  'shopping-cart': ['Carrinho de compras', 'Shopping cart', 'Carrito'],
  'shopping-bags': ['Sacos de compras', 'Shopping bags', 'Bolsas'],
  bank: ['Banco', 'Bank', 'Banco'],
  'credit-card': ['Cartão', 'Card', 'Tarjeta'],
  'currency-btc': ['Criptomoeda', 'Crypto', 'Criptomoneda'],
  umbrella: ['Guarda-chuva', 'Umbrella', 'Paraguas'],
  buildings: ['Edifício público', 'Public building', 'Edificio público'],
  briefcase: ['Pasta de trabalho', 'Briefcase', 'Maletín'],
  clipboard: ['Prancheta', 'Clipboard', 'Portapapeles'],
  memo: ['Notas', 'Memo', 'Notas'],
  'envelope-simple': ['Envelope', 'Envelope', 'Sobre'],
  postbox: ['Marco do correio', 'Postbox', 'Buzón'],
  package: ['Caixa', 'Box', 'Caja'],
  users: ['Balão de conversa', 'Speech bubble', 'Globo de diálogo'],
  handshake: ['Aperto de mão', 'Handshake', 'Apretón de manos'],
  popcorn: ['Pipocas', 'Popcorn', 'Palomitas'],
  'monitor-play': ['Televisão', 'Television', 'Televisión'],
  guitar: ['Guitarra', 'Guitar', 'Guitarra'],
  'studio-microphone': ['Microfone', 'Microphone', 'Micrófono'],
  'game-controller': ['Comando de jogos', 'Game controller', 'Mando de juego'],
  joystick: ['Joystick', 'Joystick', 'Joystick'],
  camera: ['Câmara', 'Camera', 'Cámara'],
  'artist-palette': ['Paleta', 'Palette', 'Paleta'],
  robot: ['Robô', 'Robot', 'Robot'],
  code: ['Computador', 'Computer', 'Ordenador'],
  printer: ['Impressora', 'Printer', 'Impresora'],
  'device-mobile': ['Telemóvel', 'Mobile phone', 'Móvil'],
  'telephone-receiver': ['Telefone', 'Telephone', 'Teléfono'],
  'satellite-antenna': ['Antena', 'Satellite dish', 'Antena'],
  'wifi-high': ['Globo', 'Globe', 'Globo'],
  cloud: ['Nuvem', 'Cloud', 'Nube'],
  magnet: ['Íman', 'Magnet', 'Imán'],
  'locked-with-key': ['Cadeado', 'Padlock', 'Candado'],
  'shield-check': ['Escudo', 'Shield', 'Escudo'],
  key: ['Chave', 'Key', 'Llave'],
  house: ['Casa', 'House', 'Casa'],
  'house-with-garden': ['Casa com jardim', 'House with garden', 'Casa con jardín'],
  'light-bulb': ['Lâmpada', 'Light bulb', 'Bombilla'],
  lightning: ['Raio', 'Lightning', 'Rayo'],
  'hammer-and-wrench': ['Ferramentas', 'Tools', 'Herramientas'],
  car: ['Carro', 'Car', 'Coche'],
  'airplane-tilt': ['Avião', 'Airplane', 'Avión'],
  compass: ['Bússola', 'Compass', 'Brújula'],
  'fork-knife': ['Hambúrguer', 'Hamburger', 'Hamburguesa'],
  'hot-beverage': ['Bebida quente', 'Hot drink', 'Bebida caliente'],
  heartbeat: ['Saúde', 'Health', 'Salud'],
  barbell: ['Sapatilha', 'Running shoe', 'Zapatilla'],
  'graduation-cap': ['Chapéu de curso', 'Graduation cap', 'Birrete'],
  books: ['Livros', 'Books', 'Libros'],
  newspaper: ['Jornal', 'Newspaper', 'Periódico'],
  'baby-bottle': ['Biberão', 'Baby bottle', 'Biberón'],
  'dog-face': ['Cão', 'Dog', 'Perro'],
  'potted-plant': ['Planta', 'Plant', 'Planta'],
  gift: ['Presente', 'Gift', 'Regalo'],
  star: ['Estrela', 'Star', 'Estrella'],
  'gem-stone': ['Diamante', 'Gem', 'Diamante'],
  rocket: ['Foguetão', 'Rocket', 'Cohete'],
};

const has = (record, key) => Object.prototype.hasOwnProperty.call(record, key);
export const isBrandIcon = (key) => has(CATEGORY_BRANDS, key);
const isKnownIcon = (key) => isBrandIcon(key) || has(CATEGORY_OBJECTS, key);

// Matched in order against the name in lower case without accents (PT / EN / ES).
const RULES = [
  // Brands
  [/\balexa\b/, 'alexa'],
  [/\b(apple|icloud|itunes)\b/, 'apple'],
  [/\bbitwarden\b/, 'bitwarden'],
  [/\bctt\b/, 'ctt'],
  [/^(portal das )?financas$|autoridade tributaria/, 'financas'],
  [/\bhome ?assistant\b/, 'home-assistant'],
  [/\bmeo\b/, 'meo'],
  [/\b(microsoft|office ?365)\b/, 'microsoft'],
  [/^nos\b/, 'nos'],
  [/\bplay ?station\b|\bps[345n]\b|\bpsn\b/, 'playstation'],
  [/\bsamsung\b/, 'samsung'],
  [/\bseguranca social\b/, 'seguranca-social'],
  // Themes
  [/\b(ai|ia)\b|inteligencia artificial|artificial intelligence|chatgpt|openai/, 'robot'],
  [/\b(compra|venda|compraventa) de\b/, 'shopping-bags'],
  [/shop|compra|loja|\bstore|tienda|market\b|mercado|amazon/, 'shopping-cart'],
  [/cripto|crypto|bitcoin|wallet|carteira/, 'currency-btc'],
  [/\bsegur[oa]s?\b|insurance/, 'umbrella'],
  [/financ|\bbanc|\bbank|invest|dinheiro|money|dinero|imposto|\btax|poupan|saving/, 'bank'],
  [/cartao|cartoes|\bcards?\b|tarjeta/, 'credit-card'],
  [/condomin/, 'key'],
  [/\bgov|\bestado\b|\bportal|servicos? publico|\bpublic\b|autarqu|camara municipal|tribunal/, 'buildings'],
  [/partilh|\bshar(e|ed|ing)\b|compartid|compartir/, 'handshake'],
  [/social|\bredes?\b|facebook|instagram|twitter|tiktok|linkedin|whatsapp|telegram|discord|amig|friends|familia|family/, 'users'],
  [/legenda|subtit|\bnotas?\b|\bnotes?\b/, 'memo'],
  [/torrent/, 'magnet'],
  [/usenet/, 'newspaper'],
  [/tv\b|televis/, 'monitor-play'],
  [/stream|video|filme|movie|pelicula|\bseries?\b|netflix|cinema|\bcine\b/, 'popcorn'],
  [/music|spotify|guitar/, 'guitar'],
  [/audio|podcast|radio/, 'studio-microphone'],
  [/\bgam(e|es|ing)\b|\bjogos?\b|juego|steam|xbox|nintendo/, 'game-controller'],
  [/\bwork|trabalho|trabajo|emprego|\bjobs?\b|office|escritorio|empresa|business|negocio|profission/, 'briefcase'],
  [/\bcorreios\b|encomenda|postal/, 'postbox'],
  [/mail|\bcorreio\b|\bcorreo\b|inbox|outlook/, 'envelope-simple'],
  [/viag|viaj|travel|ferias|vacation|hotel|\bvoos?\b|flight|booking|turismo/, 'airplane-tilt'],
  [/\bbebe|\bbaby|\bfilh[oa]/, 'baby-bottle'],
  [/animais|mascota|\bpets?\b|veterin/, 'dog-face'],
  [/saude|salud|health|medic|hospital|farmac|clinica|doctor|dentist/, 'heartbeat'],
  [/educ|escola|escuela|school|\buni\b|universi|\bcurso|course|estudo|study|formacao|learn/, 'graduation-cap'],
  [/livro|\blibros?\b|\bbooks?\b|leitura|kindle/, 'books'],
  [/smart ?home|domotica|(casa|hogar) inteligente/, 'light-bulb'],
  [/jardim|jardin|garden|planta/, 'potted-plant'],
  [/\bobras?\b|ferrament|herramient|\btools?\b|bricol|reparac/, 'hammer-and-wrench'],
  [/\bcasas?\b|\bhome\b|\bhouse|\bhogar\b|imobili|habita|\brent|arrend/, 'house'],
  [/\bvpn\b/, 'locked-with-key'],
  [/internet|wi-?fi|router|network|dominio|domain|website|\bsites?\b/, 'wifi-high'],
  [/telecom|operadora|telefone|telefono|vodafone/, 'telephone-receiver'],
  [/\bcarros?\b|\bcars?\b|\bcoche|\bauto(movel|movil)?\b|veicul|vehic|transport|\buber\b|combust/, 'car'],
  [/\bcafes?\b|coffee/, 'hot-beverage'],
  [/comida|\bfood|restaur|delivery|cozinha|cocina|recipe|receita|receta/, 'fork-knife'],
  [/\bfoto|photo|camera|imagem|imagen|\bimage/, 'camera'],
  [/design|\bartes?\b|\barts?\b/, 'artist-palette'],
  [/cloud|nuvem|\bnube\b|backup|storage|\bdrive\b|hosting/, 'cloud'],
  [/server|servidor|\bnas\b|unraid|computador|ordenador|\bpc\b/, 'code'],
  [/\bdev|\bcode|codigo|program|github|\bgit\b|\btech|\bapi\b/, 'code'],
  [/seguranca|seguridad|security|privacy|privaci|antivirus|\b2fa\b/, 'shield-check'],
  [/\bphone|telemovel|\bmovil|\bmobile|\bapps?\b/, 'device-mobile'],
  [/impressora|impresora|printer/, 'printer'],
  [/noticia|\bnews|jornal|revista|magazine|\bblog/, 'newspaper'],
  [/presente|\bgift|oferta|regalo|cupao|cupon|coupon|voucher/, 'gift'],
  [/fitness|\bgym\b|ginasio|gimnasio|desporto|deporte|\bsport|treino|workout/, 'barbell'],
  [/servic|utilit|energia|eletric|electric|\bluz\b|\bagua\b|\bgas\b|\bwater\b|\bpower\b/, 'lightning'],
  [/document/, 'clipboard'],
  [/projeto|proyecto|project/, 'rocket'],
  [/^(other|outros?|outras?|otros?|otras?)$/, 'package'],
];

const FALLBACKS = ['star', 'gem-stone', 'compass', 'rocket', 'artist-palette', 'potted-plant', 'key', 'gift'];

const fallbackIcon = (name) => {
  let hash = 0;
  for (const letter of name) hash = (hash * 31 + letter.codePointAt(0)) >>> 0;
  return FALLBACKS[hash % FALLBACKS.length];
};

export const suggestCategoryIcon = (name = '') => {
  const plain = String(name).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  return RULES.find(([pattern]) => pattern.test(plain))?.[1] || fallbackIcon(plain);
};

export const getCategoryIconKey = (name, chosen) => (isKnownIcon(chosen) ? chosen : suggestCategoryIcon(name));

// The chosen picture as stored in the vault. A key from a newer version is kept, only the format is checked.
export const cleanCategoryIcon = (icon) => (typeof icon === 'string' && /^[a-z0-9-]{1,40}$/.test(icon) ? icon : undefined);
