// lib/woocommerce.ts - NO LIMITS, ALL PUBLISHED VERSION
import WooCommerceRestApi from '@woocommerce/woocommerce-rest-api';
import axios from 'axios';
import { 
  ScrapedProductWithMetadata, 
  WordPressCategory 
} from '@/types/product';

const {
  WOO_BASE_URL,
  WOO_CONSUMER_KEY,
  WOO_CONSUMER_SECRET,
} = process.env;

export const wooApi = new WooCommerceRestApi({
  url: WOO_BASE_URL || '',
  consumerKey: WOO_CONSUMER_KEY || '',
  consumerSecret: WOO_CONSUMER_SECRET || '',
  version: 'wc/v3',
  queryStringAuth: true,
  axiosConfig: { 
    timeout: 300000, // 5 minutes per request
    maxBodyLength: Infinity,
    maxContentLength: Infinity,
  },
});

// ✅ Bulk create products - NO LIMITS, ALL PUBLISHED
export async function bulkCreateProducts(
  products: ScrapedProductWithMetadata[]
): Promise<{
  success: boolean;
  results: Array<{
    product: ScrapedProductWithMetadata;
    success: boolean;
    productId?: number;
    createdVariants?: number;
    error?: string;
  }>;
  summary: {
    total: number;
    successful: number;
    failed: number;
    totalVariants: number;
    createdVariants: number;
  };
  failedProducts: Array<{
    name: string;
    error: string;
  }>;
}> {
  console.log(`🚀 Starting bulk upload of ${products.length} products...`);
  console.log(`📊 NO LIMITS - ALL VARIANTS WILL BE CREATED`);
  console.log(`📢 ALL PRODUCTS WILL BE PUBLISHED`);
  
  const results = [];
  const failedProducts = [];
  let successful = 0;
  let failed = 0;
  let totalVariants = 0;
  let createdVariants = 0;

  for (let i = 0; i < products.length; i++) {
    const product = products[i];
    const variantsCount = product.variants.length;
    totalVariants += variantsCount;
    
    console.log(`\n📦 Product ${i + 1}/${products.length}: ${product.name}`);
    console.log(`   Variants: ${variantsCount.toLocaleString()}`);
    console.log(`   Status: PUBLISHED`);
    
    try {
      const createdProduct = await createWooProductFromScraped(product);
      const createdCount = createdProduct.createdVariants || 0;
      createdVariants += createdCount;
      
      results.push({
        product,
        success: true,
        productId: createdProduct.id,
        createdVariants: createdCount,
      });
      
      successful++;
      console.log(`✅ Product PUBLISHED: ${createdCount.toLocaleString()}/${variantsCount.toLocaleString()} variants created`);
      
      // Smart delay based on variant count
      if (i < products.length - 1) {
        const delay = Math.min(3000, Math.max(1000, variantsCount * 0.1));
        console.log(`⏳ Waiting ${delay}ms before next product...`);
        await new Promise(resolve => setTimeout(resolve, delay));
      }
      
    } catch (error: any) {
      console.error(`❌ Failed to upload ${product.name}:`, error.message);
      
      if (error.response?.data) {
        console.error('WooCommerce error:', JSON.stringify(error.response.data, null, 2));
      }
      
      results.push({
        product,
        success: false,
        error: error.message,
      });
      
      failedProducts.push({
        name: product.name,
        error: error.message,
      });
      
      failed++;
      await new Promise(resolve => setTimeout(resolve, 3000));
    }
  }

  return {
    success: failed === 0,
    results,
    summary: { 
      total: products.length, 
      successful, 
      failed,
      totalVariants,
      createdVariants
    },
    failedProducts,
  };
}

