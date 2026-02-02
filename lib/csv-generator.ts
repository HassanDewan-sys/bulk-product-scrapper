import { ScrapedProductWithMetadata } from '@/types/product';

/**
 * Generates a WooCommerce-compatible CSV file following official import rules.
 *
 * Key updates (based on WooCommerce CSV import schema):
 * - We DO NOT include "Attribute N used for variations" columns.
 *   WooCommerce sets “Used for variations” automatically during import. 
 * - Variations must link to the parent via the "Parent" column (SKU or id:123). 
 *
 * IMPORTANT: WooCommerce requires a 2-step process for variable products:
 * 1) Import parent variable products (with attributes)
 * 2) Import variations only (linked via Parent column)
 */
export function generateWooCommerceCSV(
  products: ScrapedProductWithMetadata[],
  categoriesMap: Record<number, string>,
  exportType: 'parents' | 'variations' | 'combined' = 'parents'
): string {
  console.log(`🔄 Generating CSV for: ${exportType}`);

  /* ================= STEP 1: DETERMINE MAX ATTRIBUTES ================= */
  let maxAttributes = 0;

  products.forEach((product) => {
    const set = new Set<string>();

    // from variants attributes keys
    product.variants?.forEach((v) => {
      Object.keys(v.attributes || {}).forEach((k) => {
        if (k?.trim()) set.add(k.trim());
      });
    });

    // from standalone attributes (names only; values handled later)
    product.attributes?.forEach((a: any) => {
      if (a?.name?.trim()) set.add(String(a.name).trim());
    });

    maxAttributes = Math.max(maxAttributes, set.size);
  });

  maxAttributes = Math.max(3, Math.min(maxAttributes, 30));
  console.log(`📊 Attribute columns configured: ${maxAttributes}`);

  /* ================= STEP 2: HEADERS =================
     NOTE: No "Attribute N used for variations" columns.
     Woo sets that automatically. 
  ===================================================== */
  const baseHeaders = [
    'ID',
    'Type',
    'SKU',
    'Name',
    'Published',
    'Is featured?',
    'Visibility in catalog',
    'Short description',
    'Description',
    'Date sale price starts',
    'Date sale price ends',
    'Tax status',
    'Tax class',
    'In stock?',
    'Stock',
    'Low stock amount',
    'Backorders allowed?',
    'Sold individually?',
    'Weight (kg)',
    'Length (cm)',
    'Width (cm)',
    'Height (cm)',
    'Allow customer reviews?',
    'Purchase note',
    'Sale price',
    'Regular price',
    'Categories',
    'Tags',
    'Shipping class',
    'Images',
    'Download limit',
    'Download expiry days',
    'Parent', // For variations only (SKU or id:123) 
    'Grouped products',
    'Upsells',
    'Cross-sells',
    'External URL',
    'Button text',
    'Position',
  ];

  // Attribute headers (only 4 per attribute)
  const attributeHeaders: string[] = [];
  for (let i = 1; i <= maxAttributes; i++) {
    attributeHeaders.push(
      `Attribute ${i} name`,
      `Attribute ${i} value(s)`,
      `Attribute ${i} visible`,
      `Attribute ${i} global`
    );
  }

  const headers = [...baseHeaders, ...attributeHeaders];
  const rows: string[] = [headers.join(',')];

  /* ================= STEP 3: HELPERS ================= */
  const escapeCSV = (val: any): string => {
    if (val === null || val === undefined || val === '') return '';
    const s = String(val);
    const escaped = s.replace(/"/g, '""');
    return /[",\n\r]/.test(escaped) ? `"${escaped}"` : escaped;
  };

  const clean = (t = ''): string =>
    String(t).replace(/\s+/g, ' ').replace(/[\r\n]+/g, ' ').trim();

  const getAnySku = (obj: any): string => {
    const sku =
        obj?.sku ??
        obj?.SKU ??
        obj?.variant_sku ??
        obj?.variantSku ??
        obj?.productSku;

    return sku ? clean(String(sku)) : '';
    };

  const cleanAttributeName = (text: string): string =>
    clean(text).replace(/\(Required\)/gi, '').trim();

  const formatCategories = (ids: number[] = []): string => {
    const names = ids
      .map((id) => categoriesMap[id])
      .filter(Boolean)
      .map((name) => (name.includes(',') ? name.replace(/,/g, '\\,') : name));

    return names.join(', ');
  };

  /**
   * Woo rule of thumb:
   * - Parent products can list multiple values (comma-separated).
   * - Variations should provide only ONE value for each attribute. 
   */
  const formatAttributeValue = (values: string[], forVariation = false): string => {
    if (!values?.length) return '';

    if (forVariation) {
      const value = values[0] ?? '';
      return value.includes(',') ? value.replace(/,/g, '\\,') : value;
    }

    const escapedValues = values.map((v) => (v.includes(',') ? v.replace(/,/g, '\\,') : v));
    return escapedValues.join(', ');
  };

  /**
   * Extract attribute values from ANY shape:
   * - { name, values: string[] }
   * - { name, value: string }
   * - { name, options: string[] }
   * - { name, option: string }
   * - { name, ... } (no values)
   */
  const extractAttributeValues = (attr: any): string[] => {
    if (!attr || typeof attr !== 'object') return [];

    const candidates = [
      attr.values,
      attr.value,
      attr.options,
      attr.option,
      attr.items,
    ];

    // First array-like
    for (const c of candidates) {
      if (Array.isArray(c)) {
        return c
          .map((v) => clean(String(v)))
          .filter(Boolean);
      }
    }

    // Then single value
    for (const c of candidates) {
      if (c !== null && c !== undefined && c !== '') {
        const s = clean(String(c));
        return s ? [s] : [];
      }
    }

    return [];
  };

  /**
   * Build variant attribute map that is robust to different key naming:
   * Some scrapers may store variant attributes as:
   * - { "Size": "M" }
   * - { "size": "M" }
   * We'll match case-insensitively by attribute name.
   */
  const getVariantAttributeValue = (variantAttrs: any, attrName: string): string => {
    if (!variantAttrs || typeof variantAttrs !== 'object') return '';

    // direct key
    if (variantAttrs[attrName] != null) return clean(String(variantAttrs[attrName]));

    // case-insensitive match
    const target = attrName.toLowerCase();
    for (const [k, v] of Object.entries(variantAttrs)) {
      if (String(k).toLowerCase() === target) return clean(String(v));
    }

    return '';
  };

  // Prefer stable SKU; fallback to id:123 format if SKU missing for parent linking 
  const buildParentReference = (product: any, fallbackSku: string): string => {
    const sku = clean(String(product?.sku || ''));
    if (sku) return sku;

    const id = product?.id ?? product?.productId ?? product?.wcId;
    if (id !== null && id !== undefined && String(id).trim() !== '') return `id:${id}`;

    return fallbackSku;
  };

  /* ================= STEP 4: GENERATE CSV ================= */

  products.forEach((product, pIndex) => {
    // Generate base SKU if missing (stable-ish for this generation)
    const baseSku = clean(product.sku) || `PROD-${Date.now()}-${pIndex}`;

    /* -------- Collect all attributes from variants + standalone -------- */
    const allAttributes: Array<{ name: string; values: Set<string> }> = [];

    // 1) From variants (authoritative for variation attributes)
    product.variants?.forEach((variant) => {
      Object.entries(variant.attributes || {}).forEach(([key, value]) => {
        const cleanKey = cleanAttributeName(clean(key));
        const cleanValue = clean(String(value));

        if (!cleanKey || !cleanValue) return;

        const idx = allAttributes.findIndex((a) => a.name === cleanKey);
        if (idx === -1) {
          allAttributes.push({ name: cleanKey, values: new Set([cleanValue]) });
        } else {
          allAttributes[idx].values.add(cleanValue);
        }
      });
    });

    // 2) From standalone attributes (safe extraction)
    product.attributes?.forEach((attr: any) => {
      const cleanName = cleanAttributeName(clean(attr?.name || ''));
      if (!cleanName) return;

      const valuesArr = extractAttributeValues(attr); // ✅ no TS red lines

      let idx = allAttributes.findIndex((a) => a.name === cleanName);
      if (idx === -1) {
        allAttributes.push({ name: cleanName, values: new Set(valuesArr) });
      } else {
        valuesArr.forEach((v) => allAttributes[idx].values.add(v));
      }
    });

    /* ============ CASE 1: EXPORT PARENTS ============ */
    if (exportType === 'parents' || exportType === 'combined') {
      const parentRow = new Array(headers.length).fill('');

      parentRow[headers.indexOf('Type')] = 'variable';
      parentRow[headers.indexOf('SKU')] = escapeCSV(baseSku);
      parentRow[headers.indexOf('Name')] = escapeCSV(product.editedName || product.name);
      parentRow[headers.indexOf('Published')] = '1';
      parentRow[headers.indexOf('Visibility in catalog')] = 'visible';
      parentRow[headers.indexOf('Description')] = escapeCSV(product.editedDescription || product.descriptionHtml || '');
      parentRow[headers.indexOf('Regular price')] = escapeCSV(product.basePrice || '');
      parentRow[headers.indexOf('Categories')] = escapeCSV(formatCategories(product.selectedCategories));
      parentRow[headers.indexOf('Images')] = escapeCSV(product.images?.slice(0, 10).join(', ') || '');
      parentRow[headers.indexOf('Allow customer reviews?')] = '1';
      parentRow[headers.indexOf('In stock?')] = '1';
      parentRow[headers.indexOf('Tax status')] = 'taxable';
      parentRow[headers.indexOf('Backorders allowed?')] = '0';
      parentRow[headers.indexOf('Sold individually?')] = '0';
      parentRow[headers.indexOf('Position')] = '0';

      // Attributes on parent (values list)
      allAttributes.forEach((attr, index) => {
        const n = index + 1;
        if (n > maxAttributes) return;

        parentRow[headers.indexOf(`Attribute ${n} name`)] = escapeCSV(attr.name);
        parentRow[headers.indexOf(`Attribute ${n} value(s)`)] = escapeCSV(
          formatAttributeValue(Array.from(attr.values))
        );
        parentRow[headers.indexOf(`Attribute ${n} visible`)] = '1';
        parentRow[headers.indexOf(`Attribute ${n} global`)] = '0';
      });

      rows.push(parentRow.join(','));
    }

    /* ============ CASE 2: EXPORT VARIATIONS ============ */
    if ((exportType === 'variations' || exportType === 'combined') && product.variants?.length) {
      const parentRef = buildParentReference(product, baseSku);

      product.variants.forEach((variant, vIndex) => {
        const variationRow = new Array(headers.length).fill('');
        const variationSku = getAnySku(variant) || `${baseSku}-V${vIndex + 1}`;

        variationRow[headers.indexOf('Type')] = 'variation';
        variationRow[headers.indexOf('SKU')] = escapeCSV(variationSku);

        // CRITICAL: Link to parent via Parent column (SKU or id:123). 
        variationRow[headers.indexOf('Parent')] = escapeCSV(parentRef);

        variationRow[headers.indexOf('Name')] = escapeCSV(`${product.editedName || product.name} - ${vIndex + 1}`);
        variationRow[headers.indexOf('Published')] = '1';
        variationRow[headers.indexOf('Visibility in catalog')] = 'hidden';
        variationRow[headers.indexOf('Regular price')] = escapeCSV(variant.price || product.basePrice || '0');
        variationRow[headers.indexOf('In stock?')] = '1';
        variationRow[headers.indexOf('Tax status')] = 'taxable';
        variationRow[headers.indexOf('Position')] = String(vIndex + 1);

        // Each variation needs ONE value per attribute (if applicable) 
        allAttributes.forEach((attr, index) => {
          const n = index + 1;
          if (n > maxAttributes) return;

          const vVal = getVariantAttributeValue(variant.attributes, attr.name);
          if (!vVal) return;

          variationRow[headers.indexOf(`Attribute ${n} name`)] = escapeCSV(attr.name);
          variationRow[headers.indexOf(`Attribute ${n} value(s)`)] = escapeCSV(
            formatAttributeValue([vVal], true)
          );
          variationRow[headers.indexOf(`Attribute ${n} visible`)] = '1';
          variationRow[headers.indexOf(`Attribute ${n} global`)] = '0';
        });

        rows.push(variationRow.join(','));
      });
    }
  });

  /* ================= STEP 5: LOGGING ================= */
  const totalRows = rows.length - 1;
  console.log(`✅ CSV generation complete:`);
  console.log(`   - Export type: ${exportType}`);
  console.log(`   - Total rows: ${totalRows}`);
  console.log(`   - Products processed: ${products.length}`);
  console.log(`   - Max attributes per product: ${maxAttributes}`);

  if (exportType === 'combined') {
    console.log(`⚠️  IMPORTANT: Combined export is for testing only!`);
    console.log(`   WooCommerce expects separate imports for parents and variations.`);
  }

  return rows.join('\n');
}

/**
 * Helper to generate separate CSV files for the 2-step import process.
 */
export function generateSeparatedCSVFiles(
  products: ScrapedProductWithMetadata[],
  categoriesMap: Record<number, string>
): { parentsCSV: string; variationsCSV: string } {
  console.log('🚀 Generating separate CSV files for WooCommerce 2-step import...');

  const parentsCSV = generateWooCommerceCSV(products, categoriesMap, 'parents');
  const variationsCSV = generateWooCommerceCSV(products, categoriesMap, 'variations');

  return { parentsCSV, variationsCSV };
}

/**
 * 2-step import process instructions.
 */
export function getWooCommerceImportInstructions(): string {
  return `
==============================
🚀 WOOCOMMERCE IMPORT INSTRUCTIONS
==============================

STEP 1: IMPORT PARENT VARIABLE PRODUCTS
--------------------------------------
1) Upload the "parents" CSV
2) Products → All Products → Import
3) Map fields if prompted (first time)
4) Run importer
✅ Result: Parent variable products created with attributes (variations not created yet)

STEP 2: IMPORT VARIATIONS
------------------------
1) Upload the "variations" CSV
2) Products → All Products → Import
3) IMPORTANT: Do NOT enable "Update existing products"
4) Run importer
✅ Result: Variations imported and linked using the "Parent" column (SKU or id:123) 

NOTES
-----
- “Used for variations” is set automatically by WooCommerce import. 
- Make sure Parent products exist before importing variations.
- If you see inconsistent behavior, check plugin/theme conflicts and ensure WooCommerce/plugins are updated (as seen in the support thread). 
`;
}