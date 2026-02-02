// app/api/bulk-upload/route.ts
import { NextRequest, NextResponse } from 'next/server';
import { bulkCreateProducts } from '@/lib/woocommerce';
import { ScrapedProductWithMetadata } from '@/types/product';

export const runtime = 'nodejs';
export const maxDuration = 300 * 60; // 300 minutes = 5 hours

export async function POST(req: NextRequest) {
  try {
    console.log('🚀 Starting bulk upload API (NO LIMITS)...');
    
    const body = await req.json();
    const products = body?.products as ScrapedProductWithMetadata[];

    if (!products || !Array.isArray(products)) {
      return NextResponse.json(
        { error: 'Missing or invalid "products" array' },
        { status: 400 }
      );
    }

    // Calculate totals for logging
    const totalVariants = products.reduce((sum, p) => sum + p.variants.length, 0);
    const totalImages = products.reduce((sum, p) => sum + p.images.length, 0);
    
    console.log(`📊 Uploading ${products.length} products`);
    console.log(`📦 Total variants: ${totalVariants.toLocaleString()}`);
    console.log(`🖼️ Total images: ${totalImages}`);
    console.log(`📢 All products will be PUBLISHED`);
    console.log(`⏱️  NO LIMITS - Will create ALL variants`);

    // Start upload
    const result = await bulkCreateProducts(products);

    return NextResponse.json({
      success: result.success,
      results: result.results,
      summary: result.summary,
      failedProducts: result.failedProducts,
      message: result.success 
        ? `✅ Successfully uploaded ${result.summary.successful} products with ${result.summary.createdVariants?.toLocaleString()} variants!`
        : `⚠️ Uploaded ${result.summary.successful} products, ${result.summary.failed} failed.`,
    });

  } catch (error: any) {
    console.error('❌ Bulk upload API error:', error);
    
    return NextResponse.json(
      {
        success: false,
        error: error.message || 'Failed to process bulk upload',
        message: 'Upload failed',
      },
      { status: 500 }
    );
  }
}