// ✅ Create single product - NO LIMITS, PUBLISHED
async function createWooProductFromScraped(scraped: ScrapedProductWithMetadata): Promise<any> {
  const totalVariants = scraped.variants.length;
  console.log(`🛠️ Creating product: ${scraped.name} with ${totalVariants.toLocaleString()} variants`);
  
  // ✅ Step 1: Extract ALL attributes from ALL variants
  const attributeNames: string[] = [];
  const attributeValuesMap: Record<string, Set<string>> = {};

  // Process ALL variants for attributes
  scraped.variants.forEach((variant, index) => {
    Object.entries(variant.attributes).forEach(([attrName, attrValue]) => {
      const cleanName = attrName.trim();
      if (cleanName && !attributeNames.includes(cleanName)) {
        attributeNames.push(cleanName);
        attributeValuesMap[cleanName] = new Set();
      }
      
      if (cleanName && attrValue) {
        attributeValuesMap[cleanName].add(attrValue.toString().trim());
      }
    });
    
    // Progress for very large variant sets
    if (totalVariants > 10000 && (index + 1) % 5000 === 0) {
      console.log(`   Analyzed ${(index + 1).toLocaleString()}/${totalVariants.toLocaleString()} variants for attributes`);
    }
  });

  // ✅ Step 2: Create WooCommerce attributes
  const wooAttributes = attributeNames.map(name => {
    const values = Array.from(attributeValuesMap[name] || []);
    
    return {
      name: name.trim(),
      visible: true,
      variation: true, // ✅ Always true for variable products
      options: values.filter(v => v && v !== ''),
    };
  }).filter(attr => attr.options.length > 0);

  console.log(`📊 Found ${wooAttributes.length} attributes`);

  // ✅ Step 3: Create main product as PUBLISHED
  const productData: any = {
    name: scraped.editedName || scraped.name,
    type: totalVariants > 0 ? 'variable' : 'simple',
    status: 'publish', // ✅ PUBLISHED
    sku: scraped.sku || `PROD-${Date.now()}-${Math.random().toString(36).substr(2, 8)}`,
    description: scraped.editedDescription || scraped.descriptionHtml || '',
    short_description: (scraped.editedDescription || scraped.descriptionHtml || '').substring(0, 200),
    categories: scraped.selectedCategories.map(id => ({ id })),
    images: scraped.images.slice(0, 20).map(src => ({ src })),
    attributes: wooAttributes,
    
    // ✅ Publishing settings
    catalog_visibility: 'visible',
    featured: false,
    tax_status: 'taxable',
    tax_class: '',
    stock_status: 'instock',
    manage_stock: false,
    backorders: 'no',
    sold_individually: false,
    weight: '0.5',
    dimensions: { 
      length: '20', 
      width: '15', 
      height: '1' 
    },
    reviews_allowed: true,
    
    // ✅ Price
    regular_price: scraped.basePrice !== null ? scraped.basePrice.toString() : '0',
    
    meta_data: [
      {
        key: '_scraped_source',
        value: scraped.sourceUrl,
      },
      {
        key: '_scraped_time',
        value: new Date().toISOString(),
      },
      {
        key: '_total_variants',
        value: totalVariants,
      },
      {
        key: '_auto_published',
        value: 'yes',
      }
    ],
  };

  console.log(`📤 Creating main product...`);
  const productRes = await wooApi.post('products', productData);
  const product = productRes.data;
  console.log(`✅ Main product PUBLISHED: ${product.name} (ID: ${product.id})`);

  // ✅ Step 4: Create ALL variants - NO LIMITS, PUBLISHED
  let createdVariants = 0;
  
  if (totalVariants > 0 && wooAttributes.length > 0) {
    console.log(`⚙️ Creating ALL ${totalVariants.toLocaleString()} variants (PUBLISHED)...`);
    
    createdVariants = await createAllVariantsPublished(product, scraped.variants, wooAttributes);
    
    // Update product with created variant count
    try {
      await wooApi.put(`products/${product.id}`, {
        meta_data: [
          ...productData.meta_data,
          {
            key: '_variants_created',
            value: createdVariants,
          }
        ]
      });
    } catch (error) {
      console.warn('Could not update variant count:', error);
    }
  }

  // Add created count to return object
  return { ...product, createdVariants };
}

// ✅ Create ALL variants - NO LIMITS, PUBLISHED
async function createAllVariantsPublished(
  product: any,
  variants: any[],
  wooAttributes: any[]
): Promise<number> {
  const totalVariants = variants.length;
  let createdCount = 0;
  
  console.log(`🌀 Processing ${totalVariants.toLocaleString()} variants...`);
  
  // ✅ Strategy: Process in optimal batches
  const batchSize = calculateOptimalBatchSize(totalVariants);
  const totalBatches = Math.ceil(totalVariants / batchSize);
  
  console.log(`📦 Using batch size: ${batchSize} (${totalBatches} total batches)`);
  
  for (let batchIndex = 0; batchIndex < totalBatches; batchIndex++) {
    const startIdx = batchIndex * batchSize;
    const endIdx = Math.min(startIdx + batchSize, totalVariants);
    const batch = variants.slice(startIdx, endIdx);
    
    console.log(`   Batch ${batchIndex + 1}/${totalBatches}: ${startIdx.toLocaleString()}-${endIdx.toLocaleString()}`);
    
    const batchCreated = await processVariantBatchPublished(
      product, 
      batch, 
      wooAttributes, 
      startIdx
    );
    
    createdCount += batchCreated;
    
    // Progress reporting
    const progressPercent = ((endIdx / totalVariants) * 100).toFixed(1);
    console.log(`   📈 Progress: ${createdCount.toLocaleString()}/${totalVariants.toLocaleString()} (${progressPercent}%)`);
    
    // Delay between batches (smaller for larger batches)
    if (batchIndex < totalBatches - 1) {
      const delay = Math.max(500, Math.min(3000, batchSize * 0.5));
      await new Promise(resolve => setTimeout(resolve, delay));
    }
  }
  
  return createdCount;
}

