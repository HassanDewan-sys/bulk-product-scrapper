import { NextRequest, NextResponse } from 'next/server';
import { generateWooCommerceCSV } from '@/lib/csv-generator';
import { ScrapedProductWithMetadata } from '@/types/product';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();

    const products = body?.products as ScrapedProductWithMetadata[] | undefined;
    const categoriesMap = body?.categoriesMap as Record<number, string> | undefined;

    if (!products || !Array.isArray(products)) {
      return NextResponse.json(
        { success: false, error: 'Missing or invalid "products" array' },
        { status: 400 }
      );
    }

    if (!categoriesMap || typeof categoriesMap !== 'object') {
      return NextResponse.json(
        { success: false, error: 'Missing or invalid "categoriesMap"' },
        { status: 400 }
      );
    }

    console.log(`Generating CSV for ${products.length} products`);

    // Generate CSV (choose: 'parents' | 'variations' | 'combined')
    const csvContent = generateWooCommerceCSV(products, categoriesMap, 'combined');

    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const filename = `woocommerce-products-${timestamp}.csv`;

    return new NextResponse(csvContent, {
      status: 200,
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="${filename}"`,
        // Optional: helps some proxies/browsers
        'Cache-Control': 'no-store',
      },
    });
  } catch (error: any) {
    console.error('CSV export error:', error);

    return NextResponse.json(
      {
        success: false,
        error: error?.message || 'Failed to generate CSV',
      },
      { status: 500 }
    );
  }
}
