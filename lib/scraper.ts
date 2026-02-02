// lib/scraper.ts - FIXED WITH PROPER PUPPETEER TYPES
import puppeteer, { Page } from 'puppeteer';
import { ScrapedProduct, ProductAttribute, ProductVariant } from '@/types/product';

// Price extraction utility
function extractPrice(text: string | null | undefined): number | null {
  if (!text) return null;
  
  // Remove currency symbols, commas, and spaces
  const cleanText = text.replace(/[$,₹€£¥]/g, '').replace(/,/g, '').trim();
  
  // Match numbers with optional decimals
  const match = cleanText.match(/(\d+(?:\.\d{1,2})?)/);
  return match ? parseFloat(match[1]) : null;
}

// Wait utility with logging
function wait(ms: number, reason?: string): Promise<void> {
  if (reason) console.log(`⏳ Waiting ${ms}ms: ${reason}`);
  return new Promise(resolve => setTimeout(resolve, ms));
}

// Cartesian product for ALL combinations
function cartesianProduct<T>(arrays: T[][]): T[][] {
  if (arrays.length === 0) return [[]];
  
  const [first, ...rest] = arrays;
  const restProduct = cartesianProduct(rest);
  
  const result: T[][] = [];
  console.log(`🧮 Calculating Cartesian product: ${arrays.map(a => a.length).join(' × ')}`);
  
  for (let i = 0; i < first.length; i++) {
    for (let j = 0; j < restProduct.length; j++) {
      result.push([first[i], ...restProduct[j]]);
    }
  }
  
  const totalCombinations = first.length * (restProduct.length || 1);
  console.log(`✅ Generated ${totalCombinations.toLocaleString()} total combinations`);
  
  return result;
}

// Extract attributes from your HTML structure
async function extractAttributes(page: Page): Promise<ProductAttribute[]> {
  console.log(`🔍 Looking for attributes in the page...`);
  
  const attributes = await page.evaluate(() => {
    const attributes: Array<{domId: string, name: string, options: Array<{value: string, label: string}>}> = [];
    
    // Look for all form fields with data-product-attribute attribute
    const attributeElements = document.querySelectorAll('[data-product-attribute]');
    
    console.log(`Found ${attributeElements.length} attribute elements`);
    
    attributeElements.forEach((field: Element) => {
      const attributeType = field.getAttribute('data-product-attribute');
      const selectElement = field.querySelector('select');
      
      if (selectElement && attributeType === 'set-select') {
        // Get the label
        const labelElement = field.querySelector('label');
        let name = labelElement?.textContent?.trim() || '';
        
        // Clean up the name
        name = name.replace(/:/g, '')
                   .replace('(Required)', '')
                   .replace('Required', '')
                   .trim();
        
        // Get the select element ID
        const domId = selectElement.id || '';
        
        // Extract options
        const options: Array<{value: string, label: string}> = [];
        const optionElements = selectElement.querySelectorAll('option');
        
        optionElements.forEach((option: HTMLOptionElement) => {
          const value = option.value;
          const label = option.textContent?.trim() || value;
          
          // Skip the "Choose Options" placeholder
          if (value && label && !label.includes('Choose Options') && value !== '') {
            options.push({
              value: value,
              label: label
            });
          }
        });
        
        if (options.length > 0) {
          attributes.push({
            domId: domId,
            name: name,
            options: options
          });
          
          console.log(`Attribute "${name}" has ${options.length} options`);
        }
      }
    });
    
    return attributes;
  });
  
  return attributes;
}

// Calculate optimal chunk size based on total combinations
function calculateOptimalChunkSize(totalCombinations: number): number {
  if (totalCombinations > 1000000) return 5000;   // Ultra large: 5000 per chunk
  if (totalCombinations > 500000) return 10000;   // Very large: 10000 per chunk
  if (totalCombinations > 100000) return 20000;   // Large: 20000 per chunk
  if (totalCombinations > 50000) return 25000;    // Medium-large: 25000 per chunk
  if (totalCombinations > 10000) return 50000;    // Medium: 50000 per chunk
  if (totalCombinations > 1000) return 100000;    // Small: 100000 per chunk
  return totalCombinations;                       // Very small: all at once
}