// ✅ Calculate optimal batch size
function calculateOptimalBatchSize(totalVariants: number): number {
  if (totalVariants > 100000) return 1000;    // Ultra large: 1000 per batch
  if (totalVariants > 50000) return 2000;     // Very large: 2000 per batch
  if (totalVariants > 20000) return 3000;     // Large: 3000 per batch
  if (totalVariants > 10000) return 4000;     // Medium-large: 4000 per batch
  if (totalVariants > 5000) return 5000;      // Medium: 5000 per batch
  if (totalVariants > 1000) return 1000;      // Small: 1000 per batch
  return 500;                                 // Very small: 500 per batch
}

// ✅ Process a batch of variants
async function processVariantBatchPublished(
  product: any,
  variants: any[],
  wooAttributes: any[],
  startIndex: number
): Promise<number> {
  let created = 0;
  
  // Process 3 variants in parallel for speed
  const parallelLimit = 3;
  
  for (let i = 0; i < variants.length; i += parallelLimit) {
    const chunk = variants.slice(i, i + parallelLimit);
    const promises = chunk.map((variant, idx) => 
      createSingleVariantPublished(
        product, 
        variant, 
        wooAttributes, 
        startIndex + i + idx + 1
      )
      .then(() => created++)
      .catch(error => {
        const variantNum = startIndex + i + idx + 1;
        console.warn(`   ⚠️ Variant ${variantNum} failed:`, error.message);
        return null;
      })
    );
    
    await Promise.all(promises);
    
    // Small delay between parallel chunks
    if (i + parallelLimit < variants.length) {
      await new Promise(resolve => setTimeout(resolve, 100));
    }
  }
  
  return created;
}

// ✅ Create single variant as PUBLISHED
async function createSingleVariantPublished(
  product: any,
  variant: any,
  wooAttributes: any[],
  variantNumber: number
): Promise<any> {
  try {
    const variantAttributes = wooAttributes.map(attr => ({
      name: attr.name,
      option: variant.attributes[attr.name] || '',
    })).filter(attr => attr.option !== '');

    const variationData: any = {
      regular_price: variant.price !== null ? variant.price.toString() : undefined,
      attributes: variantAttributes,
      sku: `${product.sku}-V${variantNumber.toString().padStart(6, '0')}`, // 6-digit padding
      status: 'publish', // ✅ PUBLISHED
      stock_status: 'instock',
      manage_stock: false,
      backorders: 'no',
      tax_class: '',
      weight: '',
      dimensions: { length: '', width: '', height: '' },
    };

    const response = await wooApi.post(`products/${product.id}/variations`, variationData);
    return response.data;
    
  } catch (error: any) {
    // Retry with unique SKU if duplicate
    if (error.response?.data?.code === 'product_invalid_sku') {
      const retryData: any = {
        regular_price: variant.price !== null ? variant.price.toString() : undefined,
        attributes: wooAttributes.map(attr => ({
          name: attr.name,
          option: variant.attributes[attr.name] || '',
        })).filter(attr => attr.option !== ''),
        sku: `${product.sku}-V${variantNumber}-${Date.now()}`,
        status: 'publish',
        stock_status: 'instock',
      };

      const retryResponse = await wooApi.post(`products/${product.id}/variations`, retryData);
      return retryResponse.data;
    }
    
    throw error;
  }
}

// ✅ Fetch categories
export async function fetchWPCategories(): Promise<WordPressCategory[]> {
  try {
    const response = await wooApi.get('products/categories', {
      per_page: 100,
      hide_empty: false,
    });

    if (response.status === 200 && Array.isArray(response.data)) {
      const categories = response.data.map((cat: any) => ({
        id: cat.id,
        name: cat.name,
        slug: cat.slug,
        parent: cat.parent || 0,
        count: cat.count || 0,
      }));
      
      console.log(`✅ Fetched ${categories.length} categories from WooCommerce`);
      return categories;
    }
    
    return [];
  } catch (error: any) {
    console.error('❌ Error fetching categories:', error.message);
    
    if (error.response?.status === 401) {
      console.error('⚠️ Authentication failed. Check API keys.');
    }
    
    return [];
  }
}

// ✅ Test connection
export async function testConnection(): Promise<boolean> {
  try {
    const response = await wooApi.get('system_status');
    return response.status === 200;
  } catch (error) {
    console.error('Connection test failed:', error);
    return false;
  }
}