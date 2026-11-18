// ═══════════════════════════════════════════════════════════
//  SEÑORES DEL ORO — Cliente de base de datos (Supabase)
//  Requiere que config.js y el SDK de supabase-js (CDN) se
//  hayan cargado ANTES que este archivo.
// ═══════════════════════════════════════════════════════════

if (SUPABASE_URL.includes('TU-PROYECTO') || SUPABASE_ANON_KEY.includes('TU-ANON')) {
  console.warn('⚠️ Señores del Oro: falta configurar assets/config.js con tu URL y anon key de Supabase.');
}

const sbClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

const CATEGORY_LABELS = { cadenas: 'Cadenas', pulsos: 'Pulsos', broqueles: 'Broqueles', unicas: 'Piezas Únicas' };

function categoriaLabel(cat) {
  return CATEGORY_LABELS[cat] || (cat ? cat.charAt(0).toUpperCase() + cat.slice(1) : '');
}

function formatPrecio(val) {
  if (val === null || val === undefined || val === '') return null;
  const num = typeof val === 'number' ? val : parseFloat(String(val).replace(/[^0-9.]/g, ''));
  if (!num) return null;
  return '$' + num.toLocaleString('es-MX');
}

// Precio para tarjetas de catálogo (agrupadas): antepone "Desde" cuando
// el grupo de variantes tiene precios distintos entre sí.
function precioDisplay(item) {
  const p = formatPrecio(item.precio);
  if (!p) return 'Consultar precio';
  return (item.precioEsRango ? 'Desde ' : '') + p;
}

