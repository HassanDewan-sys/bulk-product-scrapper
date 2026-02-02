'use client';

import { useState, useEffect } from 'react';
import { ScrapedProductWithMetadata, WordPressCategory } from '@/types/product';
import ProductEditor from './components/ProductEditor';
import LoadingSpinner from './components/LoadingSpinner';

export default function HomePage() {
  const [urls, setUrls] = useState('');
  const [loading, setLoading] = useState(false);
  const [scraping, setScraping] = useState(false);
  const [scrapedProducts, setScrapedProducts] = useState<ScrapedProductWithMetadata[]>([]);
  const [categories, setCategories] = useState<WordPressCategory[]>([]);
  const [message, setMessage] = useState<{ type: 'success' | 'error' | 'info'; text: string } | null>(null);
  
  // Upload states
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState({ 
    current: 0, 
    total: 0, 
    productName: '',
    status: 'idle' as 'idle' | 'uploading' | 'creating_variations' | 'complete'
  });
  const [uploadResult, setUploadResult] = useState<{
    success: boolean;
    summary?: { total: number; successful: number; failed: number };
    message?: string;
    failedProducts?: Array<{ name: string; error: string }>;
  } | null>(null);

  // Load categories on component mount
  useEffect(() => {
    loadCategories();
  }, []);

  const loadCategories = async () => {
    try {
      const res = await fetch('/api/categories');
      const data = await res.json();
      
      if (data.success) {
        setCategories(data.categories);
        showMessage('success', `Loaded ${data.categories.length} categories from WordPress`);
      } else {
        showMessage('error', 'Failed to load categories. Using default categories.');
      }
    } catch (error) {
      console.error('Failed to load categories:', error);
      showMessage('error', 'Failed to load categories from WordPress');
    }
  };

  const showMessage = (type: 'success' | 'error' | 'info', text: string) => {
    setMessage({ type, text });
    setTimeout(() => setMessage(null), 5000);
  };

  const handleBulkScrape = async () => {
    const urlList = urls.split('\n')
      .map(url => url.trim())
      .filter(url => url && url.startsWith('http'));
    
    if (urlList.length === 0) {
      showMessage('error', 'Please enter at least one valid URL');
      return;
    }

    if (urlList.length > 20) {
      showMessage('error', 'Maximum 20 URLs allowed per request');
      return;
    }

    setScraping(true);
    showMessage('info', `Starting scrape of ${urlList.length} products...`);

    try {
      const res = await fetch('/api/bulk-scrape', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ 
          urls: urlList,
          maxConcurrent: 3 
        }),
      });

      const data = await res.json();
      
      if (!data.success) {
        throw new Error(data.error || 'Scraping failed');
      }

      // Transform results
      const products: ScrapedProductWithMetadata[] = data.results
        .filter((r: any) => r.success && r.product)
        .map((r: any, index: number) => ({
          ...r.product,
          selectedCategories: [],
          status: 'pending',
          editedName: r.product.name,
          editedDescription: r.product.descriptionHtml,
          sku: `SCR-${Date.now()}-${index}`,
        }));

      setScrapedProducts(products);
      
      const successCount = data.results.filter((r: any) => r.success).length;
      const failCount = data.results.filter((r: any) => !r.success).length;
      
      showMessage(
        'success', 
        `Successfully scraped ${successCount} of ${urlList.length} products. ${failCount} failed.`
      );

    } catch (err: any) {
      showMessage('error', err.message || 'Failed to scrape products');
    } finally {
      setScraping(false);
    }
  };

  const updateProduct = (index: number, updates: Partial<ScrapedProductWithMetadata>) => {
    const updated = [...scrapedProducts];
    updated[index] = { ...updated[index], ...updates };
    setScrapedProducts(updated);
  };

  const generateCSV = async () => {
    // Validate products
    const invalidProducts = scrapedProducts.filter(p => 
      !p.selectedCategories || p.selectedCategories.length === 0
    );
    
    if (invalidProducts.length > 0) {
      showMessage('error', `${invalidProducts.length} products have no categories selected. Please select at least one category for each product.`);
      return;
    }

    setLoading(true);
    
    try {
      // Create categories map
      const categoriesMap: Record<number, string> = {};
      categories.forEach(cat => {
        categoriesMap[cat.id] = cat.name;
      });

      const res = await fetch('/api/export-csv', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ 
          products: scrapedProducts,
          categoriesMap 
        }),
      });

      if (!res.ok) {
        const error = await res.json();
        throw new Error(error.error || 'Failed to generate CSV');
      }

      // Download CSV
      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `woocommerce-products-${new Date().toISOString().split('T')[0]}.csv`;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);

      showMessage('success', 'CSV file generated and download started!');

    } catch (err: any) {
      showMessage('error', err.message || 'Failed to generate CSV');
    } finally {
      setLoading(false);
    }
  };

  const handleBulkUpload = async () => {
    // Validate products
    const invalidProducts = scrapedProducts.filter(p => 
      !p.selectedCategories || p.selectedCategories.length === 0
    );
    
    if (invalidProducts.length > 0) {
      showMessage('error', `${invalidProducts.length} products have no categories selected. Please select at least one category for each product.`);
      return;
    }

    // Confirm before upload
    if (!confirm(`Are you sure you want to upload ${scrapedProducts.length} products to WooCommerce? Products will be created as DRAFTS.`)) {
      return;
    }

    setUploading(true);
    setUploadProgress({ 
      current: 0, 
      total: scrapedProducts.length, 
      productName: '',
      status: 'uploading'
    });
    setUploadResult(null);
    setMessage(null);

    try {
      const res = await fetch('/api/bulk-upload', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ 
          products: scrapedProducts 
        }),
      });

      const data = await res.json();
      
      if (!res.ok) {
        throw new Error(data.error || 'Upload failed');
      }

      setUploadResult({
        success: data.success,
        summary: data.summary,
        message: data.message,
        failedProducts: data.failedProducts || [],
      });

      if (data.success) {
        showMessage('success', `✅ Successfully uploaded ${data.summary.successful} products to WooCommerce!`);
      } 

    } catch (err: any) {
      showMessage('error', err.message || 'Failed to upload products');
      setUploadResult({
        success: false,
        message: 'Upload failed',
        failedProducts: [],
      });
    } finally {
      setUploading(false);
      setUploadProgress({ 
        current: 0, 
        total: 0, 
        productName: '',
        status: 'complete'
      });
    }
  };

  // Handle real-time progress updates (WebSocket style)
  useEffect(() => {
    if (!uploading) return;

    const eventSource = new EventSource('/api/upload-progress');
    
    eventSource.onmessage = (event) => {
      const progress = JSON.parse(event.data);
      setUploadProgress(progress);
    };

    eventSource.onerror = () => {
      eventSource.close();
    };

    return () => {
      eventSource.close();
    };
  }, [uploading]);

  return (
    <main className="min-h-screen p-4 md:p-8">
      <div className="max-w-7xl mx-auto">
        <header className="mb-8">
          <h1 className="text-3xl md:text-4xl font-bold text-gray-900 mb-2">
            Bulk Product Scraper & Uploader
          </h1>
          <p className="text-gray-600">
            Scrape products from any website and upload directly to WooCommerce
          </p>
        </header>

        {/* Message Display */}
        {message && (
          <div className={`mb-6 p-4 rounded-lg ${
            message.type === 'error' 
              ? 'bg-red-50 text-red-800 border border-red-200' 
              : message.type === 'success'
              ? 'bg-green-50 text-green-800 border border-green-200'
              : 'bg-blue-50 text-blue-800 border border-blue-200'
          }`}>
            {message.text}
          </div>
        )}

        {/* URL Input Section */}
        <div className="bg-white rounded-xl shadow p-6 mb-8">
          <h2 className="text-xl font-semibold mb-4">Step 1: Enter Product URLs</h2>
          
          <div className="mb-4">
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Enter one URL per line (max 20 URLs)
            </label>
            <textarea
              className="w-full h-48 p-4 border border-gray-300 rounded-lg font-mono text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
              placeholder="https://www.example.com/product-1
https://www.example.com/product-2
https://www.example.com/product-3"
              value={urls}
              onChange={(e) => setUrls(e.target.value)}
              disabled={scraping}
            />
            <p className="mt-2 text-sm text-gray-500">
              {urls.split('\n').filter(u => u.trim()).length} URLs entered
            </p>
          </div>

          <button
            onClick={handleBulkScrape}
            disabled={scraping || !urls.trim()}
            className="bg-blue-600 hover:bg-blue-700 text-white px-6 py-3 rounded-lg font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {scraping ? (
              <span className="flex items-center gap-2">
                <LoadingSpinner />
                Scraping Products...
              </span>
            ) : (
              'Start Bulk Scrape'
            )}
          </button>
        </div>

        {/* Products List Section */}
        {scrapedProducts.length > 0 && (
          <div className="bg-white rounded-xl shadow p-6 mb-8">
            <div className="flex flex-col md:flex-row md:items-center justify-between mb-6 gap-4">
              <div>
                <h2 className="text-xl font-semibold">
                  Step 2: Edit Products & Select Categories
                </h2>
                <p className="text-gray-600">
                  {scrapedProducts.length} products scraped. Edit details and select categories before uploading.
                </p>
              </div>
              
              <div className="flex flex-col sm:flex-row gap-3">
                <button
                  onClick={handleBulkUpload}
                  disabled={uploading || loading || scrapedProducts.length === 0}
                  className="bg-green-600 hover:bg-green-700 text-white px-6 py-3 rounded-lg font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap"
                >
                  {uploading ? (
                    <span className="flex items-center gap-2">
                      <LoadingSpinner />
                      Uploading...
                    </span>
                  ) : (
                    '🚀 Upload All to WooCommerce'
                  )}
                </button>
                
                <button
                  onClick={generateCSV}
                  disabled={uploading || loading || scrapedProducts.length === 0}
                  className="bg-blue-600 hover:bg-blue-700 text-white px-6 py-3 rounded-lg font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap"
                >
                  {loading ? (
                    <span className="flex items-center gap-2">
                      <LoadingSpinner />
                      Generating...
                    </span>
                  ) : (
                    '📥 Download CSV Backup'
                  )}
                </button>
              </div>
            </div>

            {/* Upload Progress Display */}
            {uploading && (
              <div className="mb-6 p-4 bg-blue-50 rounded-lg border border-blue-200">
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center gap-3">
                    <span className="font-medium text-blue-800">
                      {uploadProgress.status === 'uploading' && '📤 Uploading products...'}
                      {uploadProgress.status === 'creating_variations' && '🔧 Creating variations...'}
                      {uploadProgress.status === 'complete' && '✅ Upload complete!'}
                    </span>
                    <span className="text-sm text-blue-600 bg-blue-100 px-2 py-1 rounded">
                      {uploadProgress.current} of {uploadProgress.total}
                    </span>
                  </div>
                  <span className="text-sm font-medium text-blue-800">
                    {Math.round((uploadProgress.current / uploadProgress.total) * 100)}%
                  </span>
                </div>
                
                <div className="w-full bg-blue-100 rounded-full h-2.5 mb-2">
                  <div 
                    className="bg-blue-600 h-2.5 rounded-full transition-all duration-300"
                    style={{ width: `${(uploadProgress.current / uploadProgress.total) * 100}%` }}
                  ></div>
                </div>
                
                {uploadProgress.productName && (
                  <p className="text-sm text-blue-700">
                    Current: <span className="font-medium">{uploadProgress.productName}</span>
                  </p>
                )}
              </div>
            )}

            {/* Upload Results */}
            {uploadResult && (
              <div className={`mb-6 p-4 rounded-lg ${
                uploadResult.success 
                  ? 'bg-green-50 text-green-800 border border-green-200' 
                  : 'bg-yellow-50 text-yellow-800 border border-yellow-200'
              }`}>
                <h3 className="font-semibold mb-3 flex items-center gap-2">
                  {uploadResult.success ? '✅ Upload Complete' : '⚠️ Upload Results'}
                </h3>
                
                {uploadResult.summary && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-4">
                    <div className="text-center p-3 bg-white rounded-lg border">
                      <div className="text-2xl font-bold">{uploadResult.summary.total}</div>
                      <div className="text-sm text-gray-600">Total Products</div>
                    </div>
                    <div className="text-center p-3 bg-white rounded-lg border">
                      <div className="text-2xl font-bold text-green-600">{uploadResult.summary.successful}</div>
                      <div className="text-sm text-gray-600">Successful</div>
                    </div>
                    <div className="text-center p-3 bg-white rounded-lg border">
                      <div className="text-2xl font-bold text-red-600">{uploadResult.summary.failed}</div>
                      <div className="text-sm text-gray-600">Failed</div>
                    </div>
                  </div>
                )}
                
                {uploadResult.message && (
                  <p className="mb-3">{uploadResult.message}</p>
                )}
                
                {uploadResult.failedProducts && uploadResult.failedProducts.length > 0 && (
                  <div className="mt-3">
                    <h4 className="font-medium mb-2">Failed Products:</h4>
                    <div className="space-y-1 max-h-40 overflow-y-auto">
                      {uploadResult.failedProducts.map((failed, idx) => (
                        <div key={idx} className="text-sm p-2 bg-red-50 rounded border border-red-100">
                          <span className="font-medium">{failed.name}</span>: {failed.error}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Products List */}
            <div className="space-y-6">
              {scrapedProducts.map((product, index) => (
                <ProductEditor
                  key={index}
                  product={product}
                  index={index}
                  categories={categories}
                  onUpdate={updateProduct}
                />
              ))}
            </div>

            {/* Upload Instructions */}
            <div className="mt-8 p-4 bg-yellow-50 border border-yellow-200 rounded-lg">
              <h3 className="font-semibold text-lg mb-2 text-yellow-800">📦 Upload Information:</h3>
              <ul className="list-disc pl-5 space-y-1 text-yellow-700">
                <li>All products will be uploaded as <strong>Drafts</strong> for review</li>
                <li>Each product will include all variations with proper pricing</li>
                <li>Attributes will be marked as "Used for variations"</li>
                <li>Selected categories will be applied to all products</li>
                <li>Upload may take 2-3 minutes per product with variations</li>
              </ul>
            </div>
          </div>
        )}

        {/* Quick Stats */}
        {scrapedProducts.length > 0 && (
          <div className="bg-gray-50 rounded-xl shadow p-6 mb-8">
            <h3 className="font-semibold text-lg mb-4">📊 Quick Stats</h3>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <div className="text-center p-3 bg-white rounded-lg border">
                <div className="text-2xl font-bold text-blue-600">{scrapedProducts.length}</div>
                <div className="text-sm text-gray-600">Products</div>
              </div>
              <div className="text-center p-3 bg-white rounded-lg border">
                <div className="text-2xl font-bold text-green-600">
                  {scrapedProducts.reduce((sum, p) => sum + p.variants.length, 0)}
                </div>
                <div className="text-sm text-gray-600">Total Variants</div>
              </div>
              <div className="text-center p-3 bg-white rounded-lg border">
                <div className="text-2xl font-bold text-purple-600">
                  {scrapedProducts.reduce((sum, p) => sum + p.images.length, 0)}
                </div>
                <div className="text-sm text-gray-600">Total Images</div>
              </div>
              <div className="text-center p-3 bg-white rounded-lg border">
                <div className="text-2xl font-bold text-orange-600">
                  {categories.length}
                </div>
                <div className="text-sm text-gray-600">Categories Available</div>
              </div>
            </div>
          </div>
        )}

        {/* Footer Info */}
        <div className="mt-8 text-center text-gray-500 text-sm">
          <p>Made with ❤️ for WooCommerce Store Owners</p>
          <p className="mt-1">Powered by Next.js, Puppeteer, and WooCommerce REST API</p>
        </div>
      </div>
    </main>
  );
}