// app/api/bulk-scrape/route.ts - NO TIME LIMITS
import { NextRequest, NextResponse } from 'next/server';
import { scrapeProduct } from '@/lib/scraper';

export const runtime = 'nodejs';
export const maxDuration = 300 * 60; // 300 minutes = 5 hours

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const urls = body?.urls as string[];
    const maxConcurrent = body?.maxConcurrent || 1; // Sequential for stability

    if (!urls || !Array.isArray(urls)) {
      return NextResponse.json(
        { error: 'Missing or invalid "urls" array' },
        { status: 400 }
      );
    }

    if (urls.length > 10) {
      return NextResponse.json(
        { error: 'Maximum 10 URLs allowed per request for unlimited scraping' },
        { status: 400 }
      );
    }

    console.log(`🌐 Starting bulk scrape for ${urls.length} URLs`);
    console.log(`⏱️  NO TIME LIMIT - Will scrape ALL combinations`);
    
    const results = [];

    // Process URLs sequentially (more stable for long scrapes)
    for (let i = 0; i < urls.length; i++) {
      const url = urls[i];
      console.log(`\n🔍 Scraping ${i + 1}/${urls.length}: ${url}`);
      console.log(`   Getting ALL combinations, please wait...`);
      
      const startTime = Date.now();
      
      try {
        // ✅ NO TIME LIMIT passed to scraper
        const product = await scrapeProduct(url);
        const scrapeTime = Math.round((Date.now() - startTime) / 1000 / 60);
        
        console.log(`✅ Successfully scraped in ${scrapeTime} minutes`);
        console.log(`   Variants found: ${product.variants.length.toLocaleString()}`);
        console.log(`   Attributes: ${product.attributes.length}`);
        console.log(`   Images: ${product.images.length}`);
        
        results.push({
          url,
          success: true,
          product,
          scrapeTimeMinutes: scrapeTime,
          variants: product.variants.length,
        });
        
      } catch (error: any) {
        const scrapeTime = Math.round((Date.now() - startTime) / 1000 / 60);
        console.error(`❌ Failed after ${scrapeTime} minutes:`, error.message);
        
        results.push({
          url,
          success: false,
          error: error.message || 'Scraping failed',
          scrapeTimeMinutes: scrapeTime,
        });
      }
    }

    const successful = results.filter(r => r.success).length;
    const failed = results.filter(r => !r.success).length;
    
    // Calculate totals
    const totalVariants = results
      .filter(r => r.success)
      .reduce((sum, r) => sum + (r.variants || 0), 0);
    
    const totalTime = results
      .reduce((sum, r) => sum + (r.scrapeTimeMinutes || 0), 0);

    return NextResponse.json({
      success: true,
      results,
      total: urls.length,
      successful,
      failed,
      totalVariants,
      totalTimeMinutes: totalTime,
      message: `Scraped ${successful} products with ${totalVariants.toLocaleString()} total variants`
    });

  } catch (error: any) {
    console.error('Bulk scrape API error:', error);
    
    return NextResponse.json(
      {
        success: false,
        error: error.message || 'Failed to process bulk scrape',
      },
      { status: 500 }
    );
  }
}