// Fotos de Google (lh3): pedirlas al tamaño en que se muestran, no el original
// (los originales pesan hasta 1.5 MB cada uno). =w600 → 600px de ancho.
function fotoSized(url, w) {
  if (!url || !/^https:\/\/lh3\.googleusercontent\.com\//.test(url)) return url;
  return url.replace(/=[^/]*$/, '') + '=w' + w;
}

function mapRow(row) {
  return {
    id: row.id,
    sku: row.sku,
    categoria: row.categoria,
    nombre: row.nombre,
    desc: row.descripcion || '',
    kilate: row.kilate || '',
    precio: row.precio,
    largo: row.largo || '',
    grosor: row.grosor || '',
    eslabon: row.eslabon || '',
    placa: row.placa || '',
    peso: row.peso || '',
    fotos: row.fotos && row.fotos.length ? row.fotos : (row.foto_url ? [row.foto_url] : []),
    foto: row.foto_url || (row.fotos && row.fotos[0]) || '',
    notas: row.notas || '',
    destacado: row.destacado,
    activo: row.activo,
    // Switch por pieza: true = se compra en línea; false = sólo WhatsApp
    ventaOnline: row.venta_online !== false,
    // Inventario: número = existencias controladas; null = sin control (siempre disponible)
    existencias: typeof row.existencias === 'number' ? row.existencias : null,
    agotado: typeof row.existencias === 'number' && row.existencias <= 0,
    envioGratis: row.envio_gratis === true,
    orden: row.orden,
    variantGroup: row.variant_group || '',
    variantLabel: row.variant_label || '',
  };
}

// Colapsa piezas que comparten variantGroup en una sola tarjeta con un
// arreglo `variants` — así "Cartier 50cm" y "Cartier 60cm" se muestran
// como una sola publicación con selector, no como dos productos.
function groupVariants(items) {
  const seen = new Set();
  const grouped = [];
  for (const item of items) {
    if (!item.variantGroup) {
      grouped.push({ ...item, variants: [item] });
      continue;
    }
    if (seen.has(item.variantGroup)) continue;
    seen.add(item.variantGroup);
    const variants = items
      .filter(i => i.variantGroup === item.variantGroup)
      .sort((a, b) => a.orden - b.orden);
    grouped.push(buildGroupCard(variants));
  }
  return grouped;
}

function buildGroupCard(variants) {
  const primary = variants[0];
  const precios = variants.map(v => v.precio).filter(p => p !== null && p !== undefined);
  const precioMin = precios.length ? Math.min(...precios) : null;
  return {
    ...primary,
    precio: precioMin,
    precioEsRango: new Set(precios).size > 1,
    agotado: variants.every(v => v.agotado),
    variants,
  };
}

// Columnas públicas — deja fuera `notas` (uso interno, no debe llegar
// al navegador de un visitante ni verse en la pestaña Red).
const PUBLIC_COLUMNS = 'id, sku, categoria, nombre, descripcion, kilate, precio, largo, grosor, eslabon, placa, peso, foto_url, fotos, destacado, activo, orden, variant_group, variant_label, venta_online, existencias, envio_gratis';

// Trae TODO el catálogo público, agrupado por categoría —
// equivalente al viejo objeto CATALOG de assets/catalog.js,
// pero armado dinámicamente (soporta categorías nuevas sin tocar código).
async function fetchCatalog() {
  const { data, error } = await sbClient
    .from('products')
    .select(PUBLIC_COLUMNS)
    .eq('activo', true)   // piezas dadas de baja en el Admin no salen en el sitio
    .order('orden', { ascending: true });
  if (error) {
    console.error('Error cargando catálogo:', error);
    return {};
  }
  const byCategoria = {};
  for (const row of data) {
    const item = mapRow(row);
    if (!byCategoria[item.categoria]) byCategoria[item.categoria] = [];
    byCategoria[item.categoria].push(item);
  }
  const catalog = {};
  for (const cat of Object.keys(byCategoria)) {
    catalog[cat] = groupVariants(byCategoria[cat]);
  }
  return catalog;
}

// ── Interruptor "comprar en línea" (tabla site_config, fila única id=1) ──
// El Admin lo prende/apaga. Si está apagado, el sitio se comporta como
// antes: sólo "Consultar por WhatsApp", sin carrito. Ante cualquier duda
// o error de red, se asume APAGADO (más seguro).
let _tiendaPromise = null;
async function fetchTiendaActiva() {
  try {
    const { data, error } = await sbClient
      .from('site_config')
      .select('tienda_activa')
      .eq('id', 1)
      .maybeSingle();
    if (error || !data) return false;
    return data.tienda_activa === true;
  } catch (_) {
    return false;
  }
}
// Cachea la consulta: una sola por carga de página.
function tiendaActiva() {
  if (!_tiendaPromise) _tiendaPromise = fetchTiendaActiva();
  return _tiendaPromise;
}

// Trae varias piezas por SKU en una sola consulta — lo usa el carrito
// para RE-COTIZAR precios en cada render (nunca confía en un precio
// guardado en el navegador) y para detectar piezas ya ocultas/agotadas.
async function fetchProductsBySkus(skus) {
  const list = (skus || []).filter(Boolean);
  if (!list.length) return {};
  const { data, error } = await sbClient
    .from('products')
    .select(PUBLIC_COLUMNS)
    .in('sku', list)
    .eq('activo', true);
  if (error) {
    console.error('Error re-cotizando carrito:', error);
    return {};
  }
  const bySku = {};
  for (const row of data) bySku[row.sku] = mapRow(row);
  return bySku;
}

async function fetchProductBySku(sku) {
  const { data, error } = await sbClient
    .from('products')
    .select(PUBLIC_COLUMNS)
    .eq('sku', sku)
    .eq('activo', true)   // una pieza oculta no debe abrirse ni por link directo
    .maybeSingle();
  if (error || !data) return null;
  return mapRow(data);
}

// Trae una pieza junto con todas sus variantes (mismo variant_group y
// categoría). Si no tiene variantes, regresa un arreglo de un solo elemento.
async function fetchProductWithVariants(sku) {
  const item = await fetchProductBySku(sku);
  if (!item) return null;
  if (!item.variantGroup) return { item, variants: [item] };

  const { data, error } = await sbClient
    .from('products')
    .select(PUBLIC_COLUMNS)
    .eq('variant_group', item.variantGroup)
    .eq('categoria', item.categoria)
    .eq('activo', true)   // no ofrecer como talla/variante una pieza oculta
    .order('orden', { ascending: true });

  if (error || !data || !data.length) return { item, variants: [item] };
  return { item, variants: data.map(mapRow) };
}