// Optimized variant extraction
async function extractVariantsOptimized(
  page: Page,
  attributes: ProductAttribute[],
  totalCombinations: number
): Promise<ProductVariant[]> {
  const variants: ProductVariant[] = [];
  const startTime = Date.now();
  
  console.log(`🌀 Starting variant extraction for ${totalCombinations.toLocaleString()} combinations`);
  
  // Get option values
  const optionValuesArray = attributes.map(attr =>
    attr.options.map(o => o.value).filter(v => v && v !== '')
  );

  // Generate ALL combinations
  const allCombinations = cartesianProduct(optionValuesArray);
  
  console.log(`📊 Processing ${allCombinations.length.toLocaleString()} combinations`);
  console.log(`⏱️  Estimated time: ~${Math.ceil(allCombinations.length * 0.5 / 60)} minutes`);
  
  // Process in chunks
  const chunkSize = calculateOptimalChunkSize(allCombinations.length);
  const totalChunks = Math.ceil(allCombinations.length / chunkSize);
  
  console.log(`📦 Using chunk size: ${chunkSize} (${totalChunks} total chunks)`);
  
  for (let chunkIdx = 0; chunkIdx < totalChunks; chunkIdx++) {
    const startIdx = chunkIdx * chunkSize;
    const endIdx = Math.min(startIdx + chunkSize, allCombinations.length);
    const chunk = allCombinations.slice(startIdx, endIdx);
    
    console.log(`\n🔧 Chunk ${chunkIdx + 1}/${totalChunks}: ${startIdx.toLocaleString()}-${endIdx.toLocaleString()}`);
    
    const chunkStartTime = Date.now();
    let chunkVariants = 0;
    
    for (let i = 0; i < chunk.length; i++) {
      const combo = chunk[i];
      
      try {
        // Reset all selections first
        for (let j = 0; j < attributes.length; j++) {
          const attr = attributes[j];
          if (attr.domId) {
            // Reset using page.evaluate
            await page.evaluate((domId: string) => {
              const select = document.querySelector(`#${domId}`) as HTMLSelectElement;
              if (select) {
                select.value = '';
              }
            }, attr.domId);
          }
        }
        
        // Select the combination values
        for (let j = 0; j < attributes.length; j++) {
          const attr = attributes[j];
          const value = combo[j];
          
          if (attr.domId && value) {
            // Try multiple selector patterns
            const selectors = [
              `#${attr.domId}`,
              `select[name="${attr.domId}"]`,
              `select[name*="${attr.domId}"]`
            ];
            
            let selected = false;
            for (const selector of selectors) {
              try {
                await page.select(selector, value);
                selected = true;
                break;
              } catch (e) {
                // Try next selector
              }
            }
            
            if (!selected) {
              // Try direct evaluation with proper typing
              await page.evaluate((params: {selector: string, value: string}) => {
                const select = document.querySelector(params.selector) as HTMLSelectElement;
                if (select) {
                  select.value = params.value;
                }
              }, { selector: `#${attr.domId}`, value: value });
            }
            
            await wait(150, `Selecting ${attr.name}: ${value}`);
          }
        }

        // Wait for price update
        await wait(400, 'Waiting for price update');

        // Get current price
        const priceText = await page.evaluate(() => {
          const priceSelectors = [
            '[data-product-price-without-tax]',
            '.price.price--withoutTax',
            '.productView-price .price',
            '.productView-price',
            '[data-product-price]',
            '.price'
          ];

          for (const selector of priceSelectors) {
            const elements = document.querySelectorAll(selector);
            for (let idx = 0; idx < elements.length; idx++) {
              const el = elements[idx];
              const text = el.textContent?.trim();
              if (text && text.includes('$')) {
                return text;
              }
            }
          }
          return '';
        });

        const price = extractPrice(priceText);

        // Build attributes map for this variant
        const attributesMap: Record<string, string> = {};
        combo.forEach((value, idx) => {
          const attr = attributes[idx];
          const opt = attr.options.find(o => o.value === value);
          attributesMap[attr.name] = opt?.label || value;
        });

        const id = `variant-${chunkIdx}-${i}-${Date.now()}`;

        variants.push({
          id,
          attributes: attributesMap,
          price,
        });
        
        chunkVariants++;
        
        // Progress update for large chunks
        if (chunk.length > 100 && (i + 1) % 100 === 0) {
          const percent = (((i + 1) / chunk.length) * 100).toFixed(1);
          const elapsed = (Date.now() - chunkStartTime) / 1000;
          console.log(`   Progress: ${i + 1}/${chunk.length} (${percent}%) - ${elapsed.toFixed(1)}s`);
        }
        
      } catch (error) {
        console.warn(`⚠️ Failed combination ${i + 1} in chunk ${chunkIdx + 1}:`, (error as Error).message);
        // Continue with next combination
      }
    }
    
    const chunkTime = (Date.now() - chunkStartTime) / 1000;
    console.log(`✅ Chunk ${chunkIdx + 1} completed: ${chunkVariants} variants in ${chunkTime.toFixed(1)}s`);
    
    // Estimate remaining time
    if (chunkIdx < totalChunks - 1) {
      const remainingChunks = totalChunks - chunkIdx - 1;
      const estimatedRemaining = (chunkTime * remainingChunks) / 60;
      console.log(`⏱️  Estimated remaining: ${estimatedRemaining.toFixed(1)} minutes`);
      
      // Small delay between chunks
      await wait(1000, 'Delay between chunks');
    }
  }
  
  const totalTime = (Date.now() - startTime) / 1000 / 60;
  console.log(`🎉 Variant extraction completed: ${variants.length.toLocaleString()} variants in ${totalTime.toFixed(1)} minutes`);
  
  return variants;
}

