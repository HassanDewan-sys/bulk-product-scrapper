export interface ProductAttributeOption {
  value: string;
  label: string;
}

export interface ProductAttribute {
  domId: string;
  name: string;
  options: ProductAttributeOption[];
}

export interface ProductVariant {
  id: string;
  attributes: Record<string, string>;
  price: number | null;
  stock?: number;
}

export interface ScrapedProduct {
  sourceUrl: string;
  name: string;
  descriptionHtml?: string | null;
  images: string[];
  basePrice: number | null;
  attributes: ProductAttribute[];
  variants: ProductVariant[];
  scrapeTime?: number;
  error?: string;
}

export interface ScrapedProductWithMetadata extends ScrapedProduct {
  selectedCategories: number[];
  editedName?: string;
  editedDescription?: string;
  status: 'pending' | 'approved' | 'ready' | 'failed';
  sku?: string;
  metaData?: Record<string, any>;
}

export interface WordPressCategory {
  id: number;
  name: string;
  slug: string;
  parent: number;
  count: number;
}

export interface BulkScrapeRequest {
  urls: string[];
  maxConcurrent?: number;
  timeout?: number;
}

export interface BulkScrapeResponse {
  results: Array<{
    url: string;
    success: boolean;
    product?: ScrapedProduct;
    error?: string;
    duration?: number;
  }>;
  total: number;
  successful: number;
  failed: number;
  totalDuration: number;
}

export interface CSVExportRequest {
  products: ScrapedProductWithMetadata[];
  categoriesMap: Record<number, string>;
  exportVariants?: boolean;
  maxVariantsPerProduct?: number;
}

export interface CSVRow {
  [key: string]: string | number | boolean | null;
}