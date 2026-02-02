import { NextRequest, NextResponse } from 'next/server';
import { fetchWPCategories } from '@/lib/woocommerce';

export const runtime = 'nodejs';

export async function GET(req: NextRequest) {
  try {
    console.log('API: Fetching categories...');
    const categories = await fetchWPCategories();
    
    return NextResponse.json({
      success: true,
      categories,
      count: categories.length,
    });
  } catch (error: any) {
    console.error('API: Categories fetch error:', error);
    
    return NextResponse.json({
      success: false,
      error: error.message || 'Failed to fetch categories',
      categories: [], // Return empty array on error
    }, { status: 500 });
  }
}