// Main scraping function
export async function scrapeProduct(url: string): Promise<ScrapedProduct> {
  console.log(`\n🚀🚀🚀 STARTING SCRAPE FOR: ${url}`);
  console.log(`⏱️  NO TIME LIMITS - WILL SCRAPE ALL COMBINATIONS`);
  console.log(`📦 NO VARIATION LIMITS - WILL GET EVERY POSSIBLE VARIANT`);
  
  const startTime = Date.now();
  
  // Launch browser with optimized settings
  const browser = await puppeteer.launch({
    headless: true,
    args: [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-dev-shm-usage',
      '--disable-gpu',
      '--disable-features=IsolateOrigins,site-per-process',
      '--window-size=1920,1080',
    ],
    defaultViewport: { width: 1920, height: 1080 },
  });

  try {
    const page = await browser.newPage();
    
    // Set user agent
    await page.setUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36');
    
    // ✅ SET NO TIME LIMITS
    page.setDefaultNavigationTimeout(0);
    page.setDefaultTimeout(0);

    console.log(`🌐 Navigating to: ${url} (NO TIME LIMIT)`);
    
    // Go to the page
    await page.goto(url, {
      waitUntil: 'domcontentloaded',
      timeout: 0,
    });

    // Wait for page to load completely
    await wait(5000, 'Initial page load');

    // Extract basic product information
    const baseData = await page.evaluate(() => {
      // Get product name
      const nameElement = document.querySelector('h1.productView-title') || 
                         document.querySelector('.productView-title') ||
                         document.querySelector('h1');
      const name = nameElement?.textContent?.trim() || 'Unnamed Product';

      // Get base price
      const priceElement = document.querySelector('[data-product-price-without-tax]') ||
                          document.querySelector('.price.price--withoutTax') ||
                          document.querySelector('.productView-price .price');
      const basePriceData = priceElement?.textContent?.trim() || '';

      // Extract images
      const imageUrls = new Set<string>();
      
      // Main image
      const mainImage = document.querySelector('[data-image-gallery-main] img') as HTMLImageElement;
      if (mainImage?.src) {
        imageUrls.add(mainImage.src);
      }
      
      // Thumbnail images
      const thumbnailImages = document.querySelectorAll('.productView-thumbnails img');
      thumbnailImages.forEach((img: Element) => {
        const src = (img as HTMLImageElement).src || 
                   img.getAttribute('data-src') || 
                   img.getAttribute('srcset')?.split(',')[0]?.trim() || '';
        if (src && src.startsWith('http')) {
          imageUrls.add(src);
        }
      });

      // Get description
      const descriptionElement = document.querySelector('.productView-description') ||
                                document.querySelector('.product-description') ||
                                document.querySelector('[itemprop="description"]');
      const descriptionHtml = descriptionElement?.innerHTML || null;

      return {
        name,
        basePriceData,
        images: Array.from(imageUrls),
        descriptionHtml,
      };
    });

    const basePrice = baseData.basePriceData ? extractPrice(baseData.basePriceData) : null;
    
    // Extract attributes
    const attributes = await extractAttributes(page);
    
    console.log(`\n📊 EXTRACTION SUMMARY:`);
    console.log(`   Product: ${baseData.name}`);
    console.log(`   Base Price: ${basePrice}`);
    console.log(`   Images: ${baseData.images.length}`);
    console.log(`   Attributes found: ${attributes.length}`);
    
    attributes.forEach((attr, idx) => {
      console.log(`     ${idx + 1}. ${attr.name}: ${attr.options.length} options`);
      if (attr.options.length > 0) {
        console.log(`        Options: ${attr.options.slice(0, 3).map(o => o.label).join(', ')}${attr.options.length > 3 ? '...' : ''}`);
      }
    });

    let variants: ProductVariant[] = [];
    const extractionStartTime = Date.now();

    // Extract variants based on the attributes found
    if (attributes.length > 0) {
      console.log(`\n🔍 Starting variant extraction...`);
      
      // Calculate total combinations
      const totalCombinations = attributes.reduce((total, attr) => total * attr.options.length, 1);
      console.log(`📊 Total possible combinations: ${totalCombinations.toLocaleString()}`);
      
      if (totalCombinations > 0) {
        variants = await extractVariantsOptimized(page, attributes, totalCombinations);
      }
    }

    // If no variants found, create a simple variant with base price
    if (variants.length === 0 && basePrice !== null) {
      console.log(`No variants found, creating default variant`);
      variants.push({
        id: 'default',
        attributes: {},
        price: basePrice,
      });
    }

    const extractionTime = (Date.now() - extractionStartTime) / 1000 / 60;
    const totalTime = (Date.now() - startTime) / 1000 / 60;
    
    console.log(`\n🎉🎉🎉 SCRAPING COMPLETED!`);
    console.log(`✅ Product: ${baseData.name}`);
    console.log(`✅ Variants found: ${variants.length.toLocaleString()}`);
    console.log(`✅ Images: ${baseData.images.length}`);
    console.log(`✅ Extraction time: ${extractionTime.toFixed(1)} minutes`);
    console.log(`✅ Total time: ${totalTime.toFixed(1)} minutes`);
    
    // Log first few variants as sample
    if (variants.length > 0) {
      console.log(`\n📋 SAMPLE VARIANTS (first 5):`);
      variants.slice(0, 5).forEach((v, i) => {
        const attrsStr = Object.entries(v.attributes).map(([k, v]) => `${k}: ${v}`).join(', ');
        console.log(`   ${i + 1}. ${attrsStr || 'Default'} = $${v.price}`);
      });
      
      if (variants.length > 5) {
        console.log(`   ... and ${variants.length - 5} more variants`);
      }
    }

    const scrapedProduct: ScrapedProduct = {
      sourceUrl: url,
      name: baseData.name || 'Unnamed Product',
      descriptionHtml: baseData.descriptionHtml,
      images: Array.from(new Set(baseData.images)),
      basePrice,
      attributes,
      variants: variants,
      scrapeTime: totalTime,
    };

    return scrapedProduct;

  } catch (error: any) {
    console.error(`\n❌❌❌ SCRAPING FAILED FOR ${url}:`);
    console.error(`   Error: ${error.message}`);
    
    // Create a basic product object even on error
    const errorProduct: ScrapedProduct = {
      sourceUrl: url,
      name: 'Error - Could not scrape',
      descriptionHtml: null,
      images: [],
      basePrice: null,
      attributes: [],
      variants: [],
      scrapeTime: 0,
      error: error.message,
    };
    
    return errorProduct;
  } finally {
    await browser.close();
    console.log(`\n🔚 Browser closed`);
  }
}

// Export for cleanup
export async function cleanup() {
  // Additional cleanup if needed
}