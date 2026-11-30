/** Expande abreviaturas comunes de vías en Lima para mejorar la búsqueda. */
function expandirAbreviaturas(dir: string): string {
  return dir
    .replace(/\b(jr|jir)\.?\s/gi, "Jirón ")
    .replace(/\bav\.?\s/gi, "Avenida ")
    .replace(/\bca\.?\s/gi, "Calle ")
    .replace(/\b(psje|pje|pj)\.?\s/gi, "Pasaje ")
    .replace(/\bmz\.?\s/gi, "Manzana ")
    .replace(/\bsmp\b/gi, "San Martín de Porres")
    .replace(/\s+/g, " ")
    .trim();
}

async function buscarPhoton(q: string): Promise<[number, number] | undefined> {
  try {
    // Photon (OpenStreetMap) no admite lang=es: se usa el idioma por defecto
    const params = new URLSearchParams({ q, limit: "1" });
    const res = await fetch(`https://photon.komoot.io/api?${params}&bbox=-77.5,-12.3,-76.7,-11.6`, {
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) return undefined;
    const data: { features: { geometry: { coordinates: [number, number] } }[] } = await res.json();
    if (!data.features?.length) return undefined;
    const [lng, lat] = data.features[0].geometry.coordinates;
    return [lat, lng];
  } catch {
    return undefined;
  }
}

async function buscarNominatim(q: string): Promise<[number, number] | undefined> {
  try {
    const params = new URLSearchParams({ q, format: "json", limit: "1", countrycodes: "pe" });
    const res = await fetch(`https://nominatim.openstreetmap.org/search?${params}`, {
      headers: { "Accept-Language": "es" },
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) return undefined;
    const data: { lat: string; lon: string }[] = await res.json();
    return data.length ? [parseFloat(data[0].lat), parseFloat(data[0].lon)] : undefined;
  } catch {
    return undefined;
  }
}

/** Geocodifica una dirección (Lima, Perú): Photon primero, Nominatim como respaldo. */
export async function geocodificarDireccion(dir: string): Promise<[number, number] | undefined> {
  const base = expandirAbreviaturas(dir);
  const conLima = /\b(lima|per[uú])\b/i.test(base) ? base : `${base}, Lima`;
  const sinNumero = conLima.replace(/\b\d{3,5}\b/g, "").replace(/,\s*,/g, ",").trim();

  return (
    (await buscarPhoton(conLima)) ??
    (await buscarNominatim(`${conLima}, Peru`)) ??
    (await buscarPhoton(sinNumero))
  );
}
