'use client';

import { ScrapedProductWithMetadata, WordPressCategory } from '@/types/product';
import CategorySelector from './CategorySelector';

interface ProductEditorProps {
  product: ScrapedProductWithMetadata;
  index: number;
  categories: WordPressCategory[];
  onUpdate: (index: number, updates: Partial<ScrapedProductWithMetadata>) => void;
}

export default function ProductEditor({ product, index, categories, onUpdate }: ProductEditorProps) {
  const handleChange = (field: keyof ScrapedProductWithMetadata, value: any) => {
    onUpdate(index, { [field]: value });
  };

  return (
    <div className="bg-white rounded-lg border p-6 mb-4">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-6">
        <div>
          <label className="block text-sm font-medium mb-2">
            Product Name
          </label>
          <input
            type="text"
            className="w-full p-2 border rounded"
            value={product.editedName || product.name}
            onChange={(e) => handleChange('editedName', e.target.value)}
          />
        </div>
        
        <div>
          <label className="block text-sm font-medium mb-2">
            Base Price
          </label>
          <input
            type="number"
            step="0.01"
            className="w-full p-2 border rounded"
            value={product.basePrice || ''}
            onChange={(e) => handleChange('basePrice', e.target.value ? parseFloat(e.target.value) : null)}
          />
        </div>
      </div>

      <div className="mb-6">
        <label className="block text-sm font-medium mb-2">
          Description
        </label>
        <textarea
          className="w-full h-32 p-2 border rounded"
          value={product.editedDescription || product.descriptionHtml || ''}
          onChange={(e) => handleChange('editedDescription', e.target.value)}
        />
      </div>

      <div className="mb-6">
        <label className="block text-sm font-medium mb-2">
          SKU
        </label>
        <input
          type="text"
          className="w-full p-2 border rounded"
          value={product.sku || ''}
          onChange={(e) => handleChange('sku', e.target.value)}
          placeholder="Auto-generated if empty"
        />
      </div>

      <div className="mb-6">
        <CategorySelector
          categories={categories}
          selectedIds={product.selectedCategories}
          onChange={(categoryIds) => handleChange('selectedCategories', categoryIds)}
        />
      </div>

      <div className="text-sm text-gray-600 border-t pt-4">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <div>
            <span className="font-medium">Variants:</span> {product.variants.length}
          </div>
          <div>
            <span className="font-medium">Images:</span> {product.images.length}
          </div>
          <div>
            <span className="font-medium">Attributes:</span> {product.attributes.length}
          </div>
          <div>
            <span className="font-medium">Source:</span>{' '}
            <a
              href={product.sourceUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="text-blue-600 hover:underline"
            >
              View
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}