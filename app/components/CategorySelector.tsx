'use client';

import { WordPressCategory } from '@/types/product';

interface CategorySelectorProps {
  categories: WordPressCategory[];
  selectedIds: number[];
  onChange: (categoryIds: number[]) => void;
}

export default function CategorySelector({ categories, selectedIds, onChange }: CategorySelectorProps) {
  const toggleCategory = (categoryId: number) => {
    const newSelected = selectedIds.includes(categoryId)
      ? selectedIds.filter(id => id !== categoryId)
      : [...selectedIds, categoryId];
    onChange(newSelected);
  };

  return (
    <div className="space-y-4">
      <label className="block text-sm font-medium text-gray-700">
        Select Categories
      </label>
      <div className="flex flex-wrap gap-2">
        {categories.map((category) => (
          <button
            key={category.id}
            type="button"
            onClick={() => toggleCategory(category.id)}
            className={`px-3 py-1.5 rounded-full text-sm font-medium transition-colors ${
              selectedIds.includes(category.id)
                ? 'bg-blue-100 text-blue-800 border border-blue-300'
                : 'bg-gray-100 text-gray-800 border border-gray-300 hover:bg-gray-200'
            }`}
          >
            {category.name}
          </button>
        ))}
      </div>
      <p className="text-sm text-gray-500">
        Selected: {selectedIds.length} categories
      </p>
    </div>
  